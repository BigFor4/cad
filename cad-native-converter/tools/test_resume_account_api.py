"""Isolated real API restart test. Creates and cleans its own QA DB/bucket.

Secrets are read into child environment/memory only. No production DB, bucket,
API process or drawing is changed. The native CLI child is killed with this
script's own API process tree to model a container being cleared.
"""
import argparse
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import socket
import struct
import subprocess
import sys
import threading
import time
import uuid
from urllib.request import Request, build_opener, HTTPCookieProcessor, urlopen


class Watch:
    def __init__(self, port, cookies, records):
        self.records=records
        self.socket=socket.create_connection(('127.0.0.1',port),timeout=5)
        cookie='; '.join(c.name+'='+c.value for c in cookies)
        self.socket.sendall((f'GET /v1/events HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAECAwQFBgcICQoLDA0ODw==\r\nOrigin: http://127.0.0.1:5173\r\nCookie: {cookie}\r\n\r\n').encode())
        header=b''
        while not header.endswith(b'\r\n\r\n'):header+=self.socket.recv(1)
        assert b'101' in header.splitlines()[0],header.splitlines()[0]
        self.socket.settimeout(None)
        self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
    def take(self,n):
        result=b''
        while len(result)<n:
            data=self.socket.recv(n-len(result))
            if not data:raise EOFError
            result+=data
        return result
    def run(self):
        try:
            while True:
                a,b=self.take(2);length=b&127
                if length==126:length=struct.unpack('!H',self.take(2))[0]
                if length>65536:raise ValueError('Frame budget')
                data=self.take(length);opcode=a&15
                if opcode==8:break
                if opcode==9:
                    mask=os.urandom(4);self.socket.sendall(bytes([0x8a,0x80|length])+mask+bytes(v^mask[i%4] for i,v in enumerate(data)))
                if opcode==1:
                    event=json.loads(data)
                    if len(self.records)<2000:self.records.append({k:event[k] for k in ('type','jobId','status','generation','revision','progressRevision','progress') if k in event})
        except (OSError,EOFError,ValueError):pass
    def close(self):
        try:self.socket.shutdown(socket.SHUT_RDWR)
        except OSError:pass
        self.socket.close();self.thread.join(timeout=2)


