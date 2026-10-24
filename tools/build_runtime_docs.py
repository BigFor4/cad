"""Build the small implemented API contract separately from future conversion proposals."""
import json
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
                'schema': {'type': 'string', 'enum': ['drawing.json', 'layers.json', 'blocks.json', 'inserts.json', 'report.json', 'preview.svg']}})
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
    runtime = {'openapi': '3.1.0', 'info': {'title': 'CAD Native — Runtime Reader API', 'version': '0.1.0',
        'description': 'Implemented routes only. All native reads and SVG previews are partial; complete=false.'},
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
            'description': 'NOT IMPLEMENTED. Exact fields formatForm and formatTo; seven formats on both sides including THREEJSVIEW snapshots. One output per request, no array/all/fallback.',
            'requestBody': {'required': True, 'content': {'application/json': {'schema': conversion_schema,
                'example': {'sourceVersionId': 'viewport-snapshot-version-id', 'formatForm': 'THREEJSVIEW',
                            'formatTo': 'DWG', 'targetOptions': {'version': 'AC1024', 'profile': 'cad-2d-subset'}}}}},
            'responses': {'200' if route.endswith('preflight') else '202': response('Planned response only', generic),
                          '400': response('INVALID_FORMAT_PAIR or INVALID_TARGET_OPTIONS', generic),
                          '422': response('SOURCE_FORMAT_MISMATCH, VIEW_SNAPSHOT_INVALID, UNSUPPORTED_CONVERSION or calibration/coverage issue', generic)}}}
    proposal = {'openapi': '3.1.0', 'info': {'title': 'CAD Native — Conversion Proposal', 'version': '0.2.0-draft',
        'description': 'Design only. These routes have no conversion handlers. Do not execute against runtime.'},
        'x-implementation-status': 'planning-only', 'servers': [{'url': '/'}],
        'security': [{'InternalBearer': []}], 'components': {'securitySchemes': auth}, 'paths': proposal_paths}
    for name, value in [('runtime.openapi.json', runtime), ('conversion.proposal.openapi.json', proposal)]:
        (ROOT/'contracts'/name).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print('Built runtime (6 operations) and proposal (2 planned operations) contracts.')


if __name__ == '__main__':
    main()
