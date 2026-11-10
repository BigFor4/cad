"""Original, versioned view packet and bounded viewport snapshot import."""
from array import array
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
from .binary import DwgError
from .geometry import IDENTITY, multiply, transform
from .scene import analyze

MAGIC=b'CADVIEW1'
MAX_VALUES=6000000


def strict_json(data):
    def pairs(items):
        result={}
        for key,value in items:
            if key in result:raise DwgError('Duplicate JSON key')
            result[key]=value
        return result
    def bad(value):raise DwgError('Non-finite JSON number')
    return json.loads(data,object_pairs_hook=pairs,parse_constant=bad)


def finite(values,length=None):
    if not isinstance(values,(list,tuple)) or (length is not None and len(values)!=length) or len(values)>MAX_VALUES:
        raise DwgError('VIEW_SNAPSHOT_INVALID: invalid numeric array shape')
    if any(type(v) not in (int,float) or not math.isfinite(v) for v in values):raise DwgError('VIEW_SNAPSHOT_INVALID: non-finite/bool coordinates')
    return values


def matrix(value):
    finite(value,16)
    if value[12:]!=[0,0,0,1] and tuple(value[12:])!=(0,0,0,1):raise DwgError('VIEW_SNAPSHOT_INVALID: affine matrix required')
    return value


def packet_manifest(manifest):
    def metrics(value):return {k:v for k,v in value.items() if k!='lines'}
    texts=[]
    for item in manifest.get('texts',[]):
        if 'vectorRows' not in item:texts.append(item);continue
        texts.append({**item,'layout':metrics(item['layout']),
            **({'preparedParts':[{**part,'layout':metrics(part['layout'])} for part in item['preparedParts']]} if item.get('preparedParts') else {})})
    return {**manifest,'texts':texts}


def encode(path,manifest,parts):
    metadata=json.dumps(packet_manifest(manifest),ensure_ascii=False,allow_nan=False,separators=(',',':')).encode('utf-8')
    if len(metadata)>96*1024*1024 or 12+(len(metadata)+3)//4*4+sum(len(p) for p in parts)>128*1024*1024:raise DwgError('View output exceeds packet budget')
    with Path(path).open('wb') as stream:
        stream.write(MAGIC+struct.pack('<I',len(metadata))+metadata+b'\0'*((-len(metadata))%4))
        for part in parts:stream.write(part)


def decode(path):
    data=Path(path).read_bytes()
    if data.startswith(b'CADVIEWZ'):
        import zlib
        if len(data)<12:raise DwgError('VIEW_SNAPSHOT_INVALID: compressed header')
        expected=struct.unpack_from('<I',data,8)[0]
        if expected>512*1024*1024:raise DwgError('VIEW_SNAPSHOT_INVALID: compressed expansion limit')
        decoder=zlib.decompressobj(31);data=decoder.decompress(data[12:],expected+1)
        if not decoder.eof or len(data)!=expected:raise DwgError('VIEW_SNAPSHOT_INVALID: compressed length')
    if len(data)>512*1024*1024:raise DwgError('VIEW_SNAPSHOT_INVALID: input size limit')
    if data.startswith(MAGIC):
        if len(data)<12:raise DwgError('VIEW_SNAPSHOT_INVALID: truncated packet')
        size=struct.unpack_from('<I',data,8)[0];offset=12+(size+3)//4*4
        if size>96*1024*1024 or offset>len(data):raise DwgError('VIEW_SNAPSHOT_INVALID: invalid manifest length')
        manifest=strict_json(data[12:12+size]);binary=memoryview(data)[offset:]
    else:manifest=strict_json(data);binary=memoryview(b'')
    if not isinstance(manifest,dict) or manifest.get('schemaVersion') not in ('threejsview-v1','threejsview-snapshot-v1'):
        raise DwgError('VIEW_SNAPSHOT_INVALID: unsupported schemaVersion')
    return manifest,binary


def _array(value,binary):
    if isinstance(value,list):return finite(value)
    if not isinstance(value,dict):raise DwgError('VIEW_SNAPSHOT_INVALID: missing buffer descriptor')
    formats={'Float32Array':('f',4),'Float64Array':('d',8),'Uint16Array':('H',2),'Uint32Array':('I',4)}
    if value.get('type') not in formats:raise DwgError('VIEW_SNAPSHOT_INVALID: unsupported buffer type')
    kind,size=formats[value['type']];offset,length=value.get('offset'),value.get('length')
    if type(offset)!=int or type(length)!=int or min(offset,length)<0 or length>MAX_VALUES or offset%size or offset+length*size>len(binary):
        raise DwgError('VIEW_SNAPSHOT_INVALID: buffer range/alignment')
    return finite(list(struct.unpack_from('<'+str(length)+kind,binary,offset)))


