"""Exercise the running HTTP service with a real, immutable local DWG."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8099')
    parser.add_argument('--file', type=Path, required=True)
    parser.add_argument('--out', type=Path, default=Path('out/service-smoke.json'))
    parser.add_argument('--timeout', type=int, default=960)
    args = parser.parse_args()
    token = os.environ.get('CAD_API_TOKEN', '')
    headers = {'Authorization': 'Bearer '+token} if token else {}

    def call(path, data=None):
        values = {**headers, 'Content-Type': 'application/octet-stream'}
        with urlopen(Request(args.url.rstrip('/')+path, data=data, headers=values), timeout=60) as response:
            return response.status, response.read()

    assert call('/healthz')[0] == 200
    capability = json.loads(call('/v1/capabilities')[1])
    assert len(capability['versions']) == 13 and not capability['complete']
    original = args.file.read_bytes()
    digest = hashlib.sha256(original).hexdigest()
    status, payload = call('/v1/drawings?svg=true', original)
    assert status == 202
    accepted = json.loads(payload)
    deadline = time.monotonic()+args.timeout
    while True:
        job = json.loads(call(accepted['statusUrl'])[1])
        if job['status'] in ('succeeded', 'failed'):
            break
        if time.monotonic() > deadline:
            raise TimeoutError('Job did not finish within smoke-test deadline')
        time.sleep(1)
    assert job['status'] == 'succeeded', job
    prefix = accepted['statusUrl']+'/artifacts/'
    report = json.loads(call(prefix+'report.json')[1])
    layers = json.loads(call(prefix+'layers.json')[1])
    inserts = json.loads(call(prefix+'inserts.json')[1])
    svg = call(prefix+'preview.svg')[1]
    assert ET.fromstring(svg).tag == '{http://www.w3.org/2000/svg}svg'
    assert report['source']['sha256'] == digest == layers['source']['sha256']
    assert report['summary']['complete'] is False
    assert inserts['complete'] is False
    assert hashlib.sha256(args.file.read_bytes()).hexdigest() == digest
    try:
        call('/v1/drawings', b'AC1027'+b'\0'*250)
        raise AssertionError('Unimplemented format accepted')
    except HTTPError as error:
        assert error.code == 422
        assert json.loads(error.read())['error']['code'] == 'UNSUPPORTED_DWG_VERSION'
    result = {'passed': True, 'jobId': job['id'], 'sourceSha256': digest,
              'sourceUnchanged': True, 'summary': report['summary'],
              'svgPreview': report['svgPreview'], 'insertOccurrences': len(inserts['inserts']),
              'downloadedSvgBytes': len(svg), 'unsupportedVersionRejected': True}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({'passed': True, 'jobId': job['id'], 'objects': report['summary']['objectsTotal'],
                      'layers': len(layers['layers']), 'svgBytes': len(svg)}))


if __name__ == '__main__':
    main()
