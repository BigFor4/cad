"""Original analytic scene, occurrence metrics and snap generation shared by exporters."""
import math
import re
from collections import OrderedDict
from .binary import DwgError
from .geometry import IDENTITY, transform, cross, normalize


def add(a,b): return [a[i]+b[i] for i in range(3)]
def scale(a,k): return [v*k for v in a]
def dot(a,b): return sum(x*y for x,y in zip(a,b))


def extend_bounds(box, points):
    if not points:return box
    if box is None:
        low_x,low_y,low_z=high_x,high_y,high_z=points[0]
    else:
        low_x,low_y,low_z=box[0];high_x,high_y,high_z=box[1]
    for x,y,z in points:
        if x<low_x:low_x=x
        if y<low_y:low_y=y
        if z<low_z:low_z=z
        if x>high_x:high_x=x
        if y>high_y:high_y=y
        if z>high_z:high_z=z
    return [[low_x,low_y,low_z],[high_x,high_y,high_z]]


def linetype_resources(maps):
    linetypes=[]
    for source,database in maps.items():
        for handle,record in database.items():
            if record['nativeType']=='LTYPE' and record.get('decodeStatus')=='decoded':
                dashes=[]
                for dash in record.get('dashes',[]):
                    face=database.get(dash.get('styleHandle'),{})
                    dashes.append({**dash,'fontName':face.get('fontName','Arial'),'widthFactor':face.get('widthFactor',1.)})
                linetypes.append({'id':source+':'+handle,'name':record['name'],'patternLength':record['patternLength'],'dashes':dashes})
    return linetypes


def occurrence_geometry(record, occurrence):
    geometry=record.get('geometry')
    if geometry and 'attributeDefinitionTag' in occurrence:
        return {**geometry,'text':occurrence['attributeDefinitionTag'],
                'defaultText':geometry.get('text',''),'attributeDefinitionDisplay':'tag'}
    return geometry


def representation_source(definition,database):
    """Block an anonymous *B/*U representation was generated from (AcDbBlockRepBTag), or None."""
    for item in definition.get('extendedData',[]):
        if database.get(item.get('appHandle'),{}).get('name')!='AcDbBlockRepBTag':continue
        try:payload=bytes.fromhex(item.get('rawHex',''))
        except ValueError:return None
        # Code 70 (version, int16) then code 5: an 8-byte big-endian handle.
        at=payload.find(b'\x05',3)
        if at>=0 and len(payload)>=at+9:
            target=database.get(format(int.from_bytes(payload[at+1:at+9],'big'),'X'),{})
            if target.get('nativeType')=='BLOCK_HEADER' and target is not definition:return target
    return None


def dynamic_block_name(definition,database,depth=0):
    """Name of the dynamic block an anonymous representation was generated from."""
    if not str(definition.get('name','')).startswith('*'):return None
    for item in definition.get('extendedData',[]):
        if database.get(item.get('appHandle'),{}).get('name')!='AcDbDynamicBlockTrueName':continue
        try:payload=bytes.fromhex(item.get('rawHex',''))
        except ValueError:return None
        # Xdata string (code 0): R2007+ RS character count, then UTF-16LE.
        if len(payload)>=3 and payload[0]==0:
            count=int.from_bytes(payload[1:3],'little')
            if len(payload)>=3+2*count:return payload[3:3+2*count].decode('utf-16-le',errors='replace') or None
    source=representation_source(definition,database) if depth<4 else None
    if source is None:return None
    return dynamic_block_name(source,database,depth+1) or (None if str(source.get('name','')).startswith('*') else source.get('name'))


def block_insert_units(definition,database):
    """Insertion units of a block; a representation without its own uses its source block's."""
    for _ in range(4):
        if definition.get('insertUnits') or not str(definition.get('name','')).startswith('*'):break
        source=representation_source(definition,database)
        if source is None:break
        definition=source
    return definition.get('insertUnits',0)


