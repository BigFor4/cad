"""Double precision affine transforms; column vectors, row-major matrices."""

import math
from .binary import DwgError


IDENTITY = (1.,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.)


def multiply(a, b):
    return tuple(sum(a[row*4+k] * b[k*4+col] for k in range(4)) for row in range(4) for col in range(4))

def inverse(matrix):
    a,b,c,d,e,f,g,h,i=[matrix[k] for k in (0,1,2,4,5,6,8,9,10)]
    determinant=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)
    if abs(determinant)<1e-18:raise DwgError('Singular annotation transform')
    values=[v/determinant for v in (e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d)]
    result=list(IDENTITY)
    for row in range(3):
        result[row*4:row*4+3]=values[row*3:row*3+3]
        result[row*4+3]=-sum(values[row*3+k]*matrix[k*4+3] for k in range(3))
    return tuple(result)


def transform(matrix, point, vector=False):
    # Hot path: same per-row sum() as the generator form, without its overhead.
    x,y,z=point[0],point[1],point[2]
    if vector:
        return [sum((matrix[0]*x,matrix[1]*y,matrix[2]*z))+0.,sum((matrix[4]*x,matrix[5]*y,matrix[6]*z))+0.,sum((matrix[8]*x,matrix[9]*y,matrix[10]*z))+0.]
    return [sum((matrix[0]*x,matrix[1]*y,matrix[2]*z))+matrix[3],sum((matrix[4]*x,matrix[5]*y,matrix[6]*z))+matrix[7],sum((matrix[8]*x,matrix[9]*y,matrix[10]*z))+matrix[11]]


def translate(point):
    m = list(IDENTITY)
    m[3],m[7],m[11] = point
    return tuple(m)


def cross(a,b):
    return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]


def normalize(v):
    length = math.hypot(*v)
    if not math.isfinite(length) or length == 0:
        raise DwgError("Invalid zero/non-finite extrusion direction")
    return [c/length for c in v]


def ocs(normal):
    n = normalize(normal)
    axis = [0.,1.,0.] if abs(n[0]) < 1/64 and abs(n[1]) < 1/64 else [0.,0.,1.]
    x = normalize(cross(axis,n))
    y = cross(n,x)
    return (x[0],y[0],n[0],0.,x[1],y[1],n[1],0.,x[2],y[2],n[2],0.,0.,0.,0.,1.)


def insert_matrix(geometry, base_point, row=0, column=0):
    angle = geometry['rotation']
    c,s = math.cos(angle),math.sin(angle)
    rotation = (c,-s,0.,0.,s,c,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.)
    sx,sy,sz = geometry['scale']
    scaling = (sx,0.,0.,0.,0.,sy,0.,0.,0.,0.,sz,0.,0.,0.,0.,1.)
    matrix = multiply(ocs(geometry['normal']),translate(geometry['insertion']))
    matrix = multiply(matrix,rotation)
    matrix = multiply(matrix,translate([column*geometry.get('columnSpacing',0.),row*geometry.get('rowSpacing',0.),0.]))
    matrix = multiply(matrix,scaling)
    return multiply(matrix,translate([-v for v in base_point]))


