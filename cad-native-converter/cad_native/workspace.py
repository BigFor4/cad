"""Authenticated, version-bound edit overlays stored alongside immutable sources."""
import math
from .api_errors import ApiError
from .view import strict_json
from .binary import DwgError

def workspace_route(store,handler,file,version):
    from .cloud import stamp
    method=handler.command
    if method=='GET':
        saved=version.get('workspace')
        handler.json_response(200,{'revision':saved.get('revision',0) if saved else 0,'baseRevision':saved.get('baseRevision') if saved else None,'url':store.url(saved['key']) if saved else None})
        return
    if method!='POST':raise ApiError(405,'METHOD_NOT_ALLOWED','Use GET or POST.')
    if handler.headers.get_content_type()!='application/json':raise ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Send application/json.')
    try:body=strict_json(handler.rfile.read(handler.content_length(128*1024*1024)))
    except (ValueError,UnicodeError,DwgError):raise ApiError(400,'INVALID_JSON','Invalid saved drawing.')
    if not isinstance(body,dict) or set(body)!={'revision','baseRevision','state'}:raise ApiError(400,'INVALID_OPTIONS','Invalid save request.')
    state=body['state']
    if not isinstance(state,dict) or state.get('schemaVersion')!='cad-workspace-v1' or any(not isinstance(state.get(k),list) for k in ('changes','added','removed')) or sum(len(state[k]) for k in ('changes','added','removed'))>200000:
        raise ApiError(400,'INVALID_OPTIONS','Invalid workspace state.')
    def validate(value,depth=0):
        if depth>64:raise ApiError(400,'INVALID_OPTIONS','Workspace nesting limit.')
        if isinstance(value,dict):
            for k,v in value.items():
                if k in ('__proto__','prototype','constructor'):raise ApiError(400,'INVALID_OPTIONS','Invalid workspace key.')
                validate(v,depth+1)
        elif isinstance(value,list):
            for v in value:validate(v,depth+1)
        elif isinstance(value,float) and not math.isfinite(value):raise ApiError(400,'INVALID_OPTIONS','Invalid workspace coordinate.')
    validate(state)
    with store.locked_file(version['ownerId'],file['id']):
        version=store.version(version['ownerId'],file,version['id'])
        saved=version.get('workspace') or {};revision=saved.get('revision',0)
        job=store.db.jobs.find_one({'id':version.get('currentJobId'),'ownerId':version['ownerId']}) or {}
        base=str(job.get('id',''))+':'+str(job.get('generation',0))
        if body['revision']!=revision:raise ApiError(409,'WORKSPACE_CONFLICT','This drawing was saved in another tab. Reload before saving.')
        if body['baseRevision']!=base:raise ApiError(409,'WORKSPACE_BASE_CHANGED','The drawing was rebuilt. Reload before saving.')
        revision+=1;key=version['sourceKey'].rsplit('/',1)[0]+'/workspace/'+str(revision)+'.json';updated=stamp()
        store.put_json(key,state)
        store.db.drawings.update_one({'id':version['id'],'ownerId':version['ownerId']},{'$set':{'workspace':{'revision':revision,'baseRevision':base,'key':key},'updatedAt':updated}})
        store.db.files.update_one({'id':file['id'],'ownerId':version['ownerId']},{'$set':{'updatedAt':updated}})
    handler.json_response(200,{'revision':revision,'baseRevision':base,'updatedAt':updated})