def from_drawing(report):
    documents=[report,*report.get('xrefDrawings',[])]
    maps={d['source']['sha256']:{o['handle']:o for o in d['objects']} for d in documents}
    layers=[{**v,'id':d['source']['sha256']+':'+v['handle']} for d in documents for v in d['layers']]
    entities=[]
    for occurrence in report['occurrences']:
        source=occurrence['sourceSha256'];record=maps[source][occurrence['entityHandle']]
        if record['nativeType'] in ('BLOCK','ENDBLK','SEQEND'):continue
        leader_style={}
        if (record.get('geometry') or {}).get('kind')=='LEADER':
            from .dim_overrides import read as read_overrides
            dimension_style=maps[source].get(record.get('dimensionStyleHandle'),{})
            try:
                overrides=read_overrides(record.get('extendedData',[]))
                scale=overrides.get(40,dimension_style.get('displayStyle',{}).get('scale',0.))
                size=overrides.get(41,dimension_style.get('displayStyle',{}).get('arrowSize',0.))
                block=overrides.get(341,dimension_style.get('leaderBlockHandle'))
                leader_style={'arrowSize':size*scale,'blockHandle':format(block,'X') if isinstance(block,int) and block else block}
            except DwgError:
                pass
        # Compact packet-local IDs; full source SHA + native path remain separate
        # identity fields. Do not duplicate a long SHA/path in every snap point.
        entities.append({'id':f'e{len(entities):X}','occurrenceId':occurrence['occurrenceId'],'handle':record['handle'],
            'sourceId':source,'instancePath':occurrence['instancePath'],'layerId':occurrence['effectiveLayerSource']+':'+str(occurrence['effectiveLayerHandle']),
            'visible':occurrence['visible'],'matrix':occurrence['worldMatrix'],
            'geometry':occurrence_geometry(record,occurrence),'style':occurrence['style'],
            'dimensionBlockExpanded':occurrence.get('dimensionBlockExpanded',False),'displayOnly':record.get('displayOnly',False) or occurrence.get('displayOnly',False),
            'acisDisplay':record.get('acisDisplay'),
            **({'packetGeometry':'display-only'} if record.get('displayOnly') else {}),
            'leaderStyle':leader_style,
            'leaderArrowExpanded':occurrence.get('leaderArrowExpanded',False),
            'textStyle':maps[source].get(record.get('styleHandle'),{}),
            'decodeStatus':record['decodeStatus'],'nativeType':record['nativeType'],
            'worldInsertion':occurrence.get('worldInsertion')})
        parent=entities[-1]
        # Block structure for writers that keep BLOCK/INSERT: the definition, and the
        # member's own layer when it inherits the INSERT's layer (layer 0 in a block).
        if record['nativeType'] in ('INSERT','MINSERT'):
            definition=maps[source].get(record.get('blockHandle'),{})
            if definition.get('nativeType')=='BLOCK_HEADER':
                parent.update(blockName=dynamic_block_name(definition,maps[source]) or definition.get('name',''),basePoint=definition.get('basePoint',[0.,0.,0.]),blockInsertUnits=block_insert_units(definition,maps[source]))
        native_layer=record.get('layerHandle')
        if occurrence['instancePath'] and native_layer and str(native_layer)!=str(occurrence['effectiveLayerHandle']):
            parent['nativeLayerId']=source+':'+str(native_layer)
        for index,part in enumerate(record.get('proxyDisplay',{}).get('parts',[])):
            entities.append({**parent,'id':parent['id']+f':proxy:{index}','geometry':part['geometry'],
                'style':{**parent['style'],**part['style']},'nativeType':'PROXY_GRAPHICS','decodeStatus':'decoded',
                'displayOnly':True,'displayProvenance':'native-cached-proxy','proxyOf':record['handle']})
    linetypes=linetype_resources(maps)
    groups=native_groups(report,entities)
    display_issues=[{'code':'ACIS_EDGE_DISPLAY_ONLY','entities':sum(bool(e.get('acisDisplay')) for e in entities),
                     'message':'Native edges and analytic isocurves only; BRep surfaces and solid editing are not implemented.'}] if any(e.get('acisDisplay') for e in entities) else []
    return {'schemaVersion':'cad-scene-0.2','idScope':report['source']['sha256'],'source':report['source'],'units':report['units'],'linetypes':linetypes,
        'layers':layers,'entities':entities,'issues':[*report['graphIssues'],*display_issues],'display':report.get('display',{}),
            **({'groups':groups} if groups else {}),'nativeCoverage':report['summary'],'complete':False,'autocadComparisonVerified':False}


