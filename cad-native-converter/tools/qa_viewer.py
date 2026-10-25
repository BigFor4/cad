"""Loopback-only QA harness; serves named artifacts, never part of production API."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse

ROOT=Path(__file__).resolve().parents[1]

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--three-root',required=True)
    args=parser.parse_args();vendor=Path(args.three_root).resolve()
    files={'/':ROOT/'tools/qa-view.html','/bridge.mjs':ROOT/'integration/threejsview.mjs',
           '/view.cadview':ROOT/'out/ecs-view/view.cadview'}
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path=files.get(self.path)
            if self.path.startswith('/three/'):
                candidate=(vendor/self.path.removeprefix('/three/')).resolve()
                if candidate.is_relative_to(vendor):path=candidate
            if path is None or not path.is_file():self.send_error(404);return
            self.send_response(200);self.send_header('Content-Type','text/javascript' if path.suffix in ('.js','.mjs') else 'text/html' if path.suffix=='.html' else 'application/octet-stream')
            self.send_header('Content-Length',str(path.stat().st_size));self.end_headers()
            with path.open('rb') as source:
                while chunk:=source.read(1024*1024):self.wfile.write(chunk)
        def do_POST(self):
            if self.path!='/snapshot':self.send_error(404);return
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=128*1024*1024:self.send_error(413);return
            (ROOT/'out/ecs-viewport-snapshot.json').write_bytes(self.rfile.read(size))
            self.send_response(204);self.end_headers()
    ThreadingHTTPServer(('127.0.0.1',8101),Handler).serve_forever()

if __name__=='__main__':main()
