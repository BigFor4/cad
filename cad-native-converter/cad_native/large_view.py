"""Bounded large drawing display: streamed occurrences, vector overview and detail tiles.
Original analytic entities remain in tile packets; no sampling or bbox replacement.
"""
from array import array
from collections import Counter
import gzip,json,math,struct,sys,tempfile
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY,occurrences
from .reader import read_drawing
from .scene import primitive
from .svg import color
from .view import write_view

class Collector:
    def __init__(self,callback):self.callback=callback;self.pending=None;self.count=0
    def __len__(self):return self.count
    def append(self,value):
        if self.pending is not None:self.callback(self.pending)
        self.pending=value;self.count+=1
    def finish(self):
        if self.pending is not None:self.callback(self.pending);self.pending=None


def write_large(path,destination,progress=None,tile_limit=6000,tolerance=1.,tolerance_unit='drawing-unit'):
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
    native=read_drawing(path,expand=False,compact=True,progress=progress)
    if tolerance_unit not in ('drawing-unit',native['units'].get('unit')):raise DwgError('UNIT_MISMATCH: tolerance must match drawing units')
    return write_native(native,destination,progress,tile_limit,tolerance)


def write_native(native,destination,progress=None,tile_limit=6000,tolerance=1.):
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
    source=native['source']['sha256'];database={o['handle']:o for o in native['objects']}
    layers=[{**l,'id':source+':'+l['handle']} for l in native['layers']];layer_ids={l['id'] for l in layers}
    default_layer=layers[0]['id'];counts=Counter();unsupported=Counter();rendered=0
    # Estimate a grid scale from source coordinates. Each tile records its actual
    # world bounds, including long edges, for exact viewport intersection.
    xs=[];ys=[];sample_index=0
    def sample(entry):
        nonlocal sample_index
        from .geometry import transform
        sample_index+=1
        if not entry['visible'] or sample_index%8:return
        g=database[entry['entityHandle']].get('geometry') or {}
        p=g.get('center',g.get('insertion',g.get('start')))
        if p is None and g.get('vertices'):p=g['vertices'][0]
        if p and len(p)==3:
            w=transform(entry['worldMatrix'],p);xs.append(w[0]);ys.append(w[1])
    samples=Collector(sample);occurrences(database,source_id=source,collector=samples);samples.finish()
    xs.sort();ys.sort()
    def span(values):return values[int(len(values)*.98)]-values[int(len(values)*.02)] if values else 1.
    step=max(span(xs)/12,span(ys)/12,1.)
    origin=[(min(xs)+max(xs))/2 if xs else 0.,(min(ys)+max(ys))/2 if ys else 0.,0.]
    tiles={};cells={};objects=[];offset=0;bounds=None;serial=0
    def extend_bounds(box,points):
        for p in points:
            if box is None:box=[list(p),list(p)]
            else:
                for k in range(3):box[0][k]=min(box[0][k],p[k]);box[1][k]=max(box[1][k],p[k])
        return box
    with tempfile.TemporaryDirectory(prefix='cad-large-') as temporary:
        work=Path(temporary);binary=(work/'overview.bin').open('wb');streams={};batches={}
        def flush(key):
            nonlocal offset
            values,colors=batches.pop(key);tile,layer,kind=key
            if not values:return
            if sys.byteorder!='little':values.byteswap()
            raw=values.tobytes();descriptor={'offset':offset,'length':len(values),'type':'Float32Array','itemSize':3};binary.write(raw);offset+=len(raw)
            rgb={'offset':offset,'length':len(colors),'type':'Uint8Array','itemSize':3};binary.write(colors);offset+=len(colors)
            padding=(-offset)%4;binary.write(bytes(padding));offset+=padding
            objects.append({'id':'overview:'+str(len(objects)),'entityId':'overview:'+str(len(objects)),'tileId':tile,
                'layerId':layer,'kind':kind,'visible':True,'positions':descriptor,'colors':rgb,'style':{'rgb':0xffffff},'role':'overview'})
        def accept(entry):
            nonlocal bounds,rendered,serial
            record=database[entry['entityHandle']];g=record.get('geometry');kind=record['nativeType']
            if kind in ('BLOCK','ENDBLK','SEQEND','INSERT','MINSERT'):return
            layer=entry['effectiveLayerSource']+':'+str(entry['effectiveLayerHandle'])
            if layer not in layer_ids:layer=default_layer
            counts[layer]+=1
            entity={'id':'e'+format(serial,'X'),'handle':record['handle'],'nativeType':kind,'decodeStatus':record['decodeStatus'],
                'instancePath':entry['instancePath'],'layerId':layer,'geometry':g,'matrix':entry['worldMatrix'],
                'visible':entry['visible'],'style':entry['style'],'textStyle':database.get(record.get('styleHandle'),{}),
                'dimensionBlockExpanded':entry.get('dimensionBlockExpanded',False),'leaderArrowExpanded':entry.get('leaderArrowExpanded',False),
                'displayOnly':record.get('displayOnly',False),'acisDisplay':record.get('acisDisplay')}
            serial+=1
            p=primitive(entity,tolerance)
            if p['status']=='unsupported':unsupported[kind]+=1
            points=[v for path in p['paths']+p['fills'] for v in path]
            if p.get('displayMesh'):points.extend(p['displayMesh']['vertices'])
            if not points and p.get('text'):
                from .text_layout import text_matrix
                from .geometry import transform
                points=[transform(text_matrix(entity),[0.,0.,0.])]
            if not points:return
            box=extend_bounds(None,points);anchor=box[0];cell=(math.floor(anchor[0]/step),math.floor(anchor[1]/step))
            if cell not in cells or tiles[cells[cell]]['count']>=tile_limit:
                tile='tile-'+format(len(tiles),'04d')+'.cadview';cells[cell]=tile;tiles[tile]={'count':0,'bounds':None,'name':tile};streams[tile]=(work/tile).open('w',encoding='utf8')
                if len(tiles)>2048:raise DwgError('LARGE_TILE_COUNT_LIMIT')
            tile=cells[cell];meta=tiles[tile];meta['count']+=1;meta['bounds']=extend_bounds(meta['bounds'],points)
            streams[tile].write(json.dumps(entity,ensure_ascii=False,separators=(',',':'))+'\n')
            if not entry['visible']:return
            rendered+=1;bounds=extend_bounds(bounds,points)
            rgb=bytes.fromhex(color(entry['style'],False).lstrip('#'))
            fills=list(p['fills'])
            if p.get('displayMesh'):
                mesh=p['displayMesh'];fills.extend([[mesh['vertices'][j] for j in mesh['indices'][i:i+3]] for i in range(0,len(mesh['indices']),3)])
            for draw_kind,paths in [('LineSegments',p['paths']),('Triangles',fills)]:
                key=(tile,layer,draw_kind)
                if key not in batches:batches[key]=(array('f'),bytearray())
                values,colors=batches[key]
                for path in paths:
                    vertices=[v for a,b in zip(path,path[1:]) for v in (a,b)] if draw_kind=='LineSegments' else [v for i in range(1,len(path)-1) for v in (path[0],path[i],path[i+1])]
                    for v in vertices:values.extend(v[k]-origin[k] for k in range(3));colors.extend(rgb)
                if len(values)>=300000:flush(key)
            # Bound pending overview buffers independently of total source size.
            if serial%1024==0 and sum(len(a) for a,_ in batches.values())>3000000:
                for key in list(batches):flush(key)
            if progress and serial%25000==0:progress('display',serial,len(database))
        sink=Collector(accept);_,graph=occurrences(database,source_id=source,collector=sink);sink.finish()
        for stream in streams.values():stream.close()
        for key in list(batches):flush(key)
        binary.close()
        for l in layers:l['sourceEntityCount']=counts[l['id']]
        for index,(name,meta) in enumerate(tiles.items()):
            with (work/name).open(encoding='utf8') as stream:entities=[json.loads(line) for line in stream]
            scene={'source':{'name':native['source']['name'],'format':'DWG','largeDetailTile':name},'layers':layers,'entities':entities,
                'units':native['units'],'issues':graph,'linetypes':[],'display':native.get('display',{})}
            write_view(scene,destination/name,tolerance=tolerance,compressed=True,static_snaps=False)
            if progress:progress('tile',index+1,len(tiles))
        metrics={'schemaVersion':'layer-metrics-0.1','units':native['units'],'layers':[{'layerId':l['id'],'name':l['name'],'sourceEntityCount':counts[l['id']],'complete':False,'totalLength3d':None} for l in layers],'unsupportedTypes':dict(unsupported),'complete':False}
        manifest={'schemaVersion':'threejsview-v1','profile':'large-vector-tiles-0.1','coordinates':{'origin':origin,'viewToWcs':list(IDENTITY)},
            'scene':{'source':{'sha256':source,'format':'DWG','name':native['source']['name'],'largeDisplay':True,'sourceEntityCount':sum(counts.values())},'layers':layers,'entities':[],'units':native['units']},
            'objects':objects,'texts':[],'fonts':[],'metrics':metrics,'snapData':{'entities':[]},
            'largeDisplay':{'tiles':list(tiles.values()),'bounds':bounds,'sourceOccurrences':len(sink),'sourceEntities':sum(counts.values()),'renderedOccurrences':rendered,
                'policy':'Full vector overview, text/detail loaded by visible region. Locked display; native editing and export from a partially loaded viewport are blocked.'},'complete':False,'autocadComparisonVerified':False}
        metadata=json.dumps(manifest,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode();size=12+(len(metadata)+3)//4*4+offset
        if len(metadata)>96*1024*1024 or size>512*1024*1024:raise DwgError('LARGE_OVERVIEW_EXPANSION_LIMIT')
        with (destination/'view.cadview').open('wb') as target:
            target.write(b'CADVIEWZ'+struct.pack('<I',size))
            with gzip.GzipFile(fileobj=target,mode='wb',mtime=0) as zipped:
                zipped.write(b'CADVIEW1'+struct.pack('<I',len(metadata))+metadata+bytes((-len(metadata))%4))
                with (work/'overview.bin').open('rb') as raw:
                    while block:=raw.read(1024*1024):zipped.write(block)
        if (destination/'view.cadview').stat().st_size>128*1024*1024:raise DwgError('LARGE_OVERVIEW_COMPRESSED_LIMIT')
    return manifest