def native_groups(report,entities):
    """Native GROUP objects of the main drawing as scene groups; members get groupIds.

    A GROUP lists top-level entity/INSERT handles; every occurrence under a member INSERT is
    in the group too. Groups whose member sets nest are ordered outermost (largest) first.
    """
    source=report['source']['sha256'];objects={o['handle']:o for o in report['objects']}
    found=[o for o in report['objects'] if o.get('nativeType')=='GROUP' and o.get('decodeStatus')=='decoded']
    if not found:return []
    result=[];membership={}
    for group in found:
        owner=objects.get(group.get('ownerHandle'),{})
        name=next((entry['name'] for entry in owner.get('entries',[]) if entry.get('handle')==group['handle']),None)
        identity='group:'+source[:16]+':'+group['handle']
        members={str(h).upper() for h in group.get('memberHandles',[]) if h}
        description=str(group.get('description') or '')
        if name and description and re.sub(r'\s+','_',description).casefold()==name.split('$')[0].casefold():name,description=description,''  # editor name kept by the writer
        result.append({'id':identity,'name':name or description or 'Group','description':description,
                       'selectable':bool(group.get('selectable',True)),'origin':'native-group','size':len(members)})
        for handle in members:membership.setdefault(handle,[]).append(result[-1])
    for entity in entities:
        if entity.get('sourceId')!=source:continue
        path=entity.get('instancePath') or []
        top=str(path[0] if path else entity.get('handle','')).upper()
        chain=membership.get(top)
        if chain:entity['groupIds']=[g['id'] for g in sorted(chain,key=lambda g:(-g['size'],g['id']))]
    for group in result:group.pop('size')
    return result


def frame_point(frame,t):
    return add(frame['center'],add(scale(frame['axisX'],math.cos(t)),scale(frame['axisY'],math.sin(t))))


def circular_frame(g,matrix):
    if g['kind']=='ELLIPSE':
        x=g['majorAxis'];y=scale(cross(normalize(g['normal']),x),g['ratio'])
        start=g['startParameter'];delta=g['endParameter']-start
        # Text DXF roundoff around a full turn must not collapse a closed ellipse.
        sweep=2*math.pi if math.isclose(abs(delta),2*math.pi,rel_tol=0,abs_tol=1e-12) else delta%(2*math.pi) or 2*math.pi
    else:
        x=[g['radius'],0,0];y=[0,g['radius'],0]
        start=g.get('startAngle',0.);sweep=(g['endAngle']-start)%(2*math.pi) if g['kind']=='ARC' else 2*math.pi
    return {'center':transform(matrix,g['center']),'axisX':transform(matrix,x,True),
            'axisY':transform(matrix,y,True),'start':start,'sweep':sweep}


def bulge_frame(a,b,bulge,matrix):
    chord=math.dist(a[:2],b[:2])
    if not chord:raise DwgError('Degenerate bulge chord')
    offset=chord*(1-bulge*bulge)/(4*bulge)
    center=[(a[0]+b[0])/2-(b[1]-a[1])/chord*offset,(a[1]+b[1])/2+(b[0]-a[0])/chord*offset,a[2]]
    radius=chord*(1+bulge*bulge)/(4*abs(bulge))
    return {'center':transform(matrix,center),'axisX':transform(matrix,[radius,0,0],True),
            'axisY':transform(matrix,[0,radius,0],True),'start':math.atan2(a[1]-center[1],a[0]-center[0]),'sweep':4*math.atan(bulge)}