def occurrences(objects, root_block=None, limit=1000000, external=None, source_id='main', collector=None):
    """Expand active block member graph, preserving sort keys and INSERT paths."""
    issues, result = [], [] if collector is None else collector
    external=external or {'drawings':{},'bindings':{}}
    databases={source_id:objects,**external['drawings']}
    all_layers={key:{h:v for h,v in db.items() if v['nativeType']=='LAYER'} for key,db in databases.items()}
    controls = [v for v in objects.values() if v['nativeType']=='BLOCK_CONTROL' and v.get('modelSpaceHandle')]
    root_block = root_block or (controls[0]['modelSpaceHandle'] if len(controls)==1 else None)
    if root_block not in objects:
        return [], [{'code':'MODEL_SPACE_UNRESOLVED','message':'No unambiguous active model-space block control'}]

    def ordered(block,database):
        cache_key=(id(database),block.get('handle'))
        if cache_key in ordered_cache:return ordered_cache[cache_key]
        keys = {}
        dictionary = database.get(block.get('extensionDictionaryHandle'),{})
        candidates = [e['handle'] for e in dictionary.get('entries',[]) if e['name']=='ACAD_SORTENTS']
        if len(candidates) == 1:
            table = database.get(candidates[0],{})
            if table.get('blockHandle') == block['handle'] and table.get('decodeStatus')=='decoded':
                keys = {entry['entityHandle']:int(entry['sortHandle'],16) for entry in table['entries']}
            else:
                issues.append({'code':'DRAWORDER_UNRESOLVED','handle':block['handle']})
        result=sorted(block.get('entityHandles',[]),key=lambda h:keys.get(h,int(h,16)) if h else -1)
        ordered_cache[cache_key]=result
        return result

    ordered_cache={}

    def visit(block_handle, parent, path, inherited_layer, inherited_style, visible, ancestors, source, overrides, display_only=False):
        database=databases[source]
        layers=all_layers[source]
        identity=(source,block_handle)
        if len(ancestors) >= 64 or identity in ancestors:
            issues.append({'code':'BLOCK_RECURSION','handle':block_handle,'instancePath':path})
            return
        block = database.get(block_handle)
        if not block or block.get('nativeType')!='BLOCK_HEADER' or 'entityHandles' not in block:
            issues.append({'code':'BLOCK_DEFINITION_MISSING','handle':block_handle,'instancePath':path})
            return
        if block.get('isXref'):
            child_source=external['bindings'].get(identity)
            if child_source:
                if source!=source_id and block.get('xrefOverlaid'):
                    return
                child_db=databases[child_source]
                control=[v for v in child_db.values() if v['nativeType']=='BLOCK_CONTROL' and v.get('modelSpaceHandle')]
                if len(control)!=1:
                    issues.append({'code':'XREF_MODEL_SPACE_UNRESOLVED','handle':block_handle})
                    return
                host_names={v.get('name','').casefold():h for h,v in layers.items()}
                mapping={}
                for ch,cl in all_layers[child_source].items():
                    host=host_names.get((block.get('name','')+'|'+cl.get('name','')).casefold())
                    if host:mapping[ch]=(source,host)
                visit(control[0]['modelSpaceHandle'],parent,path,inherited_layer,inherited_style,visible,(*ancestors,identity),child_source,mapping)
            else:
                issues.append({'code':'XREF_NOT_RESOLVED','handle':block_handle,'path':block.get('xrefPath')})
            return
        for h in ordered(block,database):
            entity = database.get(h)
            if entity is None:
                issues.append({'code':'MISSING_BLOCK_MEMBER','handle':h,'blockHandle':block_handle})
                continue
            layer_id = entity.get('layerHandle')
            layer_source,layer_id=overrides.get(layer_id,(source,layer_id))
            layer = all_layers[layer_source].get(layer_id,{})
            if layer.get('name')=='0' and inherited_layer:
                layer_source,layer_id = inherited_layer
                layer = all_layers[layer_source].get(layer_id,{})
            flags = layer.get('flags',{})
            shown = visible and not flags.get('off',False) and not flags.get('frozen',False) and not entity.get('invisible',False)
            style = dict(entity.get('style',{}))
            aci = style.get('aci',256)
            if aci == 256 and 'rgb' not in style:
                color = layer.get('color',{})
                if color.get('colorMethod')==195:
                    style['resolvedAci'] = color['rgb']
                elif color.get('colorMethod')==194:
                    style['resolvedRgb'] = color['rgb']
            elif aci == 0 and 'rgb' not in style:
                style.update({k:v for k,v in inherited_style.items() if k in ('resolvedRgb','resolvedAci','rgb')})
            else:
                style['resolvedAci'] = aci
            lt_mode=style.get('linetypeMode',0)
            from .stroke import WEIGHTS
            weight=style.get('lineweightCode',29)
            if weight==29:weight=layer.get('flags',{}).get('lineweightCode',31)
            style['resolvedLineweightMm']=(WEIGHTS[weight]/100 if 0<=weight<len(WEIGHTS) else inherited_style.get('resolvedLineweightMm',.25) if weight==30 else .25)
            style['resolvedLinetypeHandle']=(layer.get('linetypeHandle') if lt_mode==0 else inherited_style.get('resolvedLinetypeHandle') if lt_mode==1 else style.get('linetypeHandle') if lt_mode==3 else None)
            g = entity.get('geometry')
            entry = {'occurrenceId':'/'.join([*path,h]),'entityHandle':h,'sourceSha256':source,'nativeType':entity['nativeType'],'instancePath':list(path),'effectiveLayerHandle':layer_id,'effectiveLayerSource':layer_source,'visible':bool(shown),'worldMatrix':list(parent),'style':style,'decodeStatus':entity.get('decodeStatus','error'),'drawIndex':len(result)}
            if len(result) >= limit:
                raise DwgError('Occurrence expansion exceeds limit')
            result.append(entry)
            if display_only:entry['displayOnly']=True
            if g and g['kind']=='LEADER' and g.get('arrowHead') and len(g.get('vertices',[]))>1:
                from .dim_overrides import read as read_overrides
                try:
                    dimension_overrides=read_overrides(entity.get('extendedData',[]))
                    dimstyle=database.get(entity.get('dimensionStyleHandle'),{})
                    display=dimstyle.get('displayStyle',{})
                    size=dimension_overrides.get(40,display.get('scale',0.))*dimension_overrides.get(41,display.get('arrowSize',0.))
                    arrow=dimension_overrides.get(341,dimstyle.get('leaderBlockHandle'))
                    arrow=format(arrow,'X') if isinstance(arrow,int) and arrow else arrow
                    definition=database.get(arrow,{})
                    if size>0 and definition.get('nativeType')=='BLOCK_HEADER' and 'basePoint' in definition:
                        a,b=g['vertices'][:2]
                        placement={'insertion':a,'normal':g.get('normal',[0,0,1]),'rotation':math.atan2(a[1]-b[1],a[0]-b[0]),'scale':[size]*3}
                        entry['leaderArrowExpanded']=True
                        visit(arrow,multiply(parent,insert_matrix(placement,definition['basePoint'])),
                              [*path,h+':arrow'],(layer_source,layer_id),style,shown,(*ancestors,identity),source,overrides,True)
                except DwgError:
                    pass
            if g and g['kind'] in ('DIMENSION_LINEAR','DIMENSION_ALIGNED'):
                definition=database.get(entity.get('dimensionBlockHandle'),{})
                if definition.get('nativeType')=='BLOCK_HEADER' and 'basePoint' in definition:
                    placement={'insertion':[*g.get('insertionOcs',[0.,0.]),g.get('elevation',0.)],
                               'normal':g.get('normal',[0.,0.,1.]),'rotation':g.get('blockRotation',0.),'scale':g.get('blockScale',[1.,1.,1.])}
                    entry['dimensionBlockExpanded']=True
                    visit(entity['dimensionBlockHandle'],multiply(parent,insert_matrix(placement,definition['basePoint'])),
                          [*path,h+':dimension'],(layer_source,layer_id),style,shown,(*ancestors,identity),source,overrides,True)
                continue
            if g and g['kind'] in ('INSERT','MINSERT'):
                if entity['nativeType']=='ACAD_TABLE':
                    definition=database.get(entity.get('blockHandle'),{})
                    if definition.get('nativeType')!='BLOCK_HEADER' or not definition.get('name','').startswith('*T'):
                        issues.append({'code':'TABLE_DISPLAY_BLOCK_UNAVAILABLE','handle':h})
                        continue
                    entry['tableBlockExpanded']=True
                attribute_delta=IDENTITY
                context=entity.get('annotationContext')
                if context:
                    placement={**g,**{k:context[k] for k in ('insertion','rotation','scale')}}
                    attribute_delta=multiply(insert_matrix(placement,[0.,0.,0.]),inverse(insert_matrix(g,[0.,0.,0.])))
                    g=placement
                definition = database.get(entity.get('blockHandle'),{})
                if 'basePoint' not in definition:
                    issues.append({'code':'BLOCK_BASE_POINT_UNAVAILABLE','handle':h})
                    continue
                rows,columns = g.get('rows',1),g.get('columns',1)
                if rows<1 or columns<1 or rows*columns>limit:
                    raise DwgError('Invalid INSERT array dimensions')
                for row in range(rows):
                    for col in range(columns):
                        tag = f'{h}[{row},{col}]' if rows*columns>1 else h
                        matrix = multiply(parent,insert_matrix(g,definition['basePoint'],row,col))
                        if row==0 and col==0:
                            entry['parentWorldMatrix']=list(parent)
                            entry['worldMatrix']=list(matrix)
                            entry['worldInsertion']=transform(matrix,definition['basePoint'])
                        entry.setdefault('insertInstances',[]).append({'row':row,'column':col,'worldMatrix':list(matrix)})
                        visit(entity['blockHandle'],matrix,[*path,tag],(layer_source,layer_id),style,shown,(*ancestors,identity),source,overrides,display_only or entity.get('displayOnly',False))
                # ATTRIB coordinates already live in the containing block's space.
                for ah in entity.get('attributeHandles',[]):
                    attribute = database.get(ah)
                    if attribute:
                        attribute_matrix=multiply(multiply(parent,attribute_delta),ocs(attribute.get('geometry',{}).get('normal',[0.,0.,1.])))
                        attribute_layer=attribute.get('layerHandle',layer_id);attribute_layer_source=source
                        if all_layers[source].get(attribute_layer,{}).get('name')=='0':attribute_layer_source,attribute_layer=layer_source,layer_id
                        attribute_record=all_layers[attribute_layer_source].get(attribute_layer,{})
                        attribute_style=dict(attribute.get('style',style));aci=attribute_style.get('aci',256)
                        if aci==256 and 'rgb' not in attribute_style:
                            col=attribute_record.get('color',{})
                            if col.get('colorMethod')==194:attribute_style['resolvedRgb']=col['rgb']
                            else:attribute_style['resolvedAci']=col.get('rgb',col.get('aci',7)) if col.get('colorMethod')==195 else col.get('aci',7)
                        elif aci==0 and 'rgb' not in attribute_style:attribute_style.update({k:v for k,v in style.items() if k in ('resolvedAci','resolvedRgb')})
                        else:attribute_style['resolvedAci']=aci
                        flags=attribute_record.get('flags',{})
                        if len(result)>=limit:raise DwgError('Occurrence expansion exceeds limit')
                        result.append({'occurrenceId':'/'.join([*path,h,ah]),'entityHandle':ah,'sourceSha256':source,'nativeType':attribute['nativeType'],'instancePath':[*path,h],'effectiveLayerHandle':attribute_layer,'effectiveLayerSource':attribute_layer_source,'visible':shown and not attribute.get('attributeFlags',0)&1 and not attribute.get('invisible') and not flags.get('off') and not flags.get('frozen'),'worldMatrix':list(attribute_matrix),'style':attribute_style,'decodeStatus':attribute.get('decodeStatus','error'),'drawIndex':len(result)})
            elif g:
                effective = multiply(parent,ocs(g.get('normal',[0.,0.,1.]))) if g.get('coordinateSpace')=='OCS' else parent
                entry['worldMatrix'] = list(effective)
                if g['kind']=='LINE':
                    entry['worldStart'],entry['worldEnd'] = transform(effective,g['start']),transform(effective,g['end'])
                    entry['length3d'] = math.dist(entry['worldStart'],entry['worldEnd'])
                elif 'insertion' in g:
                    entry['worldInsertion'] = transform(effective,g['insertion'])
                if entity['nativeType']=='ATTDEF':
                    if not path and not entity.get('attributeFlags',0)&2:
                        # An uninserted definition in model space displays its
                        # tag. Only definitions inside an INSERT are replaced by
                        # ATTRIB values (or their constant default).
                        entry['attributeDefinitionTag']=entity.get('tag','')
                    elif path and not entity.get('attributeFlags',0)&2:
                        entry['visible'] = False
    visit(root_block,IDENTITY,[],None,{},True,(),source_id,{})
    return result,issues