def main():
    parser=argparse.ArgumentParser();parser.add_argument('file',type=Path);parser.add_argument('--port',type=int,default=8101)
    parser.add_argument('--timeout-seconds',type=int,default=7200)
    parser.add_argument('--large-input-bytes',type=int)
    parser.add_argument('--kill-at-first-checkpoint',action='store_true')
    parser.add_argument('--output',type=Path,default=Path('out/plan2113-resume.json'));args=parser.parse_args()
    env=dict(os.environ)
    for line in Path('.env').read_text(encoding='utf-8-sig').splitlines():
        if line.strip() and not line.lstrip().startswith('#') and '=' in line:
            key,value=line.split('=',1);env.setdefault(key.strip(),value.strip())
    suffix=uuid.uuid4().hex[:8];database='cad_resume_'+suffix;bucket='cad-resume-'+suffix
    env.update(CAD_MONGO_URI='mongodb://127.0.0.1:27018',CAD_MINIO_ENDPOINT='127.0.0.1:9000',CAD_MINIO_PUBLIC_ENDPOINT='127.0.0.1:9000',
        CAD_MONGO_DATABASE=database,CAD_MINIO_BUCKET=bucket,CAD_HOST='127.0.0.1',CAD_PORT=str(args.port),CAD_COOKIE_SECURE='false',
        CAD_ALLOWED_ORIGINS='http://127.0.0.1:5173',CAD_FONT_DIR=str(Path('.local/fonts').resolve()))
    if args.large_input_bytes is not None:env['CAD_LARGE_INPUT_BYTES']=str(args.large_input_bytes)
    from pymongo import MongoClient
    from minio import Minio
    client=MongoClient(env['CAD_MONGO_URI'],tz_aware=True);db=client[database]
    objects=Minio(env['CAD_MINIO_ENDPOINT'],access_key=env['CAD_MINIO_ACCESS_KEY'],secret_key=env['CAD_MINIO_SECRET_KEY'],secure=False)
    cookies=http.cookiejar.CookieJar();opener=build_opener(HTTPCookieProcessor(cookies));base=f'http://127.0.0.1:{args.port}'
    args.output.parent.mkdir(parents=True,exist_ok=True);events=[];watch=None;process=None
    log=args.output.with_suffix('.server.log').open('wb');started=time.monotonic();result={}
    def call(method,path,body=None):
        req=Request(base+path,json.dumps(body).encode() if body is not None else None,
            headers={'Content-Type':'application/json','X-CAD-Request':'1'},method=method)
        with opener.open(req,timeout=90) as response:return response.status,json.load(response)
    def start():
        nonlocal process
        process=subprocess.Popen([sys.executable,'-m','cad_native.server','--host','127.0.0.1','--port',str(args.port)],env=env,
            stdout=log,stderr=subprocess.STDOUT,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        deadline=time.monotonic()+40
        while time.monotonic()<deadline:
            if process.poll() is not None:raise RuntimeError('QA API failed to start; inspect its log')
            try:
                if call('GET','/readyz')[0]==200:return
            except OSError:pass
            time.sleep(.25)
        raise TimeoutError('QA API startup')
    def kill():
        if process and process.poll() is None:
            if os.name=='nt':subprocess.run(['taskkill','/F','/T','/PID',str(process.pid)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False)
            else:process.terminate()
            process.wait(timeout=15)
    try:
        start()
        email='resume-'+suffix+'@example.com';password=secrets.token_urlsafe(24)
        assert call('POST','/auth/register',{'email':email,'name':'Resume QA','password':password})[0]==201
        assert call('POST','/auth/login',{'email':email,'password':password})[0]==200
        watch=Watch(args.port,cookies,events)
        payload=args.file.read_bytes();sha=hashlib.sha256(payload).hexdigest()
        _,upload=call('POST','/v1/drawings/uploads',{'filename':args.file.name,'bytes':len(payload),'formatForm':'DWG'})
        drawing=upload['drawing']['id']
        with urlopen(Request(upload['uploadUrl'],payload,method='PUT'),timeout=180) as response:assert response.status==200
        _,source=call('POST',f'/v1/drawings/{drawing}/complete-upload',{})
        assert source['sha256']==sha
        _,job=call('POST','/v1/conversions',{'sourceVersionId':drawing,'formatForm':'DWG','formatTo':'THREEJSVIEW'})
        identifier=job['id'];deadline=time.monotonic()+args.timeout_seconds;killed=False;last=None
        while time.monotonic()<deadline:
            _,job=call('GET','/v1/jobs/'+identifier)
            checkpoint=db.jobs.find_one({'id':identifier},{'checkpoint':1}).get('checkpoint',{})
            state=(job['status'],job.get('progress',{}).get('phase'),checkpoint.get('completed'))
            if state!=last:
                print(json.dumps({'status':state[0],'phase':state[1],'checkpointCompleted':state[2],'seconds':round(time.monotonic()-started,1)}),flush=True);last=state
            should_kill=bool(checkpoint) if args.kill_at_first_checkpoint else checkpoint.get('phase')=='compiling' and checkpoint.get('completed',0)>=20000
            if not killed and job['status']=='running' and should_kill:
                result['killedAfter']={k:checkpoint[k] for k in ('sequence','phase','completed')}
                kill();watch.close();watch=None;killed=True
                start();watch=Watch(args.port,cookies,events)
            if job['status']=='failed':raise AssertionError(job.get('error'))
            if job['status']=='succeeded':break
            time.sleep(.1 if args.kill_at_first_checkpoint and not killed else 2)
        assert job['status']=='succeeded' and killed and job.get('resumeCount',0)>=1,job
        until=time.monotonic()+5
        while not any(e.get('jobId')==identifier and e.get('status')=='succeeded' for e in events) and time.monotonic()<until:time.sleep(.1)
        assert any(e.get('jobId')==identifier and e.get('status')=='succeeded' for e in events),'Missing terminal WebSocket event'
        _,signed=call('GET',f'/v1/jobs/{identifier}/artifacts/report.json')
        with urlopen(signed['url'],timeout=90) as response:report=json.load(response)
        assert report['sourceSha256']==sha
        result.update(status='succeeded',jobId=identifier,sourceSha256=sha,resumeCount=job['resumeCount'],
            generation=job['generation'],revision=job['revision'],seconds=round(time.monotonic()-started,2),
            configuredLargeInputBytes=env.get('CAD_LARGE_INPUT_BYTES','25165824'),
            sourceUnchanged=hashlib.sha256(args.file.read_bytes()).hexdigest()==sha,
            tiles=report['export'].get('tiles'),events=events,checkpointDocumentBytes=len(json.dumps(db.jobs.find_one({'id':identifier})['checkpoint'])))
        args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
        print(json.dumps({k:v for k,v in result.items() if k!='events'}),flush=True)
    finally:
        if watch:watch.close()
        kill();log.close()
        # These fresh identifiers are generated in this process, never supplied
        # by callers. Cleanup cannot select production storage.
        if database=='cad_resume_'+suffix:client.drop_database(database)
        if objects.bucket_exists(bucket):
            for item in objects.list_objects(bucket,recursive=True):objects.remove_object(bucket,item.object_name)
            objects.remove_bucket(bucket)
        client.close()


if __name__=='__main__':main()