def integrate(f,a,b,tolerance,depth=18):
    def visit(a,b,fa,fm,fb,whole,eps,depth):
        m=(a+b)/2;l=(a+m)/2;r=(m+b)/2;fl,fr=f(l),f(r)
        left=(m-a)/6*(fa+4*fl+fm);right=(b-m)/6*(fm+4*fr+fb)
        error=abs(left+right-whole)/15
        if error<=eps:return left+right+(left+right-whole)/15,error
        if depth<=0:raise DwgError('Curve integration did not converge')
        x,e=visit(a,m,fa,fl,fm,left,eps/2,depth-1);y,h=visit(m,b,fm,fr,fb,right,eps/2,depth-1)
        return x+y,e+h
    fa,fm,fb=f(a),f((a+b)/2),f(b)
    return visit(a,b,fa,fm,fb,(b-a)/6*(fa+4*fm+fb),tolerance,depth)


def frame_length(frame):
    x,y=frame['axisX'],frame['axisY'];rx,ry=math.hypot(*x),math.hypot(*y)
    if abs(rx-ry)<=max(rx,ry,1)*1e-12 and abs(dot(x,y))<=max(rx*ry,1)*1e-12:
        return rx*abs(frame['sweep']),'analytic',0.
    def speed(t):return math.hypot(*add(scale(x,-math.sin(t)),scale(y,math.cos(t))))
    start,end=sorted((frame['start'],frame['start']+frame['sweep']))
    length,error=integrate(speed,start,end,max(rx,ry,1)*1e-8)
    return length,'numerical',error


def frame_path(frame,tolerance=1.):
    radius=math.hypot(*frame['axisX'])+math.hypot(*frame['axisY'])
    step=2*math.acos(max(-1.,min(1.,1-tolerance/max(radius,1e-12))))
    n=max(4,int(math.ceil(abs(frame['sweep'])/min(step or .01,math.pi/128))))
    if n>16384:raise DwgError('Curve tessellation exceeds profile budget')
    # Hot path for repeated block arcs: avoid allocating five temporary 3-vectors
    # per vertex while keeping the same parameter samples and error budget.
    cx,cy,cz=frame['center'];xx,xy,xz=frame['axisX'];yx,yy,yz=frame['axisY'];points=[]
    for i in range(n+1):
        angle=frame['start']+frame['sweep']*i/n;c,s=math.cos(angle),math.sin(angle)
        points.append([cx+xx*c+yx*s,cy+xy*c+yy*s,cz+xz*c+yz*s])
    return points


