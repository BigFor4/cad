"""Original ASCII DXF group-code codec, bounded 2D/face exchange subset."""
import math
from pathlib import Path
import re
from .binary import DwgError
from .geometry import IDENTITY, ocs, transform, cross, normalize
from .scene import analyze, add, scale, dot

UNITS={'drawing-unit':0,'inch':1,'feet':2,'mm':4,'cm':5,'m':6}


def insertion_units(units):
    """Header INSUNITS: the decoded source value, else the code of a known drawing unit."""
    value=units.get('insertUnits')
    return value if type(value) is int and 0<=value<=24 else UNITS.get(units.get('unit'),0)


def read(path):
    data=Path(path).read_bytes()
    if len(data)>128*1024*1024:raise DwgError('DXF input limit')
    if data.startswith(b'AutoCAD Binary DXF'):raise DwgError('Binary DXF codec is not implemented')
    try:text=data.decode('utf-8-sig')
    except UnicodeDecodeError:text=data.decode('cp1252')
    lines=text.splitlines()
    if len(lines)%2 or len(lines)>8000000:raise DwgError('Invalid DXF pair count')
    pairs=[]
    for i in range(0,len(lines),2):
        try:code=int(lines[i].strip())
        except ValueError:raise DwgError('Invalid DXF group code')
        # Text content (1: string, 3: continuation chunk) keeps its spaces; other values are trimmed.
        pairs.append((code,lines[i+1] if code in (1,3) else lines[i+1].strip()))
    if not pairs or pairs[-1]!=(0,'EOF'):raise DwgError('Missing DXF EOF')
    records=[];section=None;current=None;i=0;version=None;unit=0
    while i<len(pairs):
        code,value=pairs[i];i+=1
        if code==0 and value=='SECTION':
            if i>=len(pairs) or pairs[i][0]!=2:raise DwgError('DXF section name missing')
            section=pairs[i][1];i+=1;current=None;continue
        if code==0 and value=='ENDSEC':section=None;current=None;continue
        if section=='HEADER' and code==9 and i<len(pairs):
            if value=='$ACADVER':version=pairs[i][1]
            if value=='$INSUNITS':unit=int(pairs[i][1])
        if code==0:
            current={'type':value,'section':section,'pairs':[]};records.append(current)
        elif current:current['pairs'].append((code,value))
    if version not in ('AC1009','AC1015','AC1018','AC1021','AC1024','AC1027','AC1032'):raise DwgError('Unsupported DXF version')
    def get(r,code,default=None):return next((v for c,v in r['pairs'] if c==code),default)
    def num(r,c,default=0.):
        value=float(get(r,c,default))
        if not math.isfinite(value):raise DwgError('Non-finite DXF value')
        return value
    def point(r,base=10):return [num(r,base),num(r,base+10),num(r,base+20)]
    def string(value):return re.sub(r'\\U\+([0-9a-fA-F]{4})',lambda m:chr(int(m.group(1),16)),value or '')
    from .stroke import index as lineweight_index,enumerated,DEFAULT_MM
    def layer_weight(value):
        return {'lineweightCode':lineweight_index(value),'lineweightMm':DEFAULT_MM if value<0 else enumerated(value/100)/100}
    layers={};styles={};issues=[];entities=[]
    for r in records:
        if r['section']=='TABLES' and r['type']=='LAYER':
            name=string(get(r,2,'0'));layers[name]={'id':name,'name':name,'flags':int(num(r,70)),'color':{'aci':int(num(r,62,7))},**layer_weight(int(num(r,370,-3)))}
        if r['section']=='TABLES' and r['type']=='STYLE':styles[get(r,2,'STANDARD')]={'fontName':get(r,3,'Arial'),'widthFactor':num(r,41,1.)}
    layers.setdefault('0',{'id':'0','name':'0'})
    allowed={'LINE','ARC','CIRCLE','ELLIPSE','SPLINE','POINT','TEXT','MTEXT','LWPOLYLINE','SOLID','TRACE','3DFACE'}
    for index,r in enumerate(records):
        if r['section']=='BLOCKS' and r['type'] not in ('BLOCK','ENDBLK'):issues.append({'code':'DXF_BLOCK_CONTENT_NOT_EXPANDED','type':r['type']});continue
        if r['section']!='ENTITIES':continue
        kind=r['type'];layer=string(get(r,8,'0'));layers.setdefault(layer,{'id':layer,'name':layer})
        if kind not in allowed:issues.append({'code':'DXF_ENTITY_UNSUPPORTED','type':kind});continue
        g={'kind':kind};matrix=list(IDENTITY);normal=[num(r,210),num(r,220),num(r,230,1.)]
        if kind=='LINE':g.update(start=point(r),end=point(r,11))
        elif kind in ('ARC','CIRCLE'):
            g.update(center=point(r),radius=num(r,40),normal=normal,coordinateSpace='OCS');matrix=list(ocs(normal))
            if g['radius']<=0:raise DwgError('Invalid DXF radius')
            if kind=='ARC':g.update(startAngle=math.radians(num(r,50)),endAngle=math.radians(num(r,51)))
        elif kind=='ELLIPSE':g.update(center=point(r),majorAxis=point(r,11),normal=normal,ratio=num(r,40),startParameter=num(r,41),endParameter=num(r,42,2*math.pi))
        elif kind=='POINT':g['point']=point(r)
        elif kind in ('SOLID','TRACE','3DFACE'):
            vertices=[point(r,10+i) for i in range(4)]
            if kind=='3DFACE':g={'kind':'MESH','vertices':vertices,'indices':[0,1,2,0,2,3]}
            else:g['vertices']=vertices;matrix=list(ocs(normal))
        elif kind=='LWPOLYLINE':
            vertices=[];bulges=[];widths=[]
            for code,value in r['pairs']:
                if code==10:vertices.append([float(value),0.,num(r,38)]);bulges.append(0.);widths.append([num(r,43)]*2)
                elif code==20 and vertices:vertices[-1][1]=float(value)
                elif code==42 and vertices:bulges[-1]=float(value)
                elif code in (40,41) and vertices:widths[-1][code-40]=float(value)
            g.update(vertices=vertices,bulges=bulges,widths=widths,closed=bool(int(num(r,70))&1),constantWidth=num(r,43));matrix=list(ocs(normal))
        elif kind=='SPLINE':
            controls=[]
            for code,value in r['pairs']:
                if code==10:controls.append([float(value),0.,0.])
                elif code in (20,30) and controls:controls[-1][code//10-1]=float(value)
            flags=int(num(r,70));g.update(degree=int(num(r,71)),controlPoints=controls,knots=[float(v) for c,v in r['pairs'] if c==40],weights=[float(v) for c,v in r['pairs'] if c==41] or [1.]*len(controls),rational=bool(flags&4),closed=bool(flags&1),periodic=bool(flags&2))
        else:
            content=''.join(v for c,v in r['pairs'] if c==3)+get(r,1,'')
            g.update(text=string(content),insertion=point(r),height=num(r,40,1.),normal=normal,rotation=math.radians(num(r,50)),widthFactor=num(r,41,1.))
            if kind=='MTEXT':g.update(rectangleWidth=num(r,41),attachment=int(num(r,71,1)),xAxis=point(r,11) if get(r,11) else [math.cos(g['rotation']),math.sin(g['rotation']),0.],lineSpacingStyle=int(num(r,73,1)),lineSpacingFactor=num(r,44,1.))
            else:g.update(horizontalAlign=int(num(r,72)),verticalAlign=int(num(r,73)));matrix=list(ocs(normal))
        handle=get(r,5,str(index));entities.append({'id':'dxf:'+str(index)+':'+handle,'handle':handle,'sourceId':'dxf','layerId':layer,
            'matrix':matrix,'geometry':g,'style':{'aci':abs(int(num(r,62,7))),**({'rgb':int(num(r,420))} if get(r,420) is not None else {})},
            'textStyle':styles.get(get(r,7,'STANDARD'),{}),'visible':not int(num(r,60)) and layers[layer].get('color',{}).get('aci',7)>=0,
            'decodeStatus':'decoded','nativeType':kind,'origin':'dxf-subset'})
        style=entities[-1]['style'];aci=abs(int(num(r,62,256)))
        style['aci']=aci;style['resolvedAci']=abs(layers[layer].get('color',{}).get('aci',7)) if aci==256 else aci
        # 370: -1 ByLayer, -2 ByBlock (no block here: default), -3 Default (LWDEFAULT), else 1/100 mm.
        weight=int(num(r,370,-1));style['lineweightCode']=lineweight_index(weight)
        style['lineweightMm']=layers[layer].get('lineweightMm',DEFAULT_MM) if weight==-1 else DEFAULT_MM if weight<0 else enumerated(weight/100)/100
    # GROUP objects (OBJECTS section): members are entity handles (340); names come from ACAD_GROUP.
    names_by_handle={}
    for r in records:
        if r['section']=='OBJECTS' and r['type']=='DICTIONARY':
            pending=None
            for code,value in r['pairs']:
                if code==3:pending=value
                elif code in (350,360) and pending is not None:names_by_handle[value.upper()]=pending;pending=None
    groups=[];membership={}
    for r in records:
        if r['section']!='OBJECTS' or r['type']!='GROUP':continue
        handle=str(get(r,5,'')).upper();members={str(v).upper() for c,v in r['pairs'] if c==340}
        description=string(get(r,300,'')).strip();name=names_by_handle.get(handle)
        if name and description and re.sub(r'\s+','_',description).casefold()==name.split('$')[0].casefold():name,description=description,''
        groups.append({'id':'group:dxf:'+handle,'name':name or description or 'Group','description':description,
                       'selectable':bool(int(num(r,71,1))),'origin':'native-group','size':len(members)})
        for member in members:membership.setdefault(member,[]).append(groups[-1])
    for entity in entities:
        chain=membership.get(str(entity.get('handle','')).upper())
        if chain:entity['groupIds']=[g['id'] for g in sorted(chain,key=lambda g:(-g['size'],g['id']))]
    for group in groups:group.pop('size')
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'DXF','version':version},**({'groups':groups} if groups else {}),'units':{'unit':next((k for k,v in UNITS.items() if v==unit),'drawing-unit'),'status':'header','insertUnits':unit if 0<=unit<=24 else 0},
        'layers':list(layers.values()),'entities':entities,'issues':issues,'complete':False,'autocadComparisonVerified':False}


