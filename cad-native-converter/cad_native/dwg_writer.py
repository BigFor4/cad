"""Original AC1032 DWG serialization primitives and scene writer scaffolding.

The converter does not publish a DWG until the section container, object graph,
entity whitelist and independent CAD checks are complete.
"""
import struct
import math
from .binary import DwgError, BitWriter, crc16, encode_modular, encode_modular_short, encode_dwg_object


def encode_handle_map(records):
    """Encode the AC1021+ handle map from (handle, object-section-offset) pairs."""
    entries=list(records)
    if any(type(handle)!=int or type(offset)!=int or handle<1 or offset<0 for handle,offset in entries):
        raise DwgError('Invalid DWG handle-map record')
    if entries!=sorted(entries) or len({handle for handle,_ in entries})!=len(entries):
        raise DwgError('DWG handle-map records must be unique and increasing')
    blocks=[];body=bytearray();previous_handle=previous_offset=0
    for handle,offset in entries:
        item=encode_modular(handle-previous_handle)+encode_modular(offset-previous_offset,signed=True)
        if body and len(body)+len(item)>2030:
            blocks.append(bytes(body));body.clear()
            previous_handle=previous_offset=0
            item=encode_modular(handle)+encode_modular(offset,signed=True)
        body.extend(item);previous_handle,previous_offset=handle,offset
    if body:blocks.append(bytes(body))
    blocks.append(b'')
    result=bytearray()
    for block in blocks:
        header=struct.pack('>H',len(block)+2);data=header+block
        result.extend(data);result.extend(struct.pack('>H',crc16(data)))
    return bytes(result)


def frame_object(type_code,handle,fields,strings=None,handle_stream=None):
    """Public object framing helper for the versioned AC1032 object stream."""
    return encode_dwg_object(type_code,handle,fields,strings,handle_stream)


ENTITY_CODES={'LINE':19,'CIRCLE':18,'ARC':17,'ELLIPSE':35,'POINT':27,'TEXT':1,'MTEXT':44,'SOLID':31,'BLOCK':4,'ENDBLK':5,'LWPOLYLINE':77}
# Snapshot kinds written analytically; any other kind is written from its display primitive.
DIRECT_KINDS={'LINE','POINT','LINE_SEGMENTS','CIRCLE','ARC','ELLIPSE','TEXT','MTEXT','ATTRIB','ATTDEF'}
CONTAINER_KINDS={'INSERT','MINSERT','DIMENSION_LINEAR','DIMENSION_ALIGNED'}


def native_polyline(entity,patterns):
    """Planar polyline in its new OCS, or None when only expanded geometry is faithful."""
    from .geometry import IDENTITY,transform,normalize,cross,ocs,inverse
    g=entity['geometry'];m=entity.get('matrix',IDENTITY);vertices=g.get('vertices',[])
    style=entity.get('style',{})
    pattern=patterns.get(entity.get('sourceId','')+':'+str(style.get('resolvedLinetypeHandle')))
    if len(vertices)<2 or g.get('thickness') or (pattern and pattern.get('dashes')):return None
    x,y=transform(m,[1.,0.,0.],True),transform(m,[0.,1.,0.],True);sx,sy=math.hypot(*x),math.hypot(*y)
    if min(sx,sy)<=1e-12 or abs(sx-sy)>1e-9*max(sx,sy) or abs(sum(a*b for a,b in zip(x,y)))>1e-9*sx*sy:return None
    normal=normalize(cross(x,y));frame=inverse(ocs(normal))
    points=[transform(frame,transform(m,v)) for v in vertices];elevation=points[0][2]
    if any(abs(point[2]-elevation)>1e-6*max(1.,abs(elevation)) for point in points):return None
    widths=[[w[0]*sx,w[1]*sx] for w in g.get('widths') or []]
    return {'kind':'LWPOLYLINE','vertices':[[px,py,elevation] for px,py,_ in points],'bulges':list(g.get('bulges') or []),
            'widths':widths,'constantWidth':g.get('constantWidth',0.)*sx,'closed':bool(g.get('closed')),
            'plinegen':bool(g.get('plinegen')),'normal':[0.,0.,1.] if abs(normal[2]-1)<1e-12 else normal}


def layer_color(color):
    """The ink a ByLayer occurrence resolves to, keyed like the reader's resolvedAci/resolvedRgb."""
    if not isinstance(color,dict):return ('rgb',color) if isinstance(color,int) else None
    method=color.get('colorMethod',194 if 'rgb' in color else 195)
    return ('rgb',color.get('rgb')) if method==194 else ('aci',color.get('rgb',color.get('aci',7))) if method==195 else None


