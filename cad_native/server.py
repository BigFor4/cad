"""Private BE-facing HTTP adapter. Original Python stdlib implementation.

One subprocess worker, bounded waiting queue, on-disk jobs and streamed artifacts.
This adapter is single-service-identity; tenant authorization belongs to the BE.
"""
import argparse
from datetime import datetime, timezone
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
from urllib.parse import parse_qs, urlsplit
import uuid

from .__main__ import write_json
from .versions import READABLE, VERSIONS, capabilities

ARTIFACTS = {'drawing.json': 'application/json', 'layers.json': 'application/json',
             'blocks.json': 'application/json', 'inserts.json': 'application/json',
             'report.json': 'application/json', 'preview.svg': 'image/svg+xml'}
JOB_ID = re.compile(r'^[0-9a-f]{32}$')
ROOT = Path(__file__).resolve().parents[1]
DOCS = {
    '/docs': (ROOT/'cad_native/web/docs.html', 'text/html; charset=utf-8'),
    '/docs/': (ROOT/'cad_native/web/docs.html', 'text/html; charset=utf-8'),
    '/docs/app.js': (ROOT/'cad_native/web/app.js', 'text/javascript; charset=utf-8'),
    '/docs/style.css': (ROOT/'cad_native/web/style.css', 'text/css; charset=utf-8'),
    '/docs/icon.svg': (ROOT/'cad_native/web/icon.svg', 'image/svg+xml'),
    '/openapi.json': (ROOT/'contracts/runtime.openapi.json', 'application/json'),
    '/openapi-proposal.json': (ROOT/'contracts/conversion.proposal.openapi.json', 'application/json'),
}


def now():
    return datetime.now(timezone.utc).isoformat()


class ApiError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