def primitive(entity,tolerance=1.,static_snaps=False):
    static_snaps=False  # Snap solving belongs exclusively to the frontend.
    if not math.isfinite(tolerance) or tolerance<=0:raise DwgError('Positive curve tolerance required')
    g=entity.get('geometry');m=entity.get('matrix',IDENTITY)
    result={'paths':[],'fills':[],'frames':[],'snapPoints':[],'segments':[],
            'length':None,'method':'unsupported','error':None,'status':'unsupported'}
    partial_attribute_text=(entity.get('nativeType') in ('ATTRIB','ATTDEF') and
        entity.get('decodeStatus')=='partial' and
        entity.get('unsupportedReason')=='Multiline attribute extension fields not yet decoded' and
        g and g.get('kind') in ('ATTRIB','ATTDEF') and isinstance(g.get('text'),str))
    if not g or (entity.get('decodeStatus','decoded')!='decoded' and not entity.get('displayOnly') and not partial_attribute_text):return result
    kind=g['kind'];points=result['snapPoints']
    def snap(p,mode,key):
        if not static_snaps:return
        points.append({'point':p,'type':mode,'id':entity['id']+':'+key,'quality':'analytic-derived'})
    def segment(a,b,key):
        if not static_snaps:return
        result['segments'].append({'start':a,'end':b,'id':entity['id']+':'+key})
        snap(a,'endpoint',key+':a');snap(b,'endpoint',key+':b');snap(scale(add(a,b),.5),'midpoint',key+':mid')
    if kind=='WIPEOUT':
        from .wipeout import boundary
        vertices=[transform(m,p) for p in boundary(g)]
        if g.get('frameVisible') and vertices:
            result['paths']=[[*vertices,vertices[0]]]
        result['method']='native-wipeout-boundary'
    elif kind=='LINE_SEGMENTS':
        vertices=g['vertices']
        if len(vertices)%2:raise DwgError('Odd display segment vertex count')
        result['paths']=[[transform(m,a),transform(m,b)] for a,b in zip(vertices[::2],vertices[1::2])]
    elif kind=='LINE':
        a,b=transform(m,g['start']),transform(m,g['end']);result['paths']=[[a,b]];segment(a,b,'line')
        result.update(length=math.dist(a,b),method='analytic',error=0.)
    elif kind in ('ARC','CIRCLE','ELLIPSE'):
        frame=circular_frame(g,m);result['frames']=[frame];result['paths']=[frame_path(frame,tolerance)]
        length,method,error=frame_length(frame);result.update(length=length,method=method,error=error)
    elif kind in ('LWPOLYLINE','POLYLINE_2D'):
        if kind=='POLYLINE_2D' and (g.get('geometryAssemblyStatus')!='complete' or g.get('curveType') or g.get('flags',0)&6):return result
        vertices=g.get('vertices',[]);bulges=g.get('bulges',[]);length=0.;error=0.;path=[];method='analytic';wide=False;thin=[]
        for i in range(len(vertices) if g.get('closed') else max(0,len(vertices)-1)):
            a,b=vertices[i],vertices[(i+1)%len(vertices)];bulge=bulges[i] if i<len(bulges) else 0
            if bulge and math.dist(a[:2],b[:2])>1e-12:
                frame=bulge_frame(a,b,bulge,m);result['frames'].append(frame);part=frame_path(frame,tolerance)
                value,mode,eps=frame_length(frame);length+=value;error+=eps
                if mode=='numerical':method=mode
            else:
                part=[transform(m,a),transform(m,b)];length+=math.dist(*part);segment(*part,str(i))
            path.extend(part if not path else part[1:])
            widths=g.get('widths',[]);w=widths[i] if i<len(widths) else [g.get('constantWidth',0.)]*2
            if any(w):
                from .stroke import ribbon
                local=frame_path(bulge_frame(a,b,bulge,IDENTITY),tolerance) if bulge and math.dist(a[:2],b[:2])>1e-12 else [a,b]
                from .stroke import arc_ribbon
                quads=arc_ribbon(bulge_frame(a,b,bulge,IDENTITY),w[0],w[1],len(local)-1) if bulge and math.dist(a[:2],b[:2])>1e-12 else ribbon(local,*w)
                result['fills'].extend([[transform(m,p) for p in quad] for quad in quads]);wide=True
            else:thin.append(part)
        result['paths']=([path] if path else []) if not wide else thin;result.update(length=length,method=method,error=error)
    elif kind=='SPLINE':
        from .spline import sample
        try:path,length,error,chord=sample(g,m,tolerance)
        except DwgError as failure:result['reason']=str(failure);return result
        result['paths']=[path];result.update(length=length,method='numerical-nurbs',error=error,sampledChordError=chord)
    elif kind in ('SOLID','TRACE'):
        result['fills']=[[transform(m,g['vertices'][i]) for i in (0,1,3,2)]]
    elif kind=='MESH':
        vertices=g['vertices'];indices=g.get('indices',list(range(len(vertices))))
        if entity.get('packetGeometry')=='display-only':result['displayMesh']={'vertices':[transform(m,p) for p in vertices],'indices':indices}
        else:result['fills']=[[transform(m,vertices[indices[i+k]]) for k in range(3)] for i in range(0,len(indices),3)]
    elif kind=='HATCH':
        from .hatch_render import render
        try:
            result['paths'],result['fills']=render(g,m,tolerance)
        except DwgError as error:
            result['reason']=str(error)
            return result
    elif kind=='LEADER' and not g.get('pathType'):
        result['paths']=[[transform(m,p) for p in g['vertices']]]
        if g.get('arrowHead'):
            style=entity.get('leaderStyle',{});size=style.get('arrowSize',0.)
            if size>0 and math.isfinite(size) and not style.get('blockHandle') and len(g['vertices'])>1:
                tip,next_point=g['vertices'][:2];length=math.dist(tip,next_point)
                if length>1e-10:
                    direction=scale(add(next_point,scale(tip,-1)),1/length)
                    side=normalize(cross(g.get('normal',[0,0,1]),direction))
                    base=add(tip,scale(direction,size))
                    result['fills'].append([transform(m,p) for p in (tip,add(base,scale(side,size/6)),add(base,scale(side,-size/6)))])
            elif not entity.get('leaderArrowExpanded'):
                result['reason']='LEADER_ARROW_STYLE_UNRESOLVED'
                return result
    elif kind in ('DIMENSION_LINEAR','DIMENSION_ALIGNED') and entity.get('dimensionBlockExpanded'):
        pass
    elif kind=='POINT':pass
    elif kind in ('INSERT','MINSERT'):
        if entity.get('worldInsertion'):snap(entity['worldInsertion'],'insertion','insertion')
    elif kind in ('TEXT','MTEXT','ATTRIB','ATTDEF'):result['text']=g
    else:return result
    result['status']='supported'
    return result