def encode_entity_record(geometry,handle,owner_handle,layer_handle,style=None,style_handle=None,visible=True):
    """Serialize an AC1032 entity record, not a standalone DWG file.

    Geometry must already be in the native coordinate system (WCS for LINE,
    ELLIPSE and POINT; OCS for CIRCLE, ARC and TEXT). The scene adapter must
    apply the snapshot's matrix before calling this function. Unsupported
    geometry is rejected; it is never replaced with source drawing bytes.
    """
    kind=geometry.get('kind')
    if kind not in ENTITY_CODES:raise DwgError('DWG_ENTITY_WRITER_UNAVAILABLE: '+str(kind))
    for value in (handle,owner_handle,layer_handle):
        if type(value)!=int or not 0<value<2**64:raise DwgError('DWG entity requires allocated handles')
    style=style or {};r=BitWriter();strings=BitWriter();refs=BitWriter()
    # Common entity fields: no EED, cached proxy, reactors or extension data.
    r.bs(0);r.write(0,1);r.write(0,2);r.bl(0);r.write(1,1);r.write(0,1)
    # Flattened block occurrences must use the effective color. ByBlock and
    # ByLayer refer to a different owner after export, so the raw ACI is wrong.
    rgb=style.get('resolvedRgb',style.get('rgb'))
    aci=style.get('resolvedAci',style.get('aci',256))
    if type(aci)!=int or not 0<=aci<=256:raise DwgError('Invalid DWG ACI')
    alpha=style.get('transparency')
    color=aci|(0x8000 if rgb is not None else 0)|(0x2000 if alpha is not None else 0)
    r.bs(color if color<32768 else color-65536)
    def unsigned_long(value):
        if type(value)!=int or not 0<=value<=0xFFFFFFFF:raise DwgError('Invalid DWG unsigned long')
        r.bl(value if value<0x80000000 else value-0x100000000)
    if rgb is not None:
        if type(rgb)!=int or not 0<=rgb<=0xFFFFFF:raise DwgError('Invalid DWG RGB')
        unsigned_long(0xC2000000|rgb)
    if alpha is not None:unsigned_long(alpha)
    r.bd(style.get('linetypeScale',1.))
    # Explicit CONTINUOUS mode; plot/material inherit from layer.
    r.write(2,2);r.write(0,2);r.write(0,2);r.u8(0)
    for _ in range(3):r.write(0,1)
    r.bs(0 if visible else 1);r.u8(style.get('lineweightCode',29))
    refs.handle(owner_handle,code=4);refs.handle(layer_handle,code=5)
    def raw_double(value):
        if type(value) not in (int,float) or not math.isfinite(value):raise DwgError('Invalid DWG coordinate')
        r.raw(struct.pack('<d',value))
    def extrusion():
        normal=geometry.get('normal',[0.,0.,1.])
        default=list(normal)==[0.,0.,1.];r.write(int(default),1)
        if not default:r.point(normal)
    def thickness():
        value=geometry.get('thickness',0.);r.write(int(value==0),1)
        if value:r.bd(value)
    if kind in ('BLOCK','ENDBLK'):
        if kind=='BLOCK':strings.tu(geometry.get('name',''))
    elif kind=='SOLID':
        thickness();vertices=geometry['vertices'];r.bd(vertices[0][2])
        for point in vertices:raw_double(point[0]);raw_double(point[1])
        extrusion()
    elif kind=='LINE':
        a,b=geometry['start'],geometry['end']
        if len(a)!=3 or len(b)!=3:raise DwgError('Invalid LINE endpoints')
        flat=a[2]==b[2]==0;r.write(int(flat),1)
        raw_double(a[0]);r.dd(b[0],a[0]);raw_double(a[1]);r.dd(b[1],a[1])
        if not flat:raw_double(a[2]);r.dd(b[2],a[2])
        thickness();extrusion()
    elif kind in ('CIRCLE','ARC'):
        if geometry['radius']<=0:raise DwgError('Invalid DWG radius')
        r.point(geometry['center']);r.bd(geometry['radius']);thickness();extrusion()
        if kind=='ARC':r.bd(geometry['startAngle']);r.bd(geometry['endAngle'])
    elif kind=='ELLIPSE':
        if not 0<geometry['ratio']<=1:raise DwgError('Invalid ellipse ratio')
        r.point(geometry['center']);r.point(geometry['majorAxis']);r.point(geometry['normal'])
        r.bd(geometry['ratio']);r.bd(geometry['startParameter']);r.bd(geometry['endParameter'])
    elif kind=='POINT':
        r.point(geometry['point']);thickness();extrusion();r.bd(geometry.get('xAxisAngle',0.))
    elif kind=='LWPOLYLINE':
        vertices=geometry['vertices'];bulges=geometry.get('bulges',[]);widths=geometry.get('widths',[])
        normal=geometry.get('normal',[0.,0.,1.]);constant=geometry.get('constantWidth',0.);elevation=vertices[0][2] if vertices else 0.
        if len(vertices)<2:raise DwgError('LWPOLYLINE requires two vertices')
        bulges=bulges if any(bulges) else [];widths=widths if any(any(w) for w in widths) else []
        flags=(int(list(normal)!=[0.,0.,1.]))|4*bool(constant)|8*bool(elevation)|16*bool(bulges)|32*bool(widths)|512*bool(geometry.get('closed'))|256*bool(geometry.get('plinegen'))
        r.bs(flags)
        if constant:r.bd(constant)
        if elevation:r.bd(elevation)
        if flags&1:r.point(normal)
        r.bl(len(vertices))
        if bulges:r.bl(len(bulges))
        if widths:r.bl(len(widths))
        raw_double(vertices[0][0]);raw_double(vertices[0][1])
        for previous,point in zip(vertices,vertices[1:]):r.dd(point[0],previous[0]);r.dd(point[1],previous[1])
        for bulge in bulges:r.bd(bulge)
        for start,end in widths:r.bd(start);r.bd(end)
    elif kind=='TEXT':
        if type(style_handle)!=int or not 0<style_handle<2**64:raise DwgError('TEXT requires a style handle')
        if geometry['height']<=0:raise DwgError('Invalid TEXT height')
        insertion=geometry['insertion'];alignment=geometry.get('alignmentPoint',insertion)
        # Zero data flags: every optional value is explicitly present.
        r.u8(0);raw_double(insertion[2]);raw_double(insertion[0]);raw_double(insertion[1])
        r.dd(alignment[0],insertion[0]);r.dd(alignment[1],insertion[1]);extrusion();thickness()
        raw_double(geometry.get('oblique',0.));raw_double(geometry.get('rotation',0.))
        raw_double(geometry['height']);raw_double(geometry.get('widthFactor',1.));strings.tu(geometry['text'])
        r.bs(geometry.get('generationFlags',0));r.bs(geometry.get('horizontalAlign',0));r.bs(geometry.get('verticalAlign',0))
        refs.handle(style_handle,code=5)
    elif kind=='MTEXT':
        if type(style_handle)!=int or not 0<style_handle<2**64:raise DwgError('MTEXT requires a style handle')
        if geometry['height']<=0:raise DwgError('Invalid MTEXT height')
        r.point(geometry['insertion']);r.point(geometry.get('normal',[0.,0.,1.]))
        r.point(geometry.get('xAxis',[1.,0.,0.]))
        for key in ('rectangleWidth','rectangleHeight','height'):r.bd(geometry.get(key,0.))
        r.bs(geometry.get('attachment',1));r.bs(geometry.get('drawingDirection',1))
        r.bd(geometry.get('extentsHeight',0.));r.bd(geometry.get('extentsWidth',0.))
        strings.tu(geometry['text']);refs.handle(style_handle,code=5)
        r.bs(geometry.get('lineSpacingStyle',1));r.bd(geometry.get('lineSpacingFactor',1.));r.write(0,1)
        background=geometry.get('backgroundFlags',0);r.bl(background)
        if background & 17:
            r.bd(geometry.get('backgroundScale',1.5))
            color=geometry.get('backgroundColor',{})
            r.bs(color.get('aci',7));unsigned_long(color.get('encodedRgb',0xC2000000|color.get('rgb',0)))
            r.u8(0);unsigned_long(geometry.get('backgroundTransparency',0))
        columns=geometry.get('columnType',0)
        r.write(int(bool(columns)),1)
        if columns:
            r.bs(4);r.write(1,1);refs.handle(0,code=5);r.bl(geometry.get('attachment',1))
            r.point(geometry.get('xAxis',[1.,0.,0.]));r.point(geometry['insertion'])
            for key in ('rectangleWidth','rectangleHeight','extentsWidth','extentsHeight'):r.bd(geometry.get(key,0.))
            r.bs(columns)
            heights=geometry.get('columnHeights',[])
            count=geometry.get('columnCount',len(heights) or 1)
            r.bl(count);r.bd(geometry.get('columnWidth',geometry.get('rectangleWidth',0.)))
            r.bd(geometry.get('columnGutter',0.));r.write(int(bool(geometry.get('columnAutoHeight'))),1)
            r.write(int(bool(geometry.get('columnFlowReversed'))),1)
            if not geometry.get('columnAutoHeight') and columns==2:
                if len(heights)!=count:raise DwgError('MTEXT column height count mismatch')
                for height in heights:r.bd(height)
    return frame_object(ENTITY_CODES[kind],handle,r,strings,refs)


