"""Merge bounded viewport edits with the complete immutable base on the server."""
import json,re,tempfile
from pathlib import Path
from .binary import DwgError
from .view import strict_json,read_snapshot

SCHEMA='cad-large-edit-snapshot-v1'

def authorized_base(store,owner,doc):
    version=doc.get('baseVersionId');job_id=doc.get('baseJobId')
    if not all(isinstance(v,str) and re.fullmatch('[a-f0-9]{32}',v) for v in (version,job_id)):
        raise DwgError('LARGE_EDIT_BASE_INVALID')
    # Resolve private object keys from owner-scoped records, never client URLs.
    source=store.db.drawings.find_one({'id':version,'ownerId':owner,'formatForm':'DWG','status':{'$ne':'deleted'}})
    job=store.db.jobs.find_one({'id':job_id,'ownerId':owner,'sourceVersionId':version,
                              'generation':doc.get('baseGeneration'),'status':'succeeded'})
    if not source or not job:raise DwgError('LARGE_EDIT_BASE_UNAVAILABLE_OR_CHANGED')
    return source

def merge(base,patch,removed):
    if not isinstance(removed,list) or len(removed)>200000:raise DwgError('LARGE_EDIT_REMOVAL_LIMIT')
    keys=set()
    for source in removed:
        if not isinstance(source,dict) or set(source)!={'handle','instancePath'} or not isinstance(source['handle'],str) or not isinstance(source['instancePath'],list) or any(not isinstance(v,str) for v in source['instancePath']):
            raise DwgError('LARGE_EDIT_SOURCE_INVALID')
        keys.add((source['handle'],tuple(source['instancePath'])))
    present={(e.get('handle'),tuple(e.get('instancePath',[]))) for e in base['entities']}
    if not keys.issubset(present):raise DwgError('LARGE_EDIT_SOURCE_NOT_FOUND')
    entities=[e for e in base['entities'] if (e.get('handle'),tuple(e.get('instancePath',[]))) not in keys]
    entities.extend({**e,'id':'edited:'+e['id']} for e in patch['entities'])
    layers={l['id']:l for l in base['layers']}
    layers.update({l['id']:l for l in patch['layers']})
    entities=[{**e,'visible':False} if layers.get(e['layerId'],{}).get('visible') is False else e for e in entities]
    return {**base,'entities':entities,'layers':list(layers.values()),
            'issues':[*base.get('issues',[]),{'code':'LARGE_EDIT_OVERLAY_MERGED','removedOccurrences':len(base['entities'])-len(entities)+len(patch['entities']),'editedEntities':len(patch['entities'])}],
            'complete':False,'autocadComparisonVerified':False}

def read(path,base_path,progress=None):
    from .reader import read_drawing
    from .scene import from_drawing
    doc=strict_json(Path(path).read_bytes())
    if doc.get('schemaVersion')!=SCHEMA or base_path is None:raise DwgError('LARGE_EDIT_AUTHORIZED_BASE_REQUIRED')
    with tempfile.TemporaryDirectory(prefix='cad-edit-overlay-') as temp:
        patch_path=Path(temp)/'patch.json';patch_path.write_text(json.dumps(doc['snapshot'],ensure_ascii=False,allow_nan=False),encoding='utf8')
        patch=read_snapshot(patch_path)
    base=from_drawing(read_drawing(base_path,compact=True,progress=progress))
    return merge(base,patch,doc.get('removedSources'))
