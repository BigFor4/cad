"""Build the small implemented API contract separately from future conversion proposals."""
import json
import copy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def response(description, schema=None):
    result = {'description': description}
    if schema:
        result['content'] = {'application/json': {'schema': schema}}
    return result


def main():
    generic = {'type': 'object', 'additionalProperties': True}
    paths = {}
    for route, operation_id, summary in (
        ('/healthz', 'getRuntimeHealth', 'Health'),
        ('/readyz', 'getRuntimeReadiness', 'Worker readiness'),
        ('/v1/capabilities', 'getRuntimeCapabilities', 'Actual reader coverage'),
        ('/v1/jobs/{jobId}', 'getRuntimeJob', 'Poll a read job'),
        ('/v1/jobs/{jobId}/artifacts/{name}', 'getRuntimeArtifact', 'Download a completed artifact'),
    ):
        op = {'operationId': operation_id, 'summary': summary,
              'x-implementation-status': 'implemented', 'responses': {'200': response('OK', generic)}}
        if route in ('/healthz', '/readyz'):
            op['security'] = []
            op['responses']['503'] = response('Worker unavailable', generic)
        else:
            op['responses']['401'] = response('Invalid service bearer', generic)
        if '{jobId}' in route:
            op['parameters'] = [{'name': 'jobId', 'in': 'path', 'required': True,
                                 'schema': {'type': 'string', 'pattern': '^[0-9a-f]{32}$'}}]
            op['responses']['404'] = response('Not found', generic)
        if '{name}' in route:
            op['parameters'].append({'name': 'name', 'in': 'path', 'required': True,
                'schema': {'type': 'string', 'enum': ['drawing.json', 'layers.json', 'blocks.json', 'inserts.json', 'report.json', 'preview.svg','output.svg','output.dxf','view.cadview','metrics.json']}})
            op['responses']['409'] = response('MODEL_NOT_READY', generic)
            op['responses']['200'] = {'description': 'Artifact stream; SVG is partial', 'content': {
                'application/json': {'schema': generic},
                'image/svg+xml': {'schema': {'type': 'string'}}}}
        paths[route] = {'get': op}
    paths['/v1/drawings'] = {'post': {
        'operationId': 'submitRuntimeRead', 'summary': 'Upload raw DWG for a partial native read',
        'x-implementation-status': 'implemented',
        'description': 'AC1021/AC1024/AC1032 partial reader. Fixed Content-Length required; no multipart or format-pair conversion.',
        'parameters': [{'name': 'svg', 'in': 'query', 'schema': {'type': 'boolean', 'default': False}}],
        'requestBody': {'required': True, 'content': {'application/octet-stream': {'schema': {'type': 'string', 'format': 'binary'}}}},
        'responses': {str(code): response(label, generic) for code, label in (
            (202, 'Queued job; not proof of complete decoding'), (400, 'Invalid options or truncated upload'),
            (401, 'Invalid bearer'), (411, 'Content-Length required'), (413, 'Upload too large'),
            (415, 'Raw DWG media type required'), (422, 'Invalid or unsupported DWG'), (429, 'Queue full'))}
    }}
    auth = {'InternalBearer': {'type': 'http', 'scheme': 'bearer',
                              'description': 'Required when CAD_API_TOKEN is configured; always required for non-loopback binding.'}}
    runtime = {'openapi': '3.1.0', 'info': {'title': 'CAD Native — Runtime Reader and Conversion API', 'version': '0.1.0',
        'description': 'Implemented routes only. Upload raw file content to /v1/documents, then convert its sourceVersionId. URL import is planning-only in /openapi-proposal.json. Native fidelity remains partial; complete=false.'},
        'x-implementation-status': 'implemented-partial-reader', 'servers': [{'url': '/'}],
        'security': [{'InternalBearer': []}], 'components': {'securitySchemes': auth}, 'paths': paths}
    keys = ['DWG', 'DXF', 'DWF', 'DWFx', 'SVG', 'PDF', 'THREEJSVIEW']
    conversion_schema = {'type': 'object', 'additionalProperties': False,
        'required': ['sourceVersionId', 'formatForm', 'formatTo'], 'properties': {
            'sourceVersionId': {'type': 'string', 'minLength': 1},
            'formatForm': {'type': 'string', 'enum': keys, 'description': 'Declared source format, validated against uploaded bytes or viewport snapshot.'},
            'formatTo': {'type': 'string', 'enum': keys, 'description': 'Exactly one requested output format.'},
            'mode': {'type': 'string', 'enum': ['geometry', 'presentation', 'strict-native']},
            'targetOptions': {'type': 'object', 'additionalProperties': True,
                'description': 'Validated per selected target profile; detailed profile schema is still planned.'},
            'calibration': generic,
            'pageIds': {'type': 'array', 'items': {'type': 'string'}, 'minItems': 1, 'uniqueItems': True},
            'curveTolerance': {'type': 'object', 'required': ['value', 'unit'], 'properties': {
                'value': {'type': 'number', 'exclusiveMinimum': 0}, 'unit': {'type': 'string'},
                'space': {'type': 'string', 'enum': ['model', 'paper']}}},
        }}
    proposal_paths = {}
    for route, name in (('/v1/conversions/preflight', 'Preflight one requested target'),
                         ('/v1/conversions', 'Convert one formatForm to one formatTo')):
        proposal_paths[route] = {'post': {'summary': name, 'operationId': 'plan'+('Preflight' if route.endswith('preflight') else 'Convert'),
            'x-implementation-status': 'planning-only',
            'description': 'Full-fidelity profiles are NOT IMPLEMENTED; implemented subsets are described separately in /openapi.json. Exact fields formatForm and formatTo; sourceVersionId comes from raw content upload or, once implemented, URL import. Seven formats on both sides, one output per request, no array/all/fallback.',
            'requestBody': {'required': True, 'content': {'application/json': {'schema': conversion_schema,
                'example': {'sourceVersionId': 'viewport-snapshot-version-id', 'formatForm': 'THREEJSVIEW',
                            'formatTo': 'DWG', 'targetOptions': {'version': 'AC1024', 'profile': 'cad-2d-subset'}}}}},
            'responses': {'200' if route.endswith('preflight') else '202': response('Planned response only', generic),
                          '400': response('INVALID_FORMAT_PAIR or INVALID_TARGET_OPTIONS', generic),
                          '422': response('SOURCE_FORMAT_MISMATCH, VIEW_SNAPSHOT_INVALID, UNSUPPORTED_CONVERSION or calibration/coverage issue', generic)}}}
    proposal = {'openapi': '3.1.0', 'info': {'title': 'CAD Native — Source Import and Full Conversion Proposal', 'version': '0.3.0-draft',
        'description': 'Design only: URL source import and full-fidelity conversion profiles. Runtime already has raw content upload and partial conversion handlers; use /openapi.json for executable operations.'},
        'x-implementation-status': 'planning-only', 'servers': [{'url': '/'}],
        'security': [{'InternalBearer': []}], 'components': {'securitySchemes': auth}, 'paths': proposal_paths}
    runtime_schema=copy.deepcopy(conversion_schema)
    runtime_schema['properties'].pop('calibration',None)
    runtime_schema['properties'].pop('pageIds',None)
    runtime_schema['properties'].pop('curveTolerance',None)
    runtime_schema['properties']['targetOptions']={'type':'object','additionalProperties':False,'properties':{
        'paper':{'type':'boolean','default':True},'version':{'type':'string','enum':['AC1024']},
        'profile':{'type':'string','enum':['static-2d-subset','ascii-ac1024-geometry-subset','diagnostic-analytic-0.1']},
        'curveTolerance':{'type':'object','additionalProperties':False,'required':['value','unit'],
            'properties':{'value':{'type':'number','exclusiveMinimum':0},'unit':{'type':'string'}}}}}
    runtime['paths']['/v1/documents']={'post':{'operationId':'uploadDocument','summary':'Upload immutable DWG, ASCII DXF or CADVIEW snapshot',
        'description':'Send file content directly as raw bytes (Buffer/file/known-length stream), not JSON/base64 or multipart. Fixed Content-Length, at most 128 MiB. Returns immutable sourceVersionId/SHA256; use that ID in conversion preflight/submit. URL JSON is not accepted here; /v1/documents/from-url is planning-only in the proposal.',
        'x-implementation-status':'implemented-subset','parameters':[{'name':'formatForm','in':'query','required':True,'schema':{'type':'string','enum':keys}}],
        'requestBody':{'required':True,'content':{'application/octet-stream':{'schema':{'type':'string','format':'binary'}}}},
        'responses':{str(code):response(label,generic) for code,label in [(201,'Immutable source version'),(400,'Invalid format key'),(401,'Unauthorized'),(411,'Content-Length required'),(413,'Too large'),(415,'Raw bytes required'),(422,'Reader unsupported or source mismatch'),(429,'Queue full')]}}}
    runtime['paths']['/v1/documents/{sourceVersionId}']={'get':{'operationId':'getDocument','summary':'Read immutable source metadata',
        'x-implementation-status':'implemented','parameters':[{'name':'sourceVersionId','in':'path','required':True,'schema':{'type':'string','pattern':'^[0-9a-f]{32}$'}}],
        'responses':{'200':response('Source metadata',generic),'401':response('Unauthorized',generic),'404':response('Not found',generic)}}}
    for route in ('/v1/conversions/preflight','/v1/conversions'):
        op=copy.deepcopy(proposal_paths[route]['post']);op['operationId']='runtime'+('Preflight' if route.endswith('preflight') else 'Convert')
        op['x-implementation-status']='implemented-subset'
        op['description']='DWG/ASCII DXF/THREEJSVIEW -> SVG/ASCII DXF/THREEJSVIEW geometry subset. Other routes and strict-native return 422. No fallback. Preflight checks routing/options, not complete content fidelity.'
        op['requestBody']['content']['application/json']['schema']=runtime_schema
        op['requestBody']['content']['application/json']['example']={'sourceVersionId':'replace-with-upload-id','formatForm':'DWG','formatTo':'THREEJSVIEW','targetOptions':{'profile':'diagnostic-analytic-0.1'}}
        op['responses'].update({'401':response('Unauthorized',generic),'404':response('Source not found',generic),'429':response('Queue full',generic)})
        op['responses']['200' if route.endswith('preflight') else '202']=response('Route/options ready (partial)' if route.endswith('preflight') else 'Queued conversion job',generic)
        runtime['paths'][route]={'post':op}

    source_id={'type':'string','pattern':'^[0-9a-f]{32}$'}
    sha={'type':'string','pattern':'^[0-9a-f]{64}$'}
    source_request={'type':'object','additionalProperties':False,'required':['formatForm','url'],'properties':{
        'formatForm':{'type':'string','enum':keys,'description':'Must have an implemented source reader before any upstream request.'},
        'url':{'type':'string','format':'uri','pattern':r'^https://[^\s]+$','maxLength':8192,'writeOnly':True,
            'description':'Direct HTTPS file download URL; signed query allowed. No userinfo/fragment/custom auth headers. Never returned or logged.'},
        'filename':{'type':'string','minLength':1,'maxLength':255,'description':'Display name only; never a filesystem path.'},
        'expectedSha256':{**sha,'description':'Optional digest of exact downloaded bytes; mismatch fails the import job.'}}}
    import_errors=['INVALID_JSON','INVALID_SOURCE_REQUEST','INVALID_SOURCE_URL','UNAUTHORIZED','INPUT_LIMIT_EXCEEDED',
        'UNSUPPORTED_MEDIA_TYPE','UNSUPPORTED_CONVERSION','SOURCE_URL_BLOCKED','QUEUE_FULL','SOURCE_URL_IMPORT_DISABLED',
        'DOWNLOAD_DNS_FAILED','DOWNLOAD_TLS_FAILED','DOWNLOAD_TIMEOUT','DOWNLOAD_REDIRECT_LIMIT','DOWNLOAD_HTTP_ERROR',
        'DOWNLOAD_TOO_LARGE','DOWNLOAD_TRUNCATED','DOWNLOAD_ENCODING_UNSUPPORTED','SOURCE_FORMAT_MISMATCH',
        'SOURCE_HASH_MISMATCH','INVALID_SOURCE_OR_GEOMETRY','STORAGE_LIMIT_EXCEEDED','SOURCE_IMPORT_INTERRUPTED']
    import_error={'type':'object','additionalProperties':False,'required':['code','message'],'properties':{
        'code':{'type':'string','enum':import_errors},'message':{'type':'string','description':'Sanitized; no source URL/query/credentials.'},
        'upstreamStatus':{'type':'integer','minimum':100,'maximum':599}}}
    imported_source={'type':'object','additionalProperties':False,'required':['formatForm','sha256','bytes','immutable'],'properties':{
        'formatForm':{'type':'string','enum':keys},'sha256':sha,'bytes':{'type':'integer','minimum':1,'maximum':128*1024*1024},
        'immutable':{'type':'boolean','const':True}}}
    def import_state(statuses,phases,extra=None):
        return {'type':'object','additionalProperties':False,'required':['id','kind','status','phase',*(extra or {})],
            'properties':{'id':source_id,'kind':{'type':'string','const':'source-import'},
                'status':{'type':'string','enum':statuses},'phase':{'type':'string','enum':phases},
                'statusUrl':{'type':'string','pattern':'^/v1/jobs/[0-9a-f]{32}$'},
                'artifacts':{'type':'array','maxItems':0},**(extra or {})}}
    import_job={'oneOf':[
        import_state(['queued'],['queued']),
        import_state(['running'],['downloading','validating','persisting']),
        import_state(['succeeded'],['completed'],{'sourceVersionId':source_id,'source':imported_source}),
        import_state(['failed'],['failed'],{'error':import_error})]}
    proposal['components']['schemas']={'UrlSourceRequest':source_request,'SourceImportJob':import_job,
        'SourceImportError':{'type':'object','additionalProperties':False,'required':['error'],'properties':{'error':import_error}}}
    error_response=lambda label:response(label,{'$ref':'#/components/schemas/SourceImportError'})
    accepted={'id':'2'*32,'kind':'source-import','status':'queued','phase':'queued','statusUrl':'/v1/jobs/'+'2'*32}
    completed={'id':'2'*32,'kind':'source-import','status':'succeeded','phase':'completed','sourceVersionId':'1'*32,
               'source':{'formatForm':'DWG','sha256':'a'*64,'bytes':767854,'immutable':True},'artifacts':[]}
    proposal_paths['/v1/documents/from-url']={'post':{
        'operationId':'planImportDocumentUrl','summary':'Import file content from a direct HTTPS URL (planned)',
        'tags':['Source ingestion'],'x-implementation-status':'planning-only',
        'description':'NOT IMPLEMENTED; current runtime returns 404. Async download -> byte limit/hash/format/structural validation -> immutable sourceVersionId. Poll GET /v1/jobs/{jobId}; succeeded exposes sourceVersionId for the existing preflight/conversion flow. Failures after HTTP 202 are failed job records returned by GET with HTTP 200. HTTPS/443, public destination policy, pinned validated DNS/peer, manually checked redirects <=3, no implicit proxy or forwarded service bearer. Stream <=128 MiB, total download deadline 120s, connect/DNS 10s and idle read 15s. No remote fetch when viewing docs. See docs/21-content-and-url-source-plan.md.',
        'requestBody':{'required':True,'content':{'application/json':{
            'schema':{'$ref':'#/components/schemas/UrlSourceRequest'},
            'example':{'formatForm':'DWG','url':'https://files.example.com/drawings/example.dwg','filename':'example.dwg','expectedSha256':'a'*64}}}},
        'responses':{
            '202':{'description':'Queued source-import, not yet a valid source and not a conversion job.',
                'content':{'application/json':{'schema':{'$ref':'#/components/schemas/SourceImportJob'},'example':accepted}}},
            '400':error_response('INVALID_JSON / INVALID_SOURCE_REQUEST / INVALID_SOURCE_URL'),
            '401':error_response('UNAUTHORIZED'), '413':error_response('INPUT_LIMIT_EXCEEDED (request JSON)'),
            '415':error_response('UNSUPPORTED_MEDIA_TYPE'),
            '422':error_response('UNSUPPORTED_CONVERSION / SOURCE_URL_BLOCKED detected before enqueue'),
            '429':error_response('QUEUE_FULL'), '503':error_response('SOURCE_URL_IMPORT_DISABLED / STORAGE_LIMIT_EXCEEDED')},
        'x-poll':{'method':'GET','path':'/v1/jobs/{jobId}','successHttpStatus':200,
            'schema':{'$ref':'#/components/schemas/SourceImportJob'},
            'examples':{'succeeded':completed,'failed':{'id':'2'*32,'kind':'source-import','status':'failed','phase':'failed',
                'error':{'code':'SOURCE_HASH_MISMATCH','message':'Downloaded bytes do not match expectedSha256.'}}}}}}
    for name, value in [('runtime.openapi.json', runtime), ('conversion.proposal.openapi.json', proposal)]:
        (ROOT/'contracts'/name).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print('Built runtime (10 operations) and proposal (3 operations: URL import + full-fidelity conversion).')


if __name__ == '__main__':
    main()
