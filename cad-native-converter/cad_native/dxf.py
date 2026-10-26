"""Original ASCII DXF group-code codec, bounded 2D/face exchange subset."""
import math
from pathlib import Path
import re
from .binary import DwgError
from .geometry import IDENTITY, ocs, transform, cross, normalize
from .scene import analyze, add, scale, dot

UNITS={'drawing-unit':0,'inch':1,'feet':2,'mm':4,'cm':5,'m':6}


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
        pairs.append((code,lines[i+1].strip()))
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
    layers={};styles={};issues=[];entities=[]
    for r in records:
        if r['section']=='TABLES' and r['type']=='LAYER':
            name=string(get(r,2,'0'));layers[name]={'id':name,'name':name,'flags':int(num(r,70)),'color':{'aci':int(num(r,62,7))},'lineweightMm':max(0.,num(r,370,25))/100}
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
        weight=num(r,370,-1);style['lineweightMm']=weight/100 if weight>=0 else layers[layer].get('lineweightMm',.25)
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'DXF','version':version},'units':{'unit':next((k for k,v in UNITS.items() if v==unit),'drawing-unit'),'status':'header'},
        'layers':list(layers.values()),'entities':entities,'issues':issues,'complete':False,'autocadComparisonVerified':False}


def write(scene,path,tolerance=1.):
    compiled,metrics,_=analyze(scene,tolerance);pairs=[];issues=[{'code':'DXF_SUBSET_UNVERIFIED_INDEPENDENT_CAD',
        'detail':'Expanded geometry only; original blocks, draw order, linetypes, plot lineweights and complete text styling are not preserved.'}];handles=iter(range(0x100,0x7FFFFFFF))
    def put(*items):
        for code,value in items:
            if isinstance(value,float):value=format(value,'.16g')
            pairs.extend([str(code),str(value)])
    def pt(base,value):put(*[(base+i*10,v) for i,v in enumerate(value)])
    active_style={};active_visible=True
    def start(kind,layer,subclass):
        put((0,kind),(5,format(next(handles),'X')),(100,'AcDbEntity'),(8,layer))
        if not active_visible:put((60,1))
        if 'resolvedRgb' in active_style or 'rgb' in active_style:put((420,int(active_style.get('resolvedRgb',active_style.get('rgb')))&0xFFFFFF))
        else:put((62,int(active_style.get('resolvedAci',active_style.get('aci',7)))))
        from .stroke import millimetres
        put((370,round(millimetres(active_style)*100)))
        put((100,subclass))
    layer_names={};used=set()
    for layer in scene['layers']:
        name=re.sub(r'[<>/\\":;?*=]', '_',layer.get('name','Layer'))[:200] or 'Layer'
        if name in used:name+='_'+str(len(used))
        used.add(name);layer_names[layer['id']]=name
    put((0,'SECTION'),(2,'HEADER'),(9,'$ACADVER'),(1,'AC1024'),(9,'$INSUNITS'),(70,UNITS.get(scene['units'].get('unit'),0)),(0,'ENDSEC'))
    put((0,'SECTION'),(2,'TABLES'),(0,'TABLE'),(2,'LAYER'),(70,len(layer_names)))
    for layer in scene['layers']:
        put((0,'LAYER'),(5,format(next(handles),'X')),(100,'AcDbSymbolTableRecord'),(100,'AcDbLayerTableRecord'),(2,layer_names[layer['id']]),(70,0),(62,7),(6,'CONTINUOUS'))
    put((0,'ENDTAB'),(0,'TABLE'),(2,'STYLE'),(70,1),(0,'STYLE'),(5,format(next(handles),'X')),(100,'AcDbSymbolTableRecord'),(100,'AcDbTextStyleTableRecord'),(2,'STANDARD'),(70,0),(40,0),(41,1),(50,0),(71,0),(42,1),(3,'arial.ttf'),(4,''),(0,'ENDTAB'),(0,'ENDSEC'))
    put((0,'SECTION'),(2,'BLOCKS'),(0,'ENDSEC'),(0,'SECTION'),(2,'ENTITIES'))
    for entity,p in compiled:
        layer=layer_names[entity['layerId']]
        active_style=entity.get('style',{});active_visible=entity.get('visible',True)
        if p['status']=='unsupported':issues.append({'code':'DXF_ENTITY_OMITTED','id':entity['id'],'type':entity.get('nativeType')});continue
        g=entity.get('geometry') or {}
        if g.get('kind')=='SPLINE' and g.get('controlPoints'):
            m=entity.get('matrix',IDENTITY);weights=g.get('weights',[1.]*len(g['controlPoints']))
            rational=bool(g.get('rational') or any(abs(w-1)>1e-12 for w in weights))
            start('SPLINE',layer,'AcDbSpline');put((70,int(bool(g.get('closed')))|2*int(bool(g.get('periodic')))|4*int(rational)),(71,g['degree']),(72,len(g['knots'])),(73,len(g['controlPoints'])),(74,0))
            for knot in g['knots']:put((40,knot))
            if rational:
                for w in weights:put((41,w))
            for control in g['controlPoints']:pt(10,transform(m,control))
        for segment in p['segments']:
            start('LINE',layer,'AcDbLine');pt(10,segment['start']);pt(11,segment['end'])
        if (entity.get('geometry') or {}).get('kind') in ('LINE_SEGMENTS','HATCH','LEADER'):
            for points in p['paths']:
                for a,b in zip(points,points[1:]):
                    start('LINE',layer,'AcDbLine');pt(10,a);pt(11,b)
        for frame in p['frames']:
            x,y=frame['axisX'],frame['axisY'];theta=.5*math.atan2(2*dot(x,y),dot(x,x)-dot(y,y))
            major=add(scale(x,math.cos(theta)),scale(y,math.sin(theta)))
            minor=add(scale(x,-math.sin(theta)),scale(y,math.cos(theta)))
            if math.hypot(*major)<1e-12 or math.hypot(*minor)<1e-12:issues.append({'code':'DEGENERATE_ELLIPSE_OMITTED','id':entity['id']});continue
            a=frame['start']-theta;b=a+frame['sweep']
            if b<a:a,b=b,a
            start('ELLIPSE',layer,'AcDbEllipse');pt(10,frame['center']);pt(11,major);pt(210,normalize(cross(major,minor)))
            full=math.isclose(b-a,2*math.pi,rel_tol=0,abs_tol=1e-12)
            put((40,math.hypot(*minor)/math.hypot(*major)),(41,0. if full else a%(2*math.pi)),(42,2*math.pi if full else b%(2*math.pi)))
        for fill in p['fills']:
            for i in range(1,len(fill)-1):
                start('3DFACE',layer,'AcDbFace')
                for k,v in enumerate([fill[0],fill[i],fill[i+1],fill[i+1]]):pt(10+k,v)
        if p.get('displayMesh'):
            mesh=p['displayMesh'];vertices=mesh['vertices'];indices=mesh['indices']
            for i in range(0,len(indices),3):
                start('3DFACE',layer,'AcDbFace')
                for k,j in enumerate([indices[i],indices[i+1],indices[i+2],indices[i+2]]):pt(10+k,vertices[j])
        if p.get('text'):
            g=p['text'];m=entity['matrix'];normal=normalize(transform(m,g.get('normal',[0,0,1]),True));axis=transform(m,g.get('xAxis',[math.cos(g.get('rotation',0.)),math.sin(g.get('rotation',0.)),0.]),True)
            start('MTEXT',layer,'AcDbMText');pt(10,transform(m,g['insertion']));pt(11,normalize(axis));pt(210,normal)
            height_scale=math.hypot(*transform(m,[0,1,0],True));width_scale=math.hypot(*axis)
            put((40,g['height']*height_scale),(41,g.get('rectangleWidth',0)*width_scale),(71,g.get('attachment',1)),(7,'STANDARD'),(73,g.get('lineSpacingStyle',1)),(44,g.get('lineSpacingFactor',1)))
            text=g['text'].replace('\n','\\P')
            while len(text)>200:put((3,text[:200]));text=text[200:]
            put((1,text))
            issues.append({'code':'TEXT_STYLE_TRANSFORM_SUBSET','id':entity['id']})
        if (entity.get('geometry') or {}).get('kind')=='POINT':start('POINT',layer,'AcDbPoint');pt(10,transform(entity['matrix'],entity['geometry']['point']))
    put((0,'ENDSEC'),(0,'EOF'))
    Path(path).write_text('\n'.join(pairs)+'\n',encoding='utf-8')
    return {'profile':'ascii-ac1024-geometry-subset','complete':False,'autocadComparisonVerified':False,
            'issues':issues,'layerNameMap':layer_names,'metrics':metrics}