def validate_scene(scene):
    if not isinstance(scene,dict) or not isinstance(scene.get('layers'),list) or not isinstance(scene.get('entities'),list):raise DwgError('VIEW_SNAPSHOT_INVALID: layers/entities required')
    if len(scene['entities'])>1000000 or len(scene['layers'])>10000:raise DwgError('VIEW_SNAPSHOT_INVALID: inventory limit')
    layers={layer['id'] for layer in scene['layers']}
    if len(layers)!=len(scene['layers']) or any(not isinstance(k,str) for k in layers):raise DwgError('VIEW_SNAPSHOT_INVALID: duplicate/invalid layer IDs')
    ids=set()
    def check(value,depth=0):
        if depth>64:raise DwgError('VIEW_SNAPSHOT_INVALID: nesting limit')
        if isinstance(value,float) and not math.isfinite(value):raise DwgError('VIEW_SNAPSHOT_INVALID: non-finite value')
        if isinstance(value,dict):
            for v in value.values():check(v,depth+1)
        elif isinstance(value,list):
            if len(value)>MAX_VALUES:raise DwgError('VIEW_SNAPSHOT_INVALID: array limit')
            for v in value:check(v,depth+1)
    check(scene)
    for entity in scene['entities']:
        if not isinstance(entity.get('id'),str) or entity['id'] in ids or entity.get('layerId') not in layers:raise DwgError('VIEW_SNAPSHOT_INVALID: entity identity/layer')
        ids.add(entity['id']);matrix(entity.get('matrix',list(IDENTITY)))
        g=entity.get('geometry')
        if g is not None and (not isinstance(g,dict) or not isinstance(g.get('kind'),str)):raise DwgError('VIEW_SNAPSHOT_INVALID: geometry kind')
        if not g:continue
        kind=g['kind']
        for key in ({'LINE':['start','end'],'CIRCLE':['center'],'ARC':['center'],'ELLIPSE':['center','majorAxis','normal'],
                     'POINT':['point'],'TEXT':['insertion'],'MTEXT':['insertion'],'ATTRIB':['insertion'],'ATTDEF':['insertion']}.get(kind,[])):
            finite(g.get(key),3)
        if kind in ('ARC','CIRCLE') and (type(g.get('radius')) not in (int,float) or g['radius']<=0):raise DwgError('VIEW_SNAPSHOT_INVALID: positive radius required')
        if kind in ('TEXT','MTEXT','ATTRIB','ATTDEF') and (not isinstance(g.get('text'),str) or len(g['text'])>100000 or type(g.get('height')) not in (int,float) or g['height']<=0):raise DwgError('VIEW_SNAPSHOT_INVALID: text metrics')
        if kind in ('LWPOLYLINE','POLYLINE_2D','MESH','SOLID','TRACE'):
            vertices=g.get('vertices')
            if not isinstance(vertices,list) or len(vertices)>MAX_VALUES//3:raise DwgError('VIEW_SNAPSHOT_INVALID: vertices')
            for point in vertices:finite(point,3)
            if kind=='MESH':
                indices=g.get('indices',list(range(len(vertices))))
                if not isinstance(indices,list) or len(indices)%3 or any(type(i)!=int or not 0<=i<len(vertices) for i in indices):raise DwgError('VIEW_SNAPSHOT_INVALID: mesh indices')
    return scene


