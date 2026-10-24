"""Local real-file API smoke test; generated artifacts remain under out/."""
import hashlib
import json
from pathlib import Path
import time
from urllib.request import Request,urlopen
from urllib.error import HTTPError

ROOT=Path(__file__).resolve().parents[1]
BASE='http://127.0.0.1:8099'

def call(route,body=None,kind='application/json'):
    req=Request(BASE+route,data=body,headers={'Content-Type':kind} if body is not None else {})
    with urlopen(req,timeout=30) as response:return json.load(response)

def main():
    results=[]
    for source,form in [(ROOT/'E1 - Standard/ECS Symbols & Layers-init.dwg','DWG'),
                        (ROOT/'out/ecs-viewport-snapshot.json','THREEJSVIEW')]:
        digest=hashlib.sha256(source.read_bytes()).hexdigest()
        doc=call('/v1/documents?formatForm='+form,source.read_bytes(),'application/octet-stream')
        assert doc['sha256']==digest and doc['immutable']
        for target,name in [('SVG','output.svg'),('DXF','output.dxf'),('THREEJSVIEW','view.cadview')]:
            request={'sourceVersionId':doc['sourceVersionId'],'formatForm':form,'formatTo':target}
            body=json.dumps(request).encode();assessment=call('/v1/conversions/preflight',body)
            assert assessment['ready'] and not assessment['complete']
            job=call('/v1/conversions',body);deadline=time.monotonic()+180
            while True:
                state=call(job['statusUrl'])
                if state['status'] in ('succeeded','failed'):break
                if time.monotonic()>deadline:raise TimeoutError(job['id'])
                time.sleep(.25)
            assert state['status']=='succeeded',state
            assert {a['name'] for a in state['artifacts']}=={name,'report.json','metrics.json'}
            report=call(job['statusUrl']+'/artifacts/report.json')
            assert report['sourceSha256']==digest and not report['complete']
            results.append({'formatForm':form,'formatTo':target,'sourceSha256':digest,'jobId':job['id'],
                            'artifacts':[a['name'] for a in state['artifacts']],
                            'layers':len(report['metrics']['layers']),'complete':report['complete']})
        unsupported={'sourceVersionId':doc['sourceVersionId'],'formatForm':form,'formatTo':'DWG'}
        try:call('/v1/conversions',json.dumps(unsupported).encode());raise AssertionError('Unsupported route accepted')
        except HTTPError as error:assert error.code==422 and json.load(error)['error']['code']=='UNSUPPORTED_CONVERSION'
        assert hashlib.sha256(source.read_bytes()).hexdigest()==digest
    result={'url':BASE,'results':results,'sourceUnchanged':True,'independentCadOracleVerified':False}
    (ROOT/'out/conversion-api-result.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(result))

if __name__=='__main__':main()