def prepare_scene_records(scene,owner_handle,layer_handles,text_style_handles,first_handle=0x100,tolerance=1.):
    """Compile edited snapshot coordinates to native entity record bytes.

    This is an internal writer stage, not a publishable DWG. Allocated database
    owner/layer/font handles are provided by the database builder. Unsupported
    content fails the entire stage so an apparently successful export cannot
    silently omit text, fills or custom objects.
    """
    from .geometry import IDENTITY,transform,normalize,cross,ocs,inverse
    from .scene import circular_frame,dot,add,scale
    from collections import Counter
    from .stroke import WEIGHTS
    records=[];mapping=[];types=Counter();issues=[];containers=Counter();omitted=Counter()
    patterns={item['id']:item for item in scene.get('linetypes',[])}
    layer_colors={layer['id']:layer_color(layer.get('color')) for layer in scene.get('layers',[])}
    occupied={owner_handle,*layer_handles.values(),*text_style_handles.values()}
    next_handle=first_handle
    for entity in scene['entities']:
        identity=entity['id'];g=entity.get('geometry') or {};kind=g.get('kind')
        if entity['layerId'] not in layer_handles:raise DwgError('DWG_LAYER_HANDLE_MISSING: '+identity)
        m=entity.get('matrix',IDENTITY);out=[]
        if any(not math.isfinite(v) for v in m) or len(m)!=16 or list(m[12:])!=[0,0,0,1]:
            raise DwgError('Invalid snapshot affine matrix: '+identity)
        partial=entity.get('decodeStatus','decoded')!='decoded'
        if partial or kind not in DIRECT_KINDS:
            # Write what the viewer displays. INSERT/DIMENSION/TABLE containers
            # have their expanded members as separate occurrences; partial or
            # unsupported records have no display either, so one cannot fail
            # the whole export. Both are counted in the fidelity report.
            from .scene import primitive
            p=primitive(entity,tolerance,static_snaps=False)
            if p['status']=='unsupported' or not (p['paths'] or p['fills'] or p.get('text') or p.get('displayMesh')):
                (containers if kind in CONTAINER_KINDS and not partial else omitted)[entity.get('nativeType') or str(kind)]+=1
                continue
        if kind=='LINE':out=[{'kind':'LINE','start':transform(m,g['start']),'end':transform(m,g['end'])}]
        elif kind=='POINT':out=[{'kind':'POINT','point':transform(m,g['point'])}]
        elif kind=='LINE_SEGMENTS':
            vertices=g['vertices']
            if len(vertices)%2:raise DwgError('Odd snapshot segment count')
            out=[{'kind':'LINE','start':transform(m,a),'end':transform(m,b)} for a,b in zip(vertices[::2],vertices[1::2])]
        elif kind in ('CIRCLE','ARC','ELLIPSE'):
            frame=circular_frame(g,m);x,y=frame['axisX'],frame['axisY']
            theta=.5*math.atan2(2*dot(x,y),dot(x,x)-dot(y,y))
            major=add(scale(x,math.cos(theta)),scale(y,math.sin(theta)))
            minor=add(scale(x,-math.sin(theta)),scale(y,math.cos(theta)))
            a,b=math.hypot(*major),math.hypot(*minor)
            if min(a,b)<=1e-12:raise DwgError('DWG_DEGENERATE_CURVE: '+identity)
            start=frame['start']-theta;sweep=frame['sweep']
            if sweep<0:raise DwgError('DWG_REVERSED_CURVE_NOT_IMPLEMENTED: '+identity)
            full=math.isclose(sweep,2*math.pi,rel_tol=0.,abs_tol=1e-12)
            out=[{'kind':'ELLIPSE','center':frame['center'],'majorAxis':major,
                  'normal':normalize(cross(major,minor)),'ratio':b/a,
                  'startParameter':0. if full else start%(2*math.pi),
                  'endParameter':2*math.pi if full else (start+sweep)%(2*math.pi)}]
        elif kind in ('TEXT','MTEXT','ATTRIB','ATTDEF'):
            angle=g.get('rotation',0.)
            baseline=g.get('xAxis',[math.cos(angle),math.sin(angle),0.]) if kind=='MTEXT' else [math.cos(angle),math.sin(angle),0.]
            normal=g.get('normal',[0.,0.,1.]) if kind=='MTEXT' else [0.,0.,1.]
            local_y=cross(normalize(normal),normalize(baseline))
            x,y=transform(m,normalize(baseline),True),transform(m,local_y,True)
            sx,sy=math.hypot(*x),math.hypot(*y)
            if min(sx,sy)<=1e-12 or abs(dot(x,y))>sx*sy*1e-9:raise DwgError('DWG_TEXT_SHEAR_NOT_IMPLEMENTED: '+identity)
            normal=normalize(cross(x,y));point=transform(m,g['insertion'])
            result={**g,'kind':'MTEXT' if kind=='MTEXT' else 'TEXT','normal':normal,'height':g['height']*sy}
            if kind=='MTEXT':
                if not math.isclose(sx,sy,rel_tol=1e-9):raise DwgError('DWG_MTEXT_NONUNIFORM_SCALE_NOT_IMPLEMENTED: '+identity)
                result.update(insertion=point,xAxis=normalize(x))
                for key in ('rectangleWidth','rectangleHeight','extentsWidth','extentsHeight'):
                    if key in g:result[key]=g[key]*(sx if 'Width' in key else sy)
                for key in ('columnWidth','columnGutter'):
                    if key in g:result[key]=g[key]*sx
                if 'columnHeights' in g:result['columnHeights']=[v*sy for v in g['columnHeights']]
            else:
                world_to_ocs=inverse(ocs(normal));direction=transform(world_to_ocs,x,True)
                result.update(insertion=transform(world_to_ocs,point),rotation=math.atan2(direction[1],direction[0]),
                              widthFactor=g.get('widthFactor',1.)*sx/sy,
                              alignmentPoint=transform(world_to_ocs,transform(m,g.get('alignmentPoint',g['insertion']))))
            out=[result]
        elif kind in ('LWPOLYLINE','POLYLINE_2D') and native_polyline(entity,patterns) is not None:
            # Similarity transforms keep arcs as arcs: write one native polyline
            # (vertices, bulges, widths) instead of thousands of LINE pieces.
            out=[native_polyline(entity,patterns)]
        else:
            for path in p['paths']:
                out.extend({'kind':'LINE','start':a,'end':b} for a,b in zip(path,path[1:]))
            fills=list(p['fills'])
            if p.get('displayMesh'):
                mesh=p['displayMesh'];vertices=mesh['vertices'];indices=mesh['indices']
                fills.extend([vertices[indices[i+k]] for k in range(3)] for i in range(0,len(indices),3))
            for polygon in fills:
                for i in range(1,len(polygon)-1):
                    triangle=[polygon[0],polygon[i],polygon[i+1]]
                    a,b,c=triangle;u=[b[k]-a[k] for k in range(3)];v=[c[k]-a[k] for k in range(3)]
                    if math.hypot(*cross(u,v))<=1e-15:continue
                    normal=normalize(cross(u,v));frame=inverse(ocs(normal));points=[transform(frame,point) for point in triangle]
                    out.append({'kind':'SOLID','vertices':[points[0],points[1],points[2],points[2]],'normal':normal})
            issues.append({'code':'DWG_EXPANDED_DISPLAY_GEOMETRY','entityId':identity,'sourceType':kind,'curveTolerance':tolerance})
        style=entity.get('style',{})
        written=dict(style)
        # Keep ByLayer when the resolved ink is the (effective) layer's ink, so
        # AutoCAD Properties and later layer colour changes behave like the source.
        if style.get('aci')==256 and 'rgb' not in style:
            resolved=('rgb',style['resolvedRgb']) if 'resolvedRgb' in style else ('aci',style.get('resolvedAci'))
            if resolved==layer_colors.get(entity['layerId']):
                written.pop('resolvedRgb',None);written['resolvedAci']=256
        # ByBlock has no owner after blocks are expanded: write the inherited weight.
        if style.get('lineweightCode')==30:
            hundredths=round(style.get('resolvedLineweightMm',-1)*100)
            written['lineweightCode']=WEIGHTS.index(hundredths) if hundredths in WEIGHTS else 31
        pattern=patterns.get(entity.get('sourceId','')+':'+str(style.get('resolvedLinetypeHandle')))
        if pattern and pattern.get('dashes') and kind not in ('TEXT','MTEXT','ATTRIB','ATTDEF','HATCH'):
            from .scene import primitive
            from .linetype import stroke
            local=primitive({**entity,'matrix':list(IDENTITY)},tolerance,static_snaps=False)
            paths,labels=stroke(local['paths'],pattern,scene.get('display',{}).get('linetypeScale',1.)*style.get('linetypeScale',1.))
            # Keep fills, replace continuous outlines with actual dash spans.
            out=[item for item in out if item['kind']=='SOLID']
            out.extend({'kind':'LINE','start':transform(m,a),'end':transform(m,b)} for path in paths for a,b in zip(path,path[1:]))
            for label in labels:
                point=transform(m,label['insertion']);angle=label.get('rotation',0.)
                x=transform(m,[math.cos(angle),math.sin(angle),0.],True)
                y=transform(m,[-math.sin(angle),math.cos(angle),0.],True)
                normal=normalize(cross(x,y));world_to_ocs=inverse(ocs(normal));direction=transform(world_to_ocs,x,True)
                out.append({**label,'insertion':transform(world_to_ocs,point),'height':label['height']*math.hypot(*y),
                            'normal':normal,'rotation':math.atan2(direction[1],direction[0]),'widthFactor':label.get('widthFactor',1.)*math.hypot(*x)/math.hypot(*y)})
            issues.append({'code':'DWG_LINETYPE_EXPANDED_GEOMETRY','entityId':identity,'pattern':pattern.get('name')})
        elif style.get('resolvedLinetypeHandle') and not pattern:
            issues.append({'code':'DWG_LINETYPE_RESOURCE_MISSING','entityId':identity})
        for geometry in out:
            if g.get('thickness',0):
                if geometry['kind'] in ('LINE','POINT','TEXT'):
                    direction=transform(m,g.get('normal',[0.,0.,1.]),True)
                    geometry.update(thickness=g['thickness']*math.hypot(*direction),normal=normalize(direction))
                else:issues.append({'code':'DWG_THICKNESS_2D_PROJECTION','entityId':identity})
            while next_handle in occupied:next_handle+=1
            if next_handle>=2**64:raise DwgError('DWG handle allocation overflow')
            style_handle=text_style_handles.get(identity)
            record=encode_entity_record(geometry,next_handle,owner_handle,layer_handles[entity['layerId']],written,style_handle,entity.get('visible',True))
            records.append((next_handle,record));mapping.append({'entityId':identity,'handle':format(next_handle,'X'),'type':geometry['kind']})
            types[geometry['kind']]+=1;next_handle+=1
    if containers:issues.append({'code':'DWG_CONTAINER_EXPANDED','counts':dict(containers),
        'message':'Block, dimension and table references are written as their expanded member geometry.'})
    if omitted:issues.append({'code':'DWG_ENTITY_OMITTED_NO_DISPLAY','counts':dict(omitted),
        'message':'Partially decoded or unsupported records have no display geometry and are not written.'})
    return {'records':records,'entityMap':mapping,'report':{'version':'AC1032','writerBuild':'original-record-writer-0.1',
        'sourceEntities':len(scene['entities']),'recordCount':len(records),'entityCoverage':dict(types),'issues':issues,
        'viewportEditsIncluded':True,'complete':False,'independentCadVerified':False,'standaloneDwg':False}}