class PrimitiveCache:
    """Reuse tessellation for repeated block occurrences with the same affine basis.

    INSERT translations commonly differ while the geometry, rotation and scale
    remain identical. Caching the translation-free primitive avoids repeating
    curve sampling and then applies the occurrence translation to its vertices.
    The small vertex budget keeps large drawings bounded in memory.
    """
    def __init__(self,max_vertices=150000):
        self.max_vertices=max_vertices
        self.vertices=0
        self.items=OrderedDict()
        self.hits=0
        self.misses=0

    @staticmethod
    def _vertex_count(value):
        paths,fills,mesh=value
        return (sum(len(path) for path in paths)+sum(len(path) for path in fills)+
                len(mesh.get('vertices',[])) if mesh else
                sum(len(path) for path in paths)+sum(len(path) for path in fills))

    @staticmethod
    def _shift_paths(paths,delta):
        if not any(delta):return paths
        return [[[point[k]+delta[k] for k in range(3)] for point in path] for path in paths]

    def get(self,entity,tolerance=1.,static_snaps=False):
        if static_snaps:return primitive(entity,tolerance,static_snaps=True)
        geometry=entity.get('geometry') or {};kind=geometry.get('kind')
        if kind not in ('ARC','CIRCLE','ELLIPSE','SPLINE','HATCH','MESH','LWPOLYLINE','POLYLINE_2D'):
            return primitive(entity,tolerance,static_snaps=False)
        if kind in ('LWPOLYLINE','POLYLINE_2D') and not (
                len(geometry.get('vertices',[]))>16 or any(geometry.get('bulges') or []) or
                any(any(width) for width in (geometry.get('widths') or [])) or geometry.get('constantWidth',0.)):
            return primitive(entity,tolerance,static_snaps=False)
        matrix=entity.get('matrix',IDENTITY)
        key=(entity.get('sourceId',''),entity.get('handle',entity['id']),
             entity.get('decodeStatus','decoded'),bool(entity.get('displayOnly')),
             bool(entity.get('dimensionBlockExpanded')),bool(entity.get('leaderArrowExpanded')),
             tuple(matrix[index] for index in (0,1,2,4,5,6,8,9,10)),
             repr(sorted((entity.get('leaderStyle') or {}).items())))
        cached=self.items.get(key)
        if cached is None:
            self.misses+=1
            local=list(matrix)
            local[3]=local[7]=local[11]=0.
            base=primitive({**entity,'matrix':local},tolerance,static_snaps=False)
            cost=self._vertex_count([base.get('paths',[]),base.get('fills',[]),base.get('displayMesh')])
            if cost and cost<=self.max_vertices:
                while self.items and self.vertices+cost>self.max_vertices:
                    _,(_,removed)=self.items.popitem(last=False)
                    self.vertices-=removed
                self.items[key]=(base,cost)
                self.vertices+=cost
        else:
            self.hits+=1
            self.items.move_to_end(key)
            base=cached[0]
        delta=(matrix[3],matrix[7],matrix[11])
        if not any(delta):return base
        result={**base,'paths':self._shift_paths(base['paths'],delta),
                'fills':self._shift_paths(base['fills'],delta)}
        mesh=base.get('displayMesh')
        if mesh:
            result['displayMesh']={**mesh,'vertices':[[point[k]+delta[k] for k in range(3)] for point in mesh['vertices']]}
        return result