def _similarity(m):
    """Uniform in-plane scale and plane normal of an entity matrix, or None when arcs/widths would distort."""
    ex,ey=transform(m,[1,0,0],True),transform(m,[0,1,0],True);sx,sy=math.hypot(*ex),math.hypot(*ey)
    if sx<1e-12 or abs(sx-sy)>1e-9*max(sx,sy) or abs(dot(ex,ey))>1e-9*sx*sy:return None
    return sx,normalize(cross(ex,ey))


def _ocs(point,normal):
    basis=ocs(normal);return [sum(basis[r*4+c]*point[r] for r in range(3)) for c in range(3)]


def _planar(points):
    return bool(points) and all(abs(p[2]-points[0][2])<=1e-9*max(1.,abs(points[0][2])) for p in points)


def write(scene,path,tolerance=1.):
    from .stroke import dxf_code,layer_code,paper_points
    compiled,metrics,_=analyze(scene,tolerance);body=[];issues=[{'code':'DXF_SUBSET_UNVERIFIED_INDEPENDENT_CAD',
        'detail':'Expanded model-space geometry: blocks, draw order, linetypes and complete text styling are not preserved; ByBlock lineweights and colours are resolved.'}]
    counter=iter(range(0x20,0x7FFFFFFF))
    def handle():return format(next(counter),'X')
    pairs=body
    def put(*items):
        for code,value in items:
            if isinstance(value,float):value=format(value,'.16g')
            pairs.extend([str(code),str(value)])
    def pt(base,value):put(*[(base+i*10,v) for i,v in enumerate(value)])
    layers={l['id']:l for l in scene['layers']};layer_names={};used=set()
    for layer in scene['layers']:
        name=re.sub(r'[<>/\\":;?*=|,`]','_',str(layer.get('name','Layer')))[:255].strip() or 'Layer'
        if name.casefold() in used:name+='_'+str(len(used))
        used.add(name.casefold());layer_names[layer['id']]=name
    ms,ps=handle(),handle();active={'style':{},'visible':True,'layer':None,'groups':()}
    # Editor/native GROUPs: every record written for a grouped entity is a member with a reactor.
    named={str(g.get('id')):g for g in scene.get('groups') or [] if isinstance(g,dict) and isinstance(g.get('id'),str)}
    group_ids=list(dict.fromkeys([*named,*(g for e in scene['entities'] for g in e.get('groupIds') or [])]))
    group_handles={g:handle() for g in group_ids};group_members={g:[] for g in group_ids};group_dictionary=handle()
    def aci_of(style):
        value=style.get('resolvedAci',style.get('aci',7))
        value=abs(int(value)) if type(value) in (int,float) and math.isfinite(value) else 7
        return value if 0<value<256 else 7
    def start(kind,subclass):
        record=handle();put((0,kind),(5,record))
        if active['groups']:
            put((102,'{ACAD_REACTORS'),*((330,group_handles[g]) for g in active['groups']),(102,'}'))
            for g in active['groups']:group_members[g].append(record)
        put((330,ms),(100,'AcDbEntity'),(8,layer_names[active['layer']]))
        if not active['visible']:put((60,1))
        style=active['style'];value=style.get('resolvedRgb',style.get('rgb'));put((62,aci_of(style)))
        if value is not None:put((420,int(value)&0xFFFFFF))
        put((370,dxf_code(style,layers.get(active['layer']))),(100,subclass))
    def solid(points):
        # SOLID is filled in AutoCAD; 3DFACE only shows edges, so it is kept for non-planar faces.
        if not _planar(points):
            start('3DFACE','AcDbFace')
            for k,v in enumerate((points+[points[-1]]*4)[:4]):pt(10+k,v)
            return
        corners=[points[0],points[1],points[3],points[2]] if len(points)==4 else [points[0],points[1],points[2],points[2]]
        start('SOLID','AcDbTrace')
        for k,v in enumerate(corners):pt(10+k,v)
        put((210,0.),(220,0.),(230,1.))
    def fill(polygon):
        if len(polygon) in (3,4):solid(polygon);return
        for i in range(1,len(polygon)-1):solid([polygon[0],polygon[i],polygon[i+1]])
    def lwpolyline(vertices,closed,bulges=(),widths=(),constant=0.,normal=(0.,0.,1.)):
        local=[_ocs(v,normal) for v in vertices];variable=any(w[0]!=w[1] or w!=widths[0] for w in widths)
        start('LWPOLYLINE','AcDbPolyline');put((90,len(local)),(70,1 if closed else 0))
        if not variable:put((43,float(widths[0][0]) if widths else float(constant)))
        put((38,local[0][2]))
        for i,v in enumerate(local):
            put((10,v[0]),(20,v[1]))
            if variable:put((40,float(widths[i][0])),(41,float(widths[i][1])))
            if i<len(bulges) and bulges[i]:put((42,float(bulges[i])))
        put((210,normal[0]),(220,normal[1]),(230,normal[2]))
    for entity,p in compiled:
        active.update(style=entity.get('style',{}),visible=entity.get('visible',True),layer=entity['layerId'],
                      groups=tuple(g for g in entity.get('groupIds') or () if g in group_handles))
        if p['status']=='unsupported':issues.append({'code':'DXF_ENTITY_OMITTED','id':entity['id'],'type':entity.get('nativeType')});continue
        g=entity.get('geometry') or {};m=entity.get('matrix',IDENTITY);style=active['style']
        if g.get('kind')=='WIPEOUT':issues.append({'code':'DXF_WIPEOUT_MASK_NOT_WRITTEN','id':entity['id']})
        if g.get('kind') in ('LWPOLYLINE','POLYLINE_2D') and len(g.get('vertices',[]))>1 and (g.get('constantWidth') or any(any(w) for w in g.get('widths') or [])):
            similar=_similarity(m)
            if similar:
                # Polyline widths are drawing units: keep them native (filled), scaled with the INSERT.
                s,normal=similar;n=len(g['vertices']);own=g.get('widths') or []
                widths=[[w*s for w in (own[i] if i<len(own) else [g.get('constantWidth',0.)]*2)] for i in range(n)]
                lwpolyline([transform(m,v) for v in g['vertices']],bool(g.get('closed')),g.get('bulges') or [],widths,normal=normal);continue
        geometric='strokeWidth' in style and paper_points(style,1.,m)>0 and not any(k in style for k in ('lineweightCode','lineweightMm','resolvedLineweightMm'))
        if geometric and p['paths'] and all(_planar(path) for path in p['paths']):
            # PDF/SVG stroke widths are geometry, not plot lineweights.
            runs=[]
            for path in p['paths']:
                if runs and runs[-1][-1]==path[0]:runs[-1].extend(path[1:])
                else:runs.append(list(path))
            for run in runs:
                closed=len(run)>3 and run[0]==run[-1]
                lwpolyline(run[:-1] if closed else run,closed,constant=paper_points(style,1.,m))
            for polygon in p['fills']:fill(polygon)
            continue
        if g.get('kind')=='SPLINE' and g.get('controlPoints'):
            weights=g.get('weights',[1.]*len(g['controlPoints']))
            rational=bool(g.get('rational') or any(abs(w-1)>1e-12 for w in weights))
            start('SPLINE','AcDbSpline');put((70,int(bool(g.get('closed')))|2*int(bool(g.get('periodic')))|4*int(rational)),(71,g['degree']),(72,len(g['knots'])),(73,len(g['controlPoints'])),(74,0))
            for knot in g['knots']:put((40,knot))
            if rational:
                for w in weights:put((41,w))
            for control in g['controlPoints']:pt(10,transform(m,control))
        # Export native edges directly; snap segments are no longer produced.
        if g.get('kind')=='LINE':
            start('LINE','AcDbLine');pt(10,transform(m,g['start']));pt(11,transform(m,g['end']))
        elif g.get('kind') in ('LWPOLYLINE','POLYLINE_2D'):
            vertices=g.get('vertices',[]);bulges=g.get('bulges',[])
            for i in range(len(vertices) if g.get('closed') else max(0,len(vertices)-1)):
                if i<len(bulges) and bulges[i]:continue
                start('LINE','AcDbLine');pt(10,transform(m,vertices[i]));pt(11,transform(m,vertices[(i+1)%len(vertices)]))
        if g.get('kind') in ('LINE_SEGMENTS','HATCH','LEADER','WIPEOUT'):
            for points in p['paths']:
                for a,b in zip(points,points[1:]):
                    start('LINE','AcDbLine');pt(10,a);pt(11,b)
        for frame in p['frames']:
            x,y=frame['axisX'],frame['axisY'];theta=.5*math.atan2(2*dot(x,y),dot(x,x)-dot(y,y))
            major=add(scale(x,math.cos(theta)),scale(y,math.sin(theta)))
            minor=add(scale(x,-math.sin(theta)),scale(y,math.cos(theta)))
            if math.hypot(*major)<1e-12 or math.hypot(*minor)<1e-12:issues.append({'code':'DEGENERATE_ELLIPSE_OMITTED','id':entity['id']});continue
            if math.hypot(*minor)>math.hypot(*major):major,minor,theta=minor,scale(major,-1),theta+math.pi/2
            a=frame['start']-theta;b=a+frame['sweep']
            if b<a:a,b=b,a
            start('ELLIPSE','AcDbEllipse');pt(10,frame['center']);pt(11,major);pt(210,normalize(cross(major,minor)))
            full=math.isclose(b-a,2*math.pi,rel_tol=0,abs_tol=1e-12)
            put((40,math.hypot(*minor)/math.hypot(*major)),(41,0. if full else a%(2*math.pi)),(42,2*math.pi if full else b%(2*math.pi)))
        for polygon in p['fills']:fill(polygon)
        if p.get('displayMesh'):
            mesh=p['displayMesh'];vertices=mesh['vertices'];indices=mesh['indices']
            for i in range(0,len(indices),3):fill([vertices[indices[i+k]] for k in range(3)])
        if p.get('text'):
            g=p['text'];normal=normalize(transform(m,g.get('normal',[0,0,1]),True));axis=transform(m,g.get('xAxis',[math.cos(g.get('rotation',0.)),math.sin(g.get('rotation',0.)),0.]),True)
            start('MTEXT','AcDbMText');pt(10,transform(m,g['insertion']))
            height_scale=math.hypot(*transform(m,[0,1,0],True));width_scale=math.hypot(*axis)
            put((40,g['height']*height_scale),(41,g.get('rectangleWidth',0)*width_scale),(71,g.get('attachment',1)))
            text=g['text'].replace('\n','\\P')
            while len(text)>250:put((3,text[:250]));text=text[250:]
            put((1,text),(7,'Standard'));pt(210,normal);pt(11,normalize(axis));put((73,g.get('lineSpacingStyle',1)),(44,g.get('lineSpacingFactor',1)))
            flags=int(g.get('backgroundFlags') or 0)&3
            if flags:
                # Background mask: 2 = drawing background colour, 1 = its own fill colour.
                color=g.get('backgroundColor') or {};put((90,flags|1))  # DXF requires the fill bit with the window-colour bit
                put((63,(int(color.get('rgb',7))&255 if color.get('colorMethod')==195 else abs(int(color.get('aci') or 7))) or 7))
                if color.get('colorMethod')==194:put((421,int(color.get('rgb',0))&0xFFFFFF))
                put((45,float(g.get('backgroundScale') or 1.5)),(441,0))
            issues.append({'code':'TEXT_STYLE_TRANSFORM_SUBSET','id':entity['id']})
        if g.get('kind')=='POINT':start('POINT','AcDbPoint');pt(10,transform(m,g['point']))
    # AC1024 structure AutoCAD requires: owned tables, model/paper block records, root dictionary.
    pairs=[];root,plot_styles,normal=handle(),handle(),handle();group=group_dictionary
    group_entries=[];group_objects=[];names=set()
    for g in group_ids:
        source=named.get(g,{});label=str(source.get('name') or 'Group')
        # AutoCAD group names are typed at the command line: no spaces; the editor name rides in 300.
        key=re.sub(r'[<>/\\":;?*=|,`\s]+','_',label)[:200] or 'Group';base,index=key,1
        while key.casefold() in names:index+=1;key=f'{base}${index}'
        names.add(key.casefold());group_entries+=[(3,key),(350,group_handles[g])]
        group_objects+=[(0,'GROUP'),(5,group_handles[g]),(102,'{ACAD_REACTORS'),(330,group),(102,'}'),(330,group),(100,'AcDbGroup'),
            (300,str(source.get('description') or (label if label!=key else ''))),(70,0),(71,int(bool(source.get('selectable',True)))),
            *((340,member) for member in group_members[g])]
    put((0,'SECTION'),(2,'CLASSES'),(0,'ENDSEC'),(0,'SECTION'),(2,'TABLES'))
    def table(name,records,extra=()):
        owner=handle();put((0,'TABLE'),(2,name),(5,owner),(330,0),(100,'AcDbSymbolTable'),(70,len(records)),*extra)
        for subclass,fields in records:put((0,name),(105 if name=='DIMSTYLE' else 5,handle()),(330,owner),(100,'AcDbSymbolTableRecord'),(100,subclass),*fields)
        put((0,'ENDTAB'))
    table('VPORT',[]);table('LTYPE',[('AcDbLinetypeTableRecord',[(2,n),(70,0),(3,d),(72,65),(73,0),(40,0.)]) for n,d in (('ByBlock',''),('ByLayer',''),('Continuous','Solid line'))])
    records=[] if '0' in used else [('AcDbLayerTableRecord',[(2,'0'),(70,0),(62,7),(6,'Continuous'),(370,-3),(390,normal)])]
    for layer in scene['layers']:
        color=layer.get('color') if isinstance(layer.get('color'),dict) else {};flags=layer.get('flags') if isinstance(layer.get('flags'),dict) else {}
        raw=color.get('rgb',7)&255 if color.get('colorMethod')==195 else color.get('aci',7)
        raw=int(raw) if type(raw) in (int,float) else 7;aci=abs(raw) if 0<abs(raw)<256 else 7
        fields=[(2,layer_names[layer['id']]),(70,int(bool(flags.get('frozen')))|4*int(bool(flags.get('locked')))),(62,-aci if flags.get('off') or raw<0 else aci)]
        if color.get('colorMethod')==194:fields.append((420,int(color.get('rgb',0))&0xFFFFFF))
        records.append(('AcDbLayerTableRecord',fields+[(6,'Continuous'),(290,int(layer_names[layer['id']].casefold()!='defpoints')),(370,layer_code(layer)),(390,normal)]))
    table('LAYER',records)
    table('STYLE',[('AcDbTextStyleTableRecord',[(2,'Standard'),(70,0),(40,0.),(41,1.),(50,0.),(71,0),(42,2.5),(3,'arial.ttf'),(4,'')])])
    table('VIEW',[]);table('UCS',[]);table('APPID',[('AcDbRegAppTableRecord',[(2,'ACAD'),(70,0)])])
    table('DIMSTYLE',[('AcDbDimStyleTableRecord',[(2,'Standard'),(70,0)])],((100,'AcDbDimStyleTable'),(71,0)))
    owner=handle();put((0,'TABLE'),(2,'BLOCK_RECORD'),(5,owner),(330,0),(100,'AcDbSymbolTable'),(70,2))
    for record,name in ((ms,'*Model_Space'),(ps,'*Paper_Space')):put((0,'BLOCK_RECORD'),(5,record),(330,owner),(100,'AcDbSymbolTableRecord'),(100,'AcDbBlockTableRecord'),(2,name),(70,0),(280,1),(281,0))
    put((0,'ENDTAB'),(0,'ENDSEC'),(0,'SECTION'),(2,'BLOCKS'))
    for record,name in ((ms,'*Model_Space'),(ps,'*Paper_Space')):
        paper=((67,1),) if record==ps else ()
        put((0,'BLOCK'),(5,handle()),(330,record),(100,'AcDbEntity'),*paper,(8,'0'),(100,'AcDbBlockBegin'),(2,name),(70,0),(10,0.),(20,0.),(30,0.),(3,name),(1,''))
        put((0,'ENDBLK'),(5,handle()),(330,record),(100,'AcDbEntity'),*paper,(8,'0'),(100,'AcDbBlockEnd'))
    put((0,'ENDSEC'),(0,'SECTION'),(2,'ENTITIES'));pairs.extend(body)
    put((0,'ENDSEC'),(0,'SECTION'),(2,'OBJECTS'),(0,'DICTIONARY'),(5,root),(330,0),(100,'AcDbDictionary'),(281,1),(3,'ACAD_GROUP'),(350,group),(3,'ACAD_PLOTSTYLENAME'),(350,plot_styles),
        (0,'DICTIONARY'),(5,group),(330,root),(100,'AcDbDictionary'),(281,1),*group_entries,
        (0,'ACDBDICTIONARYWDFLT'),(5,plot_styles),(330,root),(100,'AcDbDictionary'),(281,1),(3,'Normal'),(350,normal),(100,'AcDbDictionaryWithDefault'),(340,normal),
        (0,'ACDBPLACEHOLDER'),(5,normal),(330,plot_styles),*group_objects,(0,'ENDSEC'),(0,'EOF'))
    tables=pairs;pairs=[]
    put((0,'SECTION'),(2,'HEADER'),(9,'$ACADVER'),(1,'AC1024'),(9,'$HANDSEED'),(5,handle()),(9,'$INSUNITS'),(70,insertion_units(scene['units'])),(0,'ENDSEC'))
    Path(path).write_text('\n'.join(pairs+tables)+'\n',encoding='utf-8')
    return {'profile':'ascii-ac1024-geometry-subset','complete':False,'autocadComparisonVerified':False,
            'issues':issues,'layerNameMap':layer_names,'metrics':metrics,
            'lineweights':'370 keeps ByLayer (-1)/Default (-3) when they reproduce the source, ByBlock is resolved (blocks are expanded); LAYER 370 from source; polyline/stroke widths stay drawing-unit widths'}
