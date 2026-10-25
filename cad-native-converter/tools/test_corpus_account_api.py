"""Run every drawing in a local corpus through the real account API.

Creates a disposable QA account; secrets remain in memory. Drawings are retained
for inspection unless --cleanup is supplied. No source file is modified.
"""
import argparse
import hashlib
import http.cookiejar
import json
from pathlib import Path
import secrets
import time
from urllib.error import HTTPError
from urllib.request import Request,build_opener,HTTPCookieProcessor,urlopen


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--base',default='http://127.0.0.1:8099')
    parser.add_argument('--directory',default='E1 - Standard');parser.add_argument('--output',default='out/corpus-api.json')
    parser.add_argument('--cleanup',action='store_true');parser.add_argument('--targets',nargs='+',default=['THREEJSVIEW'])
    parser.add_argument('--save-artifacts',action='store_true',help='Save generated files under out/corpus-exports for QA')
    parser.add_argument('--only',nargs='*');args=parser.parse_args()
    opener=build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def call(method,path,body=None):
        request=Request(args.base+path,json.dumps(body).encode() if body is not None else None,
            headers={'Content-Type':'application/json','X-CAD-Request':'1'},method=method)
        try:
            with opener.open(request,timeout=120) as response:return response.status,json.load(response)
        except HTTPError as error:return error.code,json.load(error)
    email='corpus-'+secrets.token_hex(8)+'@example.com';password=secrets.token_urlsafe(24)
    assert call('POST','/auth/register',{'name':'Corpus QA','email':email,'password':password})[0]==201
    assert call('POST','/auth/login',{'email':email,'password':password})[0]==200
    result={'scope':'real account API; geometry subset, no independent CAD fidelity certification','files':[],'auxiliary':[]}
    output=Path(args.output);output.parent.mkdir(parents=True,exist_ok=True)
    formats={'.dwg':'DWG','.dxf':'DXF','.svg':'SVG','.pdf':'PDF','.dwf':'DWF','.dwfx':'DWFx','.cadview':'THREEJSVIEW'}
    for path in sorted(Path(args.directory).rglob('*')):
        if not path.is_file():continue
        if path.suffix.lower() not in formats:result['auxiliary'].append(path.as_posix());continue
        if args.only and path.name not in args.only:continue
        started=time.monotonic();payload=path.read_bytes();digest=hashlib.sha256(payload).hexdigest();form=formats[path.suffix.lower()]
        row={'path':path.as_posix(),'formatForm':form,'bytes':len(payload),'sha256':digest,'conversions':[]};drawing=None
        try:
            status,upload=call('POST','/v1/drawings/uploads',{'filename':path.name,'bytes':len(payload),'formatForm':form})
            if status!=201:raise ValueError(upload.get('error',upload))
            drawing=upload['drawing']['id']
            with urlopen(Request(upload['uploadUrl'],payload,method='PUT'),timeout=180) as response:assert response.status==200
            status,source=call('POST',f'/v1/drawings/{drawing}/complete-upload',{})
            assert status==200 and source['sha256']==digest,(status,source)
            for target in args.targets:
                status,job=call('POST','/v1/conversions',{'sourceVersionId':drawing,'formatForm':form,'formatTo':target,'mode':'geometry'})
                if status!=202:row['conversions'].append({'formatTo':target,'status':'rejected','error':job.get('error')});continue
                deadline=time.monotonic()+1000
                while job['status'] in ('queued','running') and time.monotonic()<deadline:
                    time.sleep(.5);_,job=call('GET',f'/v1/jobs/{job["id"]}')
                conversion={'formatTo':target,'jobId':job['id'],'status':job['status']}
                if 'error' in job:conversion['error']=job['error']
                if job['status']=='succeeded':
                    status,signed=call('GET',f'/v1/jobs/{job["id"]}/artifacts/report.json')
                    with urlopen(signed['url'],timeout=60) as response:report=json.load(response)
                    conversion.update(export=report['export'],unsupported=report['metrics']['unsupportedTypes'])
                    if args.save_artifacts:
                        import shutil
                        _,signed=call('GET',f'/v1/jobs/{job["id"]}/artifacts/{report["artifact"]}')
                        destination=Path('out/corpus-exports')/(path.name+'.'+target.lower());destination.parent.mkdir(parents=True,exist_ok=True)
                        with urlopen(signed['url'],timeout=180) as response,destination.open('wb') as stream:shutil.copyfileobj(response,stream)
                        conversion['savedArtifact']=destination.as_posix()
                row['conversions'].append(conversion)
        except Exception as error:row['error']=str(error)[:1000]
        finally:
            row['sourceUnchanged']=hashlib.sha256(path.read_bytes()).hexdigest()==digest
            row['seconds']=round(time.monotonic()-started,2)
            if args.cleanup and drawing:call('DELETE',f'/v1/drawings/{drawing}')
            result['files'].append(row);output.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
            print(json.dumps({k:v for k,v in row.items() if k not in ('sha256',)},ensure_ascii=True),flush=True)
    call('POST','/auth/logout',{})
    return 0 if all(not r.get('error') and all(c['status']=='succeeded' for c in r['conversions']) for r in result['files']) else 1


if __name__=='__main__':raise SystemExit(main())