def analyze(scene,tolerance=1.,static_snaps=False,primitive_cache=None,retain_compiled=True):
    static_snaps=False
    layers={v['id']:{'layerId':v['id'],'name':v.get('name',''),'totalLength3d':0.,'measuredOccurrences':0,
                     'unsupportedOccurrences':0,'numericalErrorBound':0.,'bounds':None} for v in scene['layers']}
    compiled=[];snap_entities=[];omitted={};renderable=0
    for entity in scene['entities']:
        p=primitive_cache.get(entity,tolerance,static_snaps) if primitive_cache is not None else primitive(entity,tolerance,static_snaps=static_snaps)
        if retain_compiled:compiled.append((entity,p))
        if entity.get('visible',True) and (p['paths'] or p['fills'] or p.get('text') or p.get('displayMesh')):renderable+=1
        layer=layers.setdefault(entity['layerId'],{'layerId':entity['layerId'],'name':'unknown','totalLength3d':0.,'measuredOccurrences':0,'unsupportedOccurrences':0,'numericalErrorBound':0.,'bounds':None})
        if p['status']=='unsupported':
            layer['unsupportedOccurrences']+=1;kind=entity.get('nativeType','unknown');omitted[kind]=omitted.get(kind,0)+1
        if entity.get('packetGeometry')=='display-only':layer['measurementUnavailable']=True
        if p['length'] is not None and not entity.get('displayOnly'):
            layer['totalLength3d']+=p['length'];layer['measuredOccurrences']+=1;layer['numericalErrorBound']+=p['error'] or 0.
        for path in p['paths']+p['fills']+([p['displayMesh']['vertices']] if p.get('displayMesh') else []):
            layer['bounds']=extend_bounds(layer['bounds'],path)
        if static_snaps and not entity.get('displayOnly') and (p['snapPoints'] or p['segments'] or p['frames']):
            snap_entities.append({'sourceId':entity['id'],'handle':entity.get('handle',entity['id']),
                'layerId':entity['layerId'],'visible':entity.get('visible',True),'points':p['snapPoints'],
                'segments':p['segments'],'curves':p['frames'],'quadrantBasis':'entity-parameter-axes',
                'midpointBasis':'native-parameter; ellipse/spline world-half-arclength not implemented'})
    for layer in layers.values():
        layer['totalMeasuredLength3d']=layer['totalLength3d']
        layer['complete']=layer['unsupportedOccurrences']==0 and not layer.get('measurementUnavailable')
        if not layer['complete']:layer['totalLength3d']=None
    metrics={'schemaVersion':'layer-metrics-0.1','units':scene['units'],
             'policy':{'count':'expanded-occurrences','visibility':'all','space':'WCS','textAndFillEdgesExcluded':True},
             'layers':list(layers.values()),'complete':not omitted and all(layer['complete'] for layer in layers.values()),'unsupportedTypes':omitted}
    if not retain_compiled:metrics['renderableOccurrences']=renderable
    return compiled,metrics,{'format':'analytic-snap-0.1','entities':snap_entities,
                'dynamicModesImplemented':False,'coordinateSpace':'WCS','complete':False}
