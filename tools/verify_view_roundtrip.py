"""Compare analytic measurements of a real browser capture with its source view."""
import hashlib
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from cad_native.scene import analyze
from cad_native.view import read_snapshot
from cad_native import dxf

def main():
    source=ROOT/'out/ecs-view/view.cadview';capture=ROOT/'out/ecs-viewport-snapshot.json'
    before=read_snapshot(source);after=read_snapshot(capture)
    a={v['layerId']:v for v in analyze(before)[1]['layers']}
    b={v['layerId']:v for v in analyze(after)[1]['layers']}
    assert set(a)==set(b)
    deltas={k:abs(a[k]['totalMeasuredLength3d']-b[k]['totalMeasuredLength3d']) for k in a}
    assert max(deltas.values())<1e-5,deltas
    # Writer -> original reader is a regression check, not an independent CAD oracle.
    out=ROOT/'out/viewport-dxf-roundtrip.dxf';report=dxf.write(after,out)
    reread=dxf.read(out);c={v['name']:v for v in analyze(reread)[1]['layers']}
    dxf_deltas={k:abs(b[k]['totalMeasuredLength3d']-c[report['layerNameMap'][k]]['totalMeasuredLength3d']) for k in b}
    assert max(dxf_deltas.values())<1e-4,sorted(dxf_deltas.items(),key=lambda item:-item[1])[:3]
    result={'layers':len(a),'captureSha256':hashlib.sha256(capture.read_bytes()).hexdigest(),
        'sourceViewSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
        'maxBrowserCaptureLayerLengthDifference':max(deltas.values()),
        'maxDxfSelfRoundtripLayerLengthDifference':max(dxf_deltas.values()),
        'unit':before['units'],'independentCadOracleVerified':False,
        'scope':'Supported measured curves/segments, excluding text, fill edges and unsupported source entities'}
    (ROOT/'out/view-roundtrip-result.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print(json.dumps(result))

if __name__=='__main__':main()