class Store:
    def __init__(self, root, max_upload=128*1024*1024, max_jobs=4, timeout=900):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.lock_file = (self.root/'.service.lock').open('a+b')
        if self.lock_file.seek(0, 2) == 0:
            self.lock_file.write(b'0')
            self.lock_file.flush()
        self.lock_file.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(self.lock_file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.lock_file.close()
            raise RuntimeError('Another service already owns this data-dir')
        self.max_upload, self.timeout = max_upload, timeout
        self.slots = threading.BoundedSemaphore(max_jobs)
        self.pending = queue.Queue()
        self.stopping = threading.Event()
        # Accepted work interrupted by a process restart is explicit, never lost silently.
        for path in self.root.glob('*/job.json'):
            record = json.loads(path.read_text(encoding='utf-8'))
            if record['status'] in ('queued', 'running'):
                record.update(status='failed', finishedAt=now(), error={
                    'code': 'SERVICE_RESTARTED', 'message': 'Resubmit interrupted work.'})
                write_json(path, record)
        self.thread = threading.Thread(target=self.work, daemon=True)
        self.thread.start()

    def job_dir(self, job_id):
        if not JOB_ID.fullmatch(job_id):
            raise ApiError(404, 'NOT_FOUND', 'Job not found')
        return self.root/job_id

    def get(self, job_id):
        path = self.job_dir(job_id)/'job.json'
        try:
            return json.loads(path.read_text(encoding='utf-8'))
        except FileNotFoundError:
            raise ApiError(404, 'NOT_FOUND', 'Job not found')

    def save(self, record):
        write_json(self.job_dir(record['id'])/'job.json', record)

    def work(self):
        while True:
            job_id = self.pending.get()
            if job_id is None:
                return
            try:
                self.run(job_id)
            except Exception:
                logging.exception('Worker failed for job %s', job_id)
                record = self.get(job_id)
                record.update(status='failed', finishedAt=now(), error={
                    'code': 'WORKER_FAILED', 'message': 'Worker failed; inspect server logs.'})
                self.save(record)
            finally:
                self.slots.release()

    def run(self, job_id):
        record = self.get(job_id)
        if self.stopping.is_set():
            record.update(status='failed', finishedAt=now(), error={
                'code': 'SERVICE_STOPPED', 'message': 'Service stopped before processing.'})
            self.save(record)
            return
        directory = self.job_dir(job_id)
        record.update(status='running', startedAt=now())
        self.save(record)
        command = [sys.executable, '-m', 'cad_native', 'read', str(directory/'source.dwg'),
                   '--out', str(directory/'artifacts')]
        if record['svgPreview']:
            command.append('--svg')
        with (directory/'worker.log').open('wb') as log:
            child = subprocess.Popen(command, cwd=Path(__file__).resolve().parents[1],
                                     stdout=log, stderr=subprocess.STDOUT,
                                     creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            deadline = time.monotonic()+self.timeout
            failure = None
            while child.poll() is None:
                if self.stopping.wait(0.25) or time.monotonic() > deadline:
                    failure = 'SERVICE_STOPPED' if self.stopping.is_set() else 'JOB_TIMEOUT'
                    child.kill()
                    child.wait()
                    break
        if failure or child.returncode:
            record.update(status='failed', error={
                'code': failure or 'NATIVE_READ_FAILED',
                'message': 'Native read did not finish successfully. Check worker.log on server.'})
        else:
            record.update(status='succeeded', complete=False, autocadComparisonVerified=False,
                          artifacts=[{'name': name, 'contentType': mime,
                                      'url': f'/v1/jobs/{job_id}/artifacts/{name}'}
                                     for name, mime in ARTIFACTS.items()
                                     if (directory/'artifacts'/name).is_file()])
        record['finishedAt'] = now()
        self.save(record)

    def close(self):
        self.stopping.set()
        self.pending.put(None)
        self.thread.join(timeout=10)
        if not self.thread.is_alive():
            self.lock_file.close()


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, store, token=''):
        self.store, self.token = store, token
        super().__init__(address, Handler)


class Handler(BaseHTTPRequestHandler):
    server_version = 'CadNative/0.1'

    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def json_response(self, status, body):
        payload = json.dumps(body, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def authorized(self):
        if self.server.token and not hmac.compare_digest(
                self.headers.get('Authorization', ''), 'Bearer '+self.server.token):
            raise ApiError(401, 'UNAUTHORIZED', 'A valid service bearer token is required')

    def dispatch(self):
        url = urlsplit(self.path)
        if self.command == 'GET' and url.path in DOCS:
            path, mime = DOCS[url.path]
            with path.open('rb') as stream:
                self.send_response(200)
                self.send_header('Content-Type', mime)
                self.send_header('Content-Length', str(path.stat().st_size))
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
                self.end_headers()
                shutil.copyfileobj(stream, self.wfile)
            return
        if self.command == 'GET' and url.path in ('/healthz', '/readyz'):
            ready = not self.server.store.stopping.is_set() and self.server.store.thread.is_alive()
            self.json_response(200 if ready else 503, {'status': 'ok' if ready else 'unavailable'})
            return
        self.authorized()
        if self.command == 'GET' and url.path == '/v1/capabilities':
            result = capabilities()
            result['limits'] = {'maxUploadBytes': self.server.store.max_upload,
                                'jobTimeoutSeconds': self.server.store.timeout, 'workers': 1}
            self.json_response(200, result)
            return
        if self.command == 'POST' and url.path == '/v1/drawings':
            self.upload(parse_qs(url.query, keep_blank_values=True))
            return
        parts = url.path.strip('/').split('/')
        if self.command == 'GET' and len(parts) in (3, 5) and parts[:2] == ['v1', 'jobs']:
            record = self.server.store.get(parts[2])
            if len(parts) == 3:
                self.json_response(200, record)
                return
            if parts[3] == 'artifacts' and parts[4] in ARTIFACTS:
                if record['status'] != 'succeeded':
                    raise ApiError(409, 'MODEL_NOT_READY', 'Job has no published artifacts')
                path = self.server.store.job_dir(record['id'])/'artifacts'/parts[4]
                if not path.is_file():
                    raise ApiError(404, 'NOT_FOUND', 'Artifact not generated')
                with path.open('rb') as stream:
                    self.send_response(200)
                    self.send_header('Content-Type', ARTIFACTS[parts[4]])
                    self.send_header('Content-Length', str(path.stat().st_size))
                    self.send_header('X-CAD-Complete', 'false')
                    self.send_header('Content-Disposition', f'attachment; filename="{parts[4]}"')
                    self.send_header('X-Content-Type-Options', 'nosniff')
                    self.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
                    self.end_headers()
                    shutil.copyfileobj(stream, self.wfile, length=1024*1024)
                return
        raise ApiError(404, 'NOT_FOUND', 'Route not implemented')

    def upload(self, options):
        if set(options)-{'svg'} or options.get('svg', ['false']) not in (['true'], ['false']):
            raise ApiError(400, 'INVALID_OPTIONS', 'Only svg=true|false is supported; strict export is unavailable')
        if self.headers.get('Transfer-Encoding'):
            raise ApiError(411, 'CONTENT_LENGTH_REQUIRED', 'Send a fixed Content-Length')
        if self.headers.get_content_type() not in ('application/octet-stream', 'application/acad', 'image/vnd.dwg'):
            raise ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send raw DWG bytes; multipart is not supported')
        lengths = self.headers.get_all('Content-Length', [])
        if len(lengths) != 1 or not lengths[0].isdigit():
            raise ApiError(411, 'CONTENT_LENGTH_REQUIRED', 'Send one numeric Content-Length')
        length = int(lengths[0])
        store = self.server.store
        if length > store.max_upload:
            raise ApiError(413, 'INPUT_LIMIT_EXCEEDED', 'DWG exceeds configured upload limit')
        if length < 6:
            raise ApiError(422, 'INVALID_DWG', 'DWG header requires at least six bytes')
        if not store.slots.acquire(blocking=False):
            raise ApiError(429, 'QUEUE_FULL', 'Worker queue is full; retry later')
        directory, queued = None, False
        try:
            header = self.rfile.read(6)
            code = header.decode('ascii', errors='replace')
            if code not in VERSIONS:
                raise ApiError(422, 'INVALID_DWG', 'Unrecognized DWG header')
            if code not in READABLE:
                raise ApiError(422, 'UNSUPPORTED_DWG_VERSION', f'{code} is recognized but its decoder is not implemented')
            job_id = uuid.uuid4().hex
            directory = store.job_dir(job_id)
            directory.mkdir()
            with (directory/'source.dwg').open('xb') as stream:
                stream.write(header)
                remaining = length-6
                while remaining:
                    block = self.rfile.read(min(1024*1024, remaining))
                    if not block:
                        raise ApiError(400, 'TRUNCATED_UPLOAD', 'Upload ended before Content-Length')
                    stream.write(block)
                    remaining -= len(block)
            record = {'id': job_id, 'drawingId': job_id, 'status': 'queued',
                      'createdAt': now(), 'dwgVersion': code, 'bytes': length,
                      'svgPreview': options.get('svg') == ['true'],
                      'complete': False, 'autocadComparisonVerified': False,
                      'statusUrl': f'/v1/jobs/{job_id}',
                      'resourcePolicy': 'Uploaded DWG only; missing XREFs are reported, not fetched.'}
            store.save(record)
            store.pending.put(job_id)
            queued = True
            self.json_response(202, record)
        finally:
            if not queued:
                store.slots.release()
                if directory:
                    shutil.rmtree(directory)

    def handle_request(self):
        try:
            self.dispatch()
        except ApiError as error:
            self.close_connection = True
            self.json_response(error.status, {'error': {'code': error.code, 'message': error.message}})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception:
            logging.exception('HTTP handler failed')
            self.close_connection = True
            self.json_response(500, {'error': {'code': 'INTERNAL_ERROR', 'message': 'See service logs'}})

    do_GET = handle_request
    do_POST = handle_request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default=os.environ.get('CAD_HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=int(os.environ.get('CAD_PORT', '8099')))
    parser.add_argument('--data-dir', default=os.environ.get('CAD_DATA_DIR', 'data/service'))
    parser.add_argument('--max-upload-mib', type=int, default=128)
    parser.add_argument('--max-jobs', type=int, default=4)
    parser.add_argument('--job-timeout', type=int, default=900)
    args = parser.parse_args()
    token = os.environ.get('CAD_API_TOKEN', '')
    if args.host not in ('127.0.0.1', '::1', 'localhost') and not token:
        parser.error('CAD_API_TOKEN is required when binding outside loopback')
    if min(args.max_upload_mib, args.max_jobs, args.job_timeout) < 1:
        parser.error('Upload, queue and timeout limits must be positive')
    if args.max_upload_mib > 128:
        parser.error('Reader input limit is 128 MiB; upload limit cannot exceed it')
    store = Store(args.data_dir, args.max_upload_mib*1024*1024, args.max_jobs, args.job_timeout)
    try:
        with Server((args.host, args.port), store, token) as server:
            print(f'CAD reader API listening at http://{args.host}:{server.server_port}', flush=True)
            server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        store.close()


if __name__ == '__main__':
    main()