def prepare_snapshot_records(path,owner_handle,layer_handles,text_style_handles,first_handle=0x100):
    """Read a THREEJSVIEW snapshot and compile its current, edited scene."""
    from .view import read_snapshot
    return prepare_scene_records(read_snapshot(path),owner_handle,layer_handles,text_style_handles,first_handle)


def build_object_sections(records):
    """Build Objects/Handles sections from newly encoded, allocated records.

    This produces logical sections only. A database header, tables, layouts,
    dictionaries and physical page container are required before publication.
    """
    payload=bytearray(struct.pack('<I',0x0DCA));locations=[];previous=0
    for handle,record in records:
        if type(handle)!=int or not previous<handle<2**64 or not isinstance(record,bytes) or not record:
            raise DwgError('Invalid or unordered DWG object record')
        locations.append((handle,len(payload)));payload.extend(record);previous=handle
    return {'AcDb:AcDbObjects':bytes(payload),'AcDb:Handles':encode_handle_map(locations)}


def write(scene,path,tolerance=1.,metrics=None):
    """Create a new AC1032 DWG from the edited scene, with a fidelity report.

    This geometry profile rebuilds model space. It does not round-trip custom
    database objects, XREF links, original block definitions or paper layouts.
    Independent CAD verification is reported separately from binary checks.
    """
    from pathlib import Path
    from .dwg_database import Database,header_section,classes_section,encode_container,auxiliary_header,app_info
    from .scene import analyze
    from .container import Container
    from .objects import classes,handle_map,ObjectFrame
    from .dxf import UNITS
    from .decode import decode
    db=Database()
    for name in ('blocks','layers','styles','linetypes','views','ucs','vports','appids','dimstyles',
                 'root','groups','mlines','layouts','plotsettings','plotstyles','materials','colors','visualstyles',
                 'modelspace','paperspace','modelbegin','modelend','paperbegin','paperend','modellayout','paperlayout',
                 'bylayer','byblock','continuous','standard','layer0','normalplotstyle','acadappid','dimstyle','activeviewport'):
        db.allocate(name)
    n=db.names;layer_handles={};layer_names={};used={'0'}
    for layer in scene['layers']:
        name=layer.get('name',layer['id']) or 'Layer'
        if name=='0':handle=n['layer0']
        else:
            import re
            name=re.sub(r'[<>/\\":;?*=|,\x00-\x1f]','_',name)[:200] or 'Layer'
            base=name;index=1
            while name.casefold() in {v.casefold() for v in used}:index+=1;name=base+'_'+str(index)
            used.add(name);handle=db.allocate('layer:'+layer['id'])
        layer_handles[layer['id']]=handle;layer_names[layer['id']]=name
    # ACI 7 follows the background (white/black); true-color white would vanish on paper.
    db.layer(n['layer0'],n['layers'],'0',{'aci':7},n['continuous'])
    for layer in scene['layers']:
        handle=layer_handles[layer['id']]
        source_flags=layer.get('flags',{});source_flags=source_flags if isinstance(source_flags,dict) else {}
        flags=int(bool(source_flags.get('frozen')))|2*int(bool(source_flags.get('off')))|8*int(bool(source_flags.get('locked')))
        db.layer(handle,n['layers'],layer_names[layer['id']],layer.get('color',{'aci':7}),n['continuous'],flags,
                 source_flags.get('lineweightCode',31),source_flags.get('plot',True))
    style_handles={};font_handles={'Arial':n['standard']}
    patterns={item['id']:item for item in scene.get('linetypes',[])}
    for entity in scene['entities']:
        pattern=patterns.get(entity.get('sourceId','')+':'+str(entity.get('style',{}).get('resolvedLinetypeHandle')))
        labels=[d for d in (pattern or {}).get('dashes',[]) if d.get('text')]
        if (entity.get('geometry') or {}).get('kind') not in ('TEXT','MTEXT','ATTRIB','ATTDEF') and not labels:continue
        font=entity.get('textStyle',{}).get('fontName') or (labels[0].get('fontName') if labels else None) or 'Arial'
        if font not in font_handles:font_handles[font]=db.allocate('font:'+font)
        style_handles[entity['id']]=font_handles[font]
    for index,(font,handle) in enumerate(font_handles.items()):
        db.style(handle,n['styles'],'STANDARD' if handle==n['standard'] else 'FONT_'+str(index),font)
    for name in ('bylayer','byblock','continuous'):db.linetype(n[name],n['linetypes'],{'bylayer':'ByLayer','byblock':'ByBlock','continuous':'Continuous'}[name])
    db.control(48,n['blocks'],extra=[n['modelspace'],n['paperspace']])
    db.control(50,n['layers'],sorted(set([n['layer0'],*layer_handles.values()])))
    db.control(52,n['styles'],font_handles.values())
    db.control(56,n['linetypes'],[n['continuous']],extra=[n['bylayer'],n['byblock']])
    for name,code in (('views',60),('ucs',62)):db.control(code,n[name])
    db.control(64,n['vports'],[n['activeviewport']])
    db.control(68,n['dimstyles'],[n['dimstyle']]);db.dimstyle(n['dimstyle'],n['dimstyles'],n['standard'])
    db.control(66,n['appids'],[n['acadappid']])
    r,s,h=db.object(67,n['acadappid'],n['appids']);s.tu('ACAD');r.bs(0);r.u8(0);h.handle(0,code=5)
    db.store(67,n['acadappid'],(r,s,h))
    db.dictionary(n['root'],[('ACAD_GROUP',n['groups']),('ACAD_MLINESTYLE',n['mlines']),('ACAD_LAYOUT',n['layouts']),
        ('ACAD_PLOTSETTINGS',n['plotsettings']),('ACAD_PLOTSTYLENAME',n['plotstyles']),('ACAD_MATERIAL',n['materials']),
        ('ACAD_COLOR',n['colors']),('ACAD_VISUALSTYLE',n['visualstyles'])])
    for name in ('groups','mlines','plotsettings','materials','colors','visualstyles'):db.dictionary(n[name],[],n['root'])
    db.dictionary(n['plotstyles'],[('Normal',n['normalplotstyle'])],n['root'],default=n['normalplotstyle'])
    db.store(80,n['normalplotstyle'],db.object(80,n['normalplotstyle'],n['plotstyles']))
    db.dictionary(n['layouts'],[('Model',n['modellayout']),('Layout1',n['paperlayout'])],n['root'])
    # A record whose layer reference did not resolve in the source still displays
    # (the viewer draws it); AutoCAD places such orphans on layer 0.
    orphans={e['layerId'] for e in scene['entities'] if e['layerId'] not in layer_handles}
    plan=prepare_scene_records(scene,n['modelspace'],{**layer_handles,**{key:n['layer0'] for key in orphans}},style_handles,db.next_handle,tolerance)
    if orphans:plan['report']['issues'].append({'code':'DWG_LAYER_UNRESOLVED_WRITTEN_TO_0','layerIds':sorted(orphans)[:100]})
    db.records.update(plan['records']);handseed=max(db.records)+1
    for name,begin,end,layout,entities in (
        ('modelspace','modelbegin','modelend','modellayout',[handle for handle,_ in plan['records']]),
        ('paperspace','paperbegin','paperend','paperlayout',[])):
        block_name='*Model_Space' if name=='modelspace' else '*Paper_Space'
        db.block(n[name],n['blocks'],block_name,n[begin],n[end],entities,n[layout])
        db.records[n[begin]]=encode_entity_record({'kind':'BLOCK','name':block_name},n[begin],n[name],n['layer0'])
        db.records[n[end]]=encode_entity_record({'kind':'ENDBLK'},n[end],n[name],n['layer0'])
    if metrics is None:_,metrics,_=analyze(scene,tolerance,static_snaps=False,retain_compiled=False)
    boxes=[layer['bounds'] for layer in metrics['layers'] if layer['bounds']]
    bounds=[[min(b[0][k] for b in boxes) for k in range(3)],[max(b[1][k] for b in boxes) for k in range(3)]] if boxes else [[0.,0.,0.],[1.,1.,0.]]
    db.layout(n['modellayout'],n['layouts'],'Model',n['modelspace'],bounds)
    db.layout(n['paperlayout'],n['layouts'],'Layout1',n['paperspace'],bounds)
    db.viewport(n['activeviewport'],n['vports'],bounds)
    sections=build_object_sections(sorted(db.records.items()))
    sections['AcDb:ObjFreeSpace']=struct.pack('<QQIIB8Q',0,len(db.records),2461344,0,4,50,0,100,0,512,0,0xffffffff,0)
    sections['AcDb:Template']=struct.pack('<HH',0,1)
    sections['AcDb:Classes']=classes_section()
    sections['AcDb:AuxHeader']=auxiliary_header(handseed)
    sections['AcDb:Header']=header_section(n,handseed,bounds,UNITS.get(scene['units'].get('unit'),0))
    sections={'AcDb:AppInfo':app_info(),'AcDb:RevHistory':struct.pack('<4I',0,0,1,0),**sections}
    data=encode_container(sections)
    # Internal integrity gate: all physical checksums, map offsets and each
    # generated entity record must decode. This does not assert interoperability.
    check=Container(data,max_section=256*1024*1024,max_total=512*1024*1024)
    for name in sections:
        if check.read(name)!=sections[name]:raise DwgError('DWG_SECTION_VERIFY_FAILED: '+name)
    catalogue=classes(check);mapped=handle_map(check);payload=check.read('AcDb:AcDbObjects')
    for handle,_ in plan['records']:
        result=decode(ObjectFrame(payload,mapped[handle],handle,catalogue))
        if result['decodeStatus']!='decoded' or result['remainingDataBits'] or result['remainingStringBits']:
            raise DwgError('DWG_ENTITY_VERIFY_FAILED: '+format(handle,'X'))
    target=Path(path);temporary=target.with_suffix(target.suffix+'.tmp')
    try:temporary.write_bytes(data);temporary.replace(target)
    finally:temporary.unlink(missing_ok=True)
    return {**plan['report'],'profile':'ac1032-edited-scene-geometry-v1','standaloneDwg':True,
        'layerNameMap':layer_names,'entityMap':plan['entityMap'],'bounds':bounds,'outputBytes':len(data),
        'internalChecksumsVerified':len(check.integrity),'autocadComparisonVerified':False,
        'issues':[*plan['report']['issues'],{'code':'DWG_INDEPENDENT_CAD_UNVERIFIED',
            'message':'New model-space geometry database. Independent AutoCAD OPEN/AUDIT verification has not been performed.'},
            {'code':'DWG_NATIVE_GRAPH_REBUILT','message':'Blocks are expanded; original XREFs, dictionaries, paper layouts and custom object data are not retained.'}]}