def read_snapshot(path):
    manifest,binary=decode(path)
    if manifest.get('schemaVersion')=='threejsview-v1':
        scene=manifest.get('scene',{})
        compact={e['id']:e for e in scene.get('entities',[]) if e.get('packetGeometry')=='display-only'}
        if compact:
            recovered=[e for e in scene['entities'] if e['id'] not in compact]
            for obj in manifest['objects']:
                if obj['entityId'] not in compact:continue
                values=_array(obj['positions'],binary);vertices=[values[i:i+3] for i in range(0,len(values),3)]
                g={'kind':'LINE_SEGMENTS','vertices':vertices} if obj['kind']=='LineSegments' else {'kind':'LWPOLYLINE','vertices':vertices,'closed':False,'bulges':[]}
                if obj['kind'] in ('Fill','Triangles','IndexedMesh'):g={'kind':'MESH','vertices':vertices,'indices':_array(obj['indices'],binary) if obj['kind']=='IndexedMesh' else list(range(len(vertices))) if obj['kind']=='Triangles' else [v for i in range(1,len(vertices)-1) for v in (0,i,i+1)]}
                recovered_matrix=list(IDENTITY);origin=manifest['coordinates']['origin'];recovered_matrix[3],recovered_matrix[7],recovered_matrix[11]=origin
                recovered.append({**compact[obj['entityId']],'id':obj['id'],'matrix':recovered_matrix,'geometry':g})
            scene={**scene,'entities':recovered}
        scene=validate_scene(scene)
        scene['issues']=[*scene.get('issues',[]),{'code':'VIEW_SOURCE_NATIVE_PROVENANCE_NOT_VERIFIED'}]
        return scene
    layers=manifest.get('layers',[]);layer_ids={v['id'] for v in layers}
    world=matrix(manifest.get('coordinates',{}).get('viewToWcs',list(IDENTITY)))
    entities=[];issues=[];seen=set()
    if not isinstance(manifest.get('entities',[]),list):raise DwgError('VIEW_SNAPSHOT_INVALID: entities array')
    for entity in manifest.get('entities',[]):
        entities.append({**entity,'origin':'viewport-geometry-recovery'})
    objects=manifest.get('objects',[])
    if not isinstance(objects,list) or len(objects)>100000:raise DwgError('VIEW_SNAPSHOT_INVALID: object limit')
    for obj in objects:
        if obj.get('role','drawing') in ('helper','gizmo','selection','snap-marker','grid','debug'):continue
        oid=obj.get('id')
        if not isinstance(oid,str) or oid in seen:raise DwgError('VIEW_SNAPSHOT_INVALID: object ID')
        seen.add(oid)
        if obj.get('layerId') not in layer_ids:raise DwgError('VIEW_SNAPSHOT_INVALID: unknown layer')
        m=finite(obj.get('matrix',list(IDENTITY)),16)
        if obj.get('matrixStorage','column-major') not in ('column-major','row-major'):raise DwgError('VIEW_SNAPSHOT_INVALID: matrix convention')
        if obj.get('matrixStorage','column-major')=='column-major':m=[m[c*4+r] for r in range(4) for c in range(4)]
        m=multiply(world,matrix(m));positions=_array(obj.get('positions'),binary)
        if len(positions)%3:raise DwgError('VIEW_SNAPSHOT_INVALID: position stride')
        indices=_array(obj['indices'],binary) if obj.get('indices') is not None else list(range(len(positions)//3))
        if any(type(i)!=int or not 0<=i<len(positions)//3 for i in indices):raise DwgError('VIEW_SNAPSHOT_INVALID: bad index')
        draw=obj.get('drawRange',{'start':0,'count':len(indices)});start,count=draw.get('start'),draw.get('count')
        if type(start)!=int or type(count)!=int or min(start,count)<0 or start+count>len(indices):raise DwgError('VIEW_SNAPSHOT_INVALID: drawRange')
        indices=indices[start:start+count]
        vertices=[positions[i:i+3] for i in range(0,len(positions),3)]
        if 'visible' in obj and type(obj['visible'])!=bool:raise DwgError('VIEW_SNAPSHOT_INVALID: visibility must be boolean')
        kind=obj.get('kind');geometries=[]
        if kind in ('Line','LineLoop','LineSegments'):
            if kind=='LineSegments' and len(indices)%2:raise DwgError('VIEW_SNAPSHOT_INVALID: odd segment count')
            pairs=zip(indices[::2],indices[1::2]) if kind=='LineSegments' else zip(indices,indices[1:]+(indices[:1] if kind=='LineLoop' else []))
            geometries=[{'kind':'LINE','start':vertices[a],'end':vertices[b]} for a,b in pairs]
        elif kind=='Mesh':
            if len(indices)%3:raise DwgError('VIEW_SNAPSHOT_INVALID: triangle count')
            geometries=[{'kind':'MESH','vertices':vertices,'indices':indices}]
        elif kind=='Points':geometries=[{'kind':'POINT','point':vertices[i]} for i in indices]
        else:raise DwgError('VIEW_SNAPSHOT_INVALID: unsupported object kind')
        if obj.get('groups'):raise DwgError('VIEW_SNAPSHOT_INVALID: material groups require source-range decomposition by collector')
        group_ids=names(obj.get('groupIds',[]),'groupIds')
        for i,g in enumerate(geometries):entities.append({'id':f'{oid}:{i}','handle':f'{oid}:{i}',
            'sourceId':'viewport','layerId':obj['layerId'],'matrix':list(m),'geometry':g,
            'style':obj.get('style',{}),'visible':bool(obj.get('visible',True)),
            'decodeStatus':'decoded','nativeType':g['kind'],'origin':'viewport-geometry-recovery',**({'groupIds':group_ids} if group_ids else {})})
        if len(entities)>1000000:raise DwgError('VIEW_SNAPSHOT_INVALID: expanded entity limit')
    scene={'schemaVersion':'cad-scene-0.2','source':{'format':'THREEJSVIEW'},
        'units':manifest.get('units',{'unit':'drawing-unit','status':'unknown'}),
        'layers':layers,'entities':entities,'linetypes':manifest.get('linetypes',[]),'display':manifest.get('display',{}),
        'issues':issues+[{'code':'VIEWPORT_GEOMETRY_RECOVERY_NATIVE_SEMANTICS_UNAVAILABLE'}],
        'complete':False,'autocadComparisonVerified':False}
    inserts,groups=block_structure(manifest)
    if inserts:scene['inserts']=inserts
    if groups:scene['groups']=groups
    return validate_scene(scene)


def names(value,label):
    if not isinstance(value,list) or len(value)>64 or any(not isinstance(v,str) or len(v)>512 for v in value):raise DwgError('VIEW_SNAPSHOT_INVALID: '+label)
    return value


def block_structure(manifest):
    """Block references and editor groups carried by a snapshot, validated."""
    inserts=manifest.get('inserts',[]);groups=manifest.get('groups',[])
    if not isinstance(inserts,list) or len(inserts)>200000 or not isinstance(groups,list) or len(groups)>100000:raise DwgError('VIEW_SNAPSHOT_INVALID: block structure limit')
    result=[]
    for item in inserts:
        if not isinstance(item,dict) or not isinstance(item.get('handle'),str) or not isinstance(item.get('geometry'),dict):raise DwgError('VIEW_SNAPSHOT_INVALID: insert')
        names(item.get('instancePath',[]),'insert path');matrix(item.get('matrix'))
        if item.get('basePoint') is not None:finite(item['basePoint'],3)
        result.append(item)
    for group in groups:
        if not isinstance(group,dict) or not isinstance(group.get('id'),str) or not isinstance(group.get('name',''),str):raise DwgError('VIEW_SNAPSHOT_INVALID: group')
    return result,groups


def build_view(scene,tolerance=1.,static_snaps=False,compile_text=True,primitive_cache=None,fixed_origin=None,skip_metrics=False,compact_display_entities=False,analysis=None):
    static_snaps=False
    if skip_metrics:
        compile_primitive=primitive_cache.get if primitive_cache is not None else primitive
        compiled=[(entity,compile_primitive(entity,tolerance,static_snaps=False)) for entity in scene['entities']]
        metrics={'schemaVersion':'layer-metrics-0.1','units':scene['units'],'layers':[],'unsupportedTypes':{},'complete':False}
        snaps={'format':'analytic-snap-0.1','entities':[],'dynamicModesImplemented':False,'coordinateSpace':'WCS','complete':False}
    else:
        # Callers that already analysed the same scene pass it in; the result is identical.
        compiled,metrics,snaps=analysis if analysis is not None else analyze(scene,tolerance,static_snaps=static_snaps,primitive_cache=primitive_cache)
    if fixed_origin is not None:origin=list(fixed_origin)
    else:
        bounds=[layer['bounds'] for layer in metrics['layers'] if layer['bounds'] is not None]
        origin=[(min(box[0][k] for box in bounds)+max(box[1][k] for box in bounds))/2 for k in range(3)] if bounds else [0.,0.,0.]
    parts=[];offset=0;objects=[];text=[]
    def add_buffer(values):
        nonlocal offset
        data=array('f',values)
        if sys.byteorder!='little':data.byteswap()
        raw=data.tobytes();descriptor={'offset':offset,'length':len(data),'type':'Float32Array','itemSize':3}
        parts.append(raw);offset+=len(raw);return descriptor
    patterns={item['id']:item for item in scene.get('linetypes',[])}
    for entity,p in compiled:
        if p.get('displayMesh'):
            mesh=p['displayMesh'];descriptor=add_buffer([v for point in mesh['vertices'] for v in [point[k]-origin[k] for k in range(3)]])
            data=array('I',mesh['indices'])
            if sys.byteorder!='little':data.byteswap()
            raw=data.tobytes();indices={'offset':offset,'length':len(data),'type':'Uint32Array','itemSize':1}
            parts.append(raw);offset+=len(raw)
            objects.append({'id':entity['id']+':mesh','entityId':entity['id'],'kind':'IndexedMesh','layerId':entity['layerId'],
                'visible':entity.get('visible',True),'positions':descriptor,'indices':indices,'style':entity.get('style',{})})
        line_paths=p['paths'];decorations=[];patterned=False
        pattern=patterns.get(entity.get('sourceId','')+':'+str(entity.get('style',{}).get('resolvedLinetypeHandle')))
        wide_width=(entity.get('geometry') or {}).get('constantWidth',0.) if (entity.get('geometry') or {}).get('kind') in ('LWPOLYLINE','POLYLINE_2D') and not entity['geometry'].get('widths') else 0.
        if pattern and pattern.get('dashes') and (line_paths or wide_width) and entity['geometry']['kind']!='HATCH':
            from .scene import primitive
            from .linetype import stroke
            from .geometry import transform
            local=primitive({**entity,'geometry':{**entity['geometry'],'constantWidth':0.,'widths':[]} if wide_width else entity['geometry'],'matrix':list(IDENTITY)},tolerance)
            scale=scene.get('display',{}).get('linetypeScale',1.)*entity.get('style',{}).get('linetypeScale',1.)
            paths,decorations=stroke(local['paths'],pattern,scale)
            line_paths=[[transform(entity['matrix'],point) for point in path] for path in paths]
            if wide_width:
                from .stroke import ribbon
                p={**p,'fills':[[transform(entity['matrix'],point) for point in quad] for path in paths for quad in ribbon(path,wide_width,wide_width)]}
                line_paths=[]
            patterned=True
        segmented=patterned or (entity.get('geometry') or {}).get('kind') in ('HATCH','LINE_SEGMENTS')
        if segmented:
            pairs=[point for path in line_paths for a,b in zip(path,path[1:]) for point in (a,b)]
            line_paths=[pairs] if pairs else []
        fill_kind='Triangles' if p['fills'] else 'Fill'
        fills=[[point for polygon in p['fills'] for i in range(1,len(polygon)-1) for point in (polygon[0],polygon[i],polygon[i+1])]] if p['fills'] else []
        for kind,paths in [('LineSegments' if segmented else 'Line',line_paths),(fill_kind,fills)]:
            for index,path in enumerate(paths):
                if not path:continue
                points=[v for point in path for v in [point[k]-origin[k] for k in range(3)]]
                objects.append({'id':entity['id']+':'+kind+str(index),'entityId':entity['id'],
                    'kind':kind,'layerId':entity['layerId'],'visible':entity.get('visible',True),
                    'positions':add_buffer(points),'style':entity.get('style',{})})
        if p.get('text'):
            from .text_layout import layout,text_matrix,display_text,text_format,prepared_text_parts
            text_layout=layout(entity['geometry'],entity.get('textStyle',{}))
            text.append({'entityId':entity['id'],'layerId':entity['layerId'],'visible':entity.get('visible',True),
                         'geometry':entity['geometry'],'matrix':list(text_matrix(entity)),
                         'style':entity.get('style',{}),'textStyle':entity.get('textStyle',{}),
                         'preparedParts':prepared_text_parts(entity['geometry'],text_layout),'layout':text_layout,'displayText':display_text(text_layout),'textFormat':text_format(entity['geometry'],text_layout),'textIssues':text_layout.get('issues',[])})
        for geometry in decorations:
            from .text_layout import layout,text_matrix,display_text,text_format
            text_style={'fontName':geometry['fontName'],'widthFactor':geometry.get('widthFactor',1.)}
            text_layout=layout(geometry,text_style)
            text.append({'entityId':entity['id'],'layerId':entity['layerId'],'visible':entity.get('visible',True),
                'geometry':geometry,'matrix':list(text_matrix({**entity,'geometry':geometry})),
                'style':entity.get('style',{}),'textStyle':text_style,'layout':text_layout,'decoration':True,
                'displayText':display_text(text_layout),'textFormat':'plain' if geometry.get('kind')!='MTEXT' else text_format(geometry,text_layout),'textIssues':text_layout.get('issues',[])})
    from .text_vectors import compile_rows
    for item in (text if compile_text else []):
        origins={p['index']:p['origin'] for p in item.get('preparedParts',[])}
        item['vectorRows']=compile_rows(item['layout'],add_buffer,origins)
    cached=[entity for entity in scene['entities'] if entity.get('displayProvenance')=='native-cached-proxy']
    packet_entities=[]
    for entity in scene['entities']:
        analytic_kind=(entity.get('geometry') or {}).get('kind')
        keep_analytic=analytic_kind in ('LINE','CIRCLE','ARC','ELLIPSE','LWPOLYLINE','POLYLINE_2D','SPLINE')
        if (compact_display_entities and not keep_analytic) or entity.get('packetGeometry')=='display-only':
            packet_entities.append({**entity,'geometry':None,'packetGeometry':'display-only'})
        else:packet_entities.append(entity)
    packet_scene={**scene,'entities':packet_entities}
    # Ship the exact permitted font faces used for metrics. A bundled browser
    # substitute with different cap height otherwise changes wrapping/spacing.
    import base64
    from .text_layout import font
    fonts={};font_bytes=0;font_omissions={}
    for item in (text if compile_text else []):
        for line in item['layout']['lines']:
            for run in line:
                if run.get('fontHash') in fonts:continue
                face,_,_=font(run['family'],run['bold'],run['italic'])
                if not face or face.embeddingFlags&2 or font_bytes+len(face.data)>16*1024*1024:
                    font_omissions[run.get('fontHash') or run['family']]='FONT_NOT_EMBEDDED_OR_RESOURCE_LIMIT'
                    continue
                fonts[face.sha256]={'sha256':face.sha256,'family':run['family'],'bold':run['bold'],'italic':run['italic'],
                    'data':base64.b64encode(face.data).decode('ascii')}
                font_bytes+=len(face.data)
    manifest={'schemaVersion':'threejsview-v1','profile':'diagnostic-display-0.3','scene':packet_scene,
        'displayCoverage':{'cachedProxyParts':len(cached),'cachedProxyParents':len({(e.get('sourceId'),e.get('occurrenceId')) for e in cached}),
            'nativeUnsupportedTypes':metrics['unsupportedTypes'],
            'note':'Cached proxy display does not implement native MULTILEADER editing or replay.'},
        'coordinates':{'matrixStorage':'row-major','vectors':'column','worldAxes':'WCS XYZ','origin':origin,
                       'viewToWcs':list(IDENTITY),'gpuPositions':'Float32 WCS relative to origin'},
        'objects':objects,'texts':text,'fonts':list(fonts.values()),'fontResourceOmissions':font_omissions,'metrics':metrics,'snapData':snaps,
        'complete':False,'autocadComparisonVerified':False,
        'limitations':['Dynamic snap solver and native replay are not implemented.','Profile differs from native-scene-v3; use the explicit bridge.']}
    return manifest,parts


def encode_compressed(path,manifest,parts):
    import gzip
    metadata=json.dumps(packet_manifest(manifest),ensure_ascii=False,allow_nan=False,separators=(',',':')).encode('utf8')
    size=12+(len(metadata)+3)//4*4+sum(len(part) for part in parts)
    if len(metadata)>96*1024*1024 or size>512*1024*1024:raise DwgError('View expansion limit')
    with Path(path).open('wb') as target:
        target.write(b'CADVIEWZ'+struct.pack('<I',size))
        with gzip.GzipFile(fileobj=target,mode='wb',mtime=0,compresslevel=3) as stream:
            stream.write(MAGIC+struct.pack('<I',len(metadata))+metadata+bytes((-len(metadata))%4))
            for part in parts:stream.write(part)


def write_view(scene,destination,tolerance=1.,compressed=False,static_snaps=True,lettering=None,primitive_cache=None,
               fixed_origin=None,skip_metrics=False,compact_display_entities=False,analysis=None):
    manifest,parts=build_view(scene,tolerance,static_snaps=static_snaps,compile_text=lettering is None,primitive_cache=primitive_cache,
                              fixed_origin=fixed_origin,skip_metrics=skip_metrics,compact_display_entities=compact_display_entities,analysis=analysis)
    if not static_snaps:manifest['snapData']['entities']=[]
    if lettering is not None:
        lettering.add_packet(manifest)
        # Keep enough analytic data for checkpoint recovery, without shipping
        # duplicated glyph triangles, contours, font files or character layout.
        fields=('entityId','geometry','matrix','textStyle','style','layerId','visible')
        manifest={**manifest,'textSources':[{key:item[key] for key in fields if key in item} for item in manifest['texts']], 'texts':[], 'fonts':[]}
    (encode_compressed if compressed else encode)(destination,manifest,parts)
    return manifest
