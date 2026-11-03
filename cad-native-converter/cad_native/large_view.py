"""Bounded large drawing display: streamed occurrences, vector overview and detail tiles.
Original analytic entities remain in tile packets; no sampling or bbox replacement.
"""
from array import array
from collections import Counter
import gzip,json,math,struct,sys,tempfile,os
import time
from contextlib import nullcontext,ExitStack
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY,occurrences
from .reader import read_drawing
from .scene import PrimitiveCache,primitive,linetype_resources,extend_bounds,occurrence_geometry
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


def robust_origin(values):
    """Center the bulk of sampled coordinates, ignoring isolated outliers.

    A few non-renderable annotations can sit millions of units from the
    drawing. Using min/max for the packet origin makes every Float32 vertex
    carry that large offset and loses precision in small text and linework.
    Keep the origin near the central 96% of samples; rendered objects retain
    their exact WCS bounds and are still tiled independently.
    """
    if not values:return 0.
    count=len(values)
    low=values[min(count-1,int(count*.02))]
    high=values[min(count-1,int(count*.98))]
    return (low+high)*.5


def write_large(path,destination,progress=None,tile_limit=6000,tolerance=1.,tolerance_unit='drawing-unit',checkpoint=None):
    parse_started=time.perf_counter()
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
    cache=checkpoint.root/'native.json.gz' if checkpoint else None
    if checkpoint and checkpoint.has(cache):
        with gzip.open(cache,'rt',encoding='utf8') as stream:native=json.load(stream)
        if progress:progress('parsed',1,1)
    else:
        native=read_drawing(path,expand=False,compact=True,progress=progress)
        if checkpoint:
            with gzip.open(cache,'wt',encoding='utf8',compresslevel=6) as stream:json.dump(native,stream,ensure_ascii=False,separators=(',',':'),allow_nan=False)
            checkpoint.capture([cache],'parsed',1,1)
            if progress:progress('parsed',1,1)
    if tolerance_unit not in ('drawing-unit',native['units'].get('unit')):raise DwgError('UNIT_MISMATCH: tolerance must match drawing units')
    timings={'parseSeconds':round(time.perf_counter()-parse_started,3)}
    return write_native(native,destination,progress,tile_limit,tolerance,checkpoint,timings)


def write_native(native,destination,progress=None,tile_limit=6000,tolerance=1.,checkpoint=None,timings=None):
    started=time.perf_counter();timings=timings if timings is not None else {}
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
    source=native['source']['sha256'];database={o['handle']:o for o in native['objects']}
    linetypes=linetype_resources({source:database})
    layers=[{**l,'id':source+':'+l['handle']} for l in native['layers']];layer_ids={l['id'] for l in layers}
    default_layer=layers[0]['id'];counts=Counter();unsupported=Counter();rendered=0;hidden=0
    # Estimate a grid scale from source coordinates. Each tile records its actual
    # world bounds, including long edges, for exact viewport intersection.
    xs=[];ys=[];zs=[];sample_index=0
    def sample(entry):
        nonlocal sample_index
        from .geometry import transform
        sample_index+=1
        if not entry['visible'] or sample_index%8:return
        g=database[entry['entityHandle']].get('geometry') or {}
        p=g.get('center',g.get('insertion',g.get('start')))
        if p is None and g.get('vertices'):p=g['vertices'][0]
        if p and len(p)==3:
            w=transform(entry['worldMatrix'],p);xs.append(w[0]);ys.append(w[1]);zs.append(w[2])
    state_path=checkpoint.root/'work/state.json' if checkpoint else None
    state=json.loads(state_path.read_text(encoding='utf8')) if checkpoint and checkpoint.has(state_path) else None
    sampling_started=time.perf_counter()
    if not state:
        samples=Collector(sample);occurrences(database,source_id=source,collector=samples);samples.finish()
    timings['sampleSeconds']=round(time.perf_counter()-sampling_started,3)
    xs.sort();ys.sort();zs.sort()
    def span(values):return values[int(len(values)*.98)]-values[int(len(values)*.02)] if values else 1.
    step=max(span(xs)/12,span(ys)/12,1.)
    origin=[robust_origin(xs),robust_origin(ys),robust_origin(zs)]
    tiles={};cells={};objects=[];offset=0;bounds=None;serial=0
    processed=0;resume_at=0;graph=[]
    if state:
        step=state['step'];origin=state['origin'];tiles=state['tiles'];objects=state['objects'];offset=state['offset'];bounds=state['bounds'];serial=state['serial']
        cells={tuple(cell):tile for cell,tile in state['cells']};counts.update(state['counts']);unsupported.update(state['unsupported']);rendered=state['rendered'];hidden=state.get('hidden',0);resume_at=state['processed'];graph=state.get('graph',[]);timings.update(state.get('timings',{}))
    context=nullcontext(checkpoint.root/'work') if checkpoint else tempfile.TemporaryDirectory(prefix='cad-large-')
    with context as temporary,ExitStack() as handles:
        work=Path(temporary);work.mkdir(parents=True,exist_ok=True)
        binary=handles.enter_context((work/'overview.bin').open('ab' if state else 'wb'));streams={name:handles.enter_context((work/name).open('a',encoding='utf8')) for name in tiles};batches={};dirty_streams=set();primitive_cache=PrimitiveCache()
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
            nonlocal bounds,rendered,hidden,serial
            record=database[entry['entityHandle']];g=occurrence_geometry(record,entry);kind=record['nativeType']
            if kind in ('BLOCK','ENDBLK','SEQEND','INSERT','MINSERT'):return
            layer=entry['effectiveLayerSource']+':'+str(entry['effectiveLayerHandle'])
            if layer not in layer_ids:layer=default_layer
            counts[layer]+=1
            if not entry['visible']:
                hidden+=1
                return
            entity={'id':'e'+format(serial,'X'),'handle':record['handle'],'nativeType':kind,'decodeStatus':record['decodeStatus'],
                'sourceId':source,'instancePath':entry['instancePath'],'layerId':layer,'geometry':g,'matrix':entry['worldMatrix'],
                'visible':entry['visible'],'style':entry['style'],'textStyle':database.get(record.get('styleHandle'),{}),
                'dimensionBlockExpanded':entry.get('dimensionBlockExpanded',False),'leaderArrowExpanded':entry.get('leaderArrowExpanded',False),
                'displayOnly':record.get('displayOnly',False) or entry.get('displayOnly',False),'acisDisplay':record.get('acisDisplay')}
            serial+=1
            p=primitive_cache.get(entity,tolerance,static_snaps=False)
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
                tile='tile-'+format(len(tiles),'04d')+'.cadview';cells[cell]=tile;tiles[tile]={'count':0,'bounds':None,'name':tile};streams[tile]=handles.enter_context((work/tile).open('w',encoding='utf8'))
                if len(tiles)>2048:raise DwgError('LARGE_TILE_COUNT_LIMIT')
            tile=cells[cell];meta=tiles[tile];meta['count']+=1;meta['bounds']=extend_bounds(meta['bounds'],box)
            streams[tile].write(json.dumps(entity,ensure_ascii=False,separators=(',',':'))+'\n')
            dirty_streams.add(tile)
            rendered+=1;bounds=extend_bounds(bounds,box)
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
            if progress and not checkpoint and serial%25000==0:progress('display',serial,len(database))
        def save(complete=False):
            if not checkpoint:return
            from .checkpoint import atomic_json
            for key in list(batches):flush(key)
            binary.flush();os.fsync(binary.fileno())
            for name,stream in streams.items():
                stream.flush()
                if name in dirty_streams:os.fsync(stream.fileno())
            dirty_streams.clear()
            atomic_json(state_path,{'step':step,'origin':origin,'tiles':tiles,'cells':list(cells.items()),'objects':objects,'offset':offset,'bounds':bounds,'serial':serial,'counts':dict(counts),'unsupported':dict(unsupported),'rendered':rendered,'hidden':hidden,'processed':processed,'complete':complete,'graph':graph,'timings':timings})
            spool=[work/'overview.bin',*[work/name for name in streams]]
            checkpoint.capture([state_path,*spool],'writing' if complete else 'compiling',0 if complete else processed,len(tiles) if complete else None,append=spool)
        batch_size=max(100,min(100000,int(os.environ.get('CAD_CHECKPOINT_BATCH_ENTITIES','50000'))))
        def accept_boundary(entry):
            nonlocal processed
            processed+=1
            if processed<=resume_at:return
            accept(entry)
            if checkpoint and processed%batch_size==0:
                save()
                if progress:progress('display',processed,0)
        if state and state.get('complete'):
            processed=resume_at
        else:
            display_started=time.perf_counter()
            sink=Collector(accept_boundary);_,graph=occurrences(database,source_id=source,collector=sink);sink.finish()
            save(True)
            timings['displaySeconds']=round(time.perf_counter()-display_started,3)
        for stream in streams.values():stream.close()
        for key in list(batches):flush(key)
        binary.close()
        for l in layers:l['sourceEntityCount']=counts[l['id']]
        from .text_overview import TextOverview,read_manifest
        lettering=TextOverview(origin,layers,native['source'])
        tile_started=time.perf_counter()
        for index,(name,meta) in enumerate(tiles.items()):
            if checkpoint and checkpoint.has(destination/name):
                with (destination/name).open('rb') as packet:
                    stored=read_manifest(packet)
                    lettering.add_packet(stored)
                if progress:progress('tile',index+1,len(tiles))
                continue
            with (work/name).open(encoding='utf8') as stream:entities=[json.loads(line) for line in stream]
            scene={'source':{'name':native['source']['name'],'format':'DWG','largeDetailTile':name},'layers':layers,'entities':entities,
                'units':native['units'],'issues':graph,'linetypes':linetypes,'display':native.get('display',{})}
            write_view(scene,destination/name,tolerance=tolerance,compressed=True,static_snaps=False,lettering=lettering,
                       primitive_cache=primitive_cache,fixed_origin=origin,skip_metrics=True,compact_display_entities=True)
            if checkpoint:checkpoint.capture([destination/name],'writing',index+1,len(tiles))
            if progress:progress('tile',index+1,len(tiles))
        timings['tileSeconds']=round(time.perf_counter()-tile_started,3)
        metrics={'schemaVersion':'layer-metrics-0.1','units':native['units'],'layers':[{'layerId':l['id'],'name':l['name'],'sourceEntityCount':counts[l['id']],'complete':False,'totalLength3d':None} for l in layers],'unsupportedTypes':dict(unsupported),'complete':False}
        manifest={'schemaVersion':'threejsview-v1','profile':'large-vector-tiles-0.1','coordinates':{'origin':origin,'viewToWcs':list(IDENTITY)},
            'scene':{'source':{'sha256':source,'format':'DWG','name':native['source']['name'],'largeDisplay':True,'sourceEntityCount':sum(counts.values())},'layers':layers,'entities':[],'units':native['units']},
            'objects':objects,'texts':[],'fonts':[],'metrics':metrics,'snapData':{'entities':[]},
            'largeDisplay':{'tiles':list(tiles.values()),'bounds':bounds,'sourceOccurrences':processed,'sourceEntities':sum(counts.values()),'renderedOccurrences':rendered,'hiddenOccurrences':hidden,
                'policy':'Full vector overview, text/detail loaded by visible region. Locked display; native editing and export from a partially loaded viewport are blocked.'},'complete':False,'autocadComparisonVerified':False}
        text_started=time.perf_counter();lettering.write(destination/'text-overview.cadview')
        timings['textOverviewSeconds']=round(time.perf_counter()-text_started,3)
        manifest['largeDisplay']['textOverlay']='text-overview.cadview'
        manifest['largeDisplay']['policy']='Persistent vector text independent of geometry detail residency. Locked display.'
        timings['primitiveCache']={'hits':primitive_cache.hits,'misses':primitive_cache.misses,'entries':len(primitive_cache.items),'vertices':primitive_cache.vertices}
        manifest['largeDisplay']['performance']=timings
        package_started=time.perf_counter()
        metadata=json.dumps(manifest,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode();size=12+(len(metadata)+3)//4*4+offset
        if len(metadata)>96*1024*1024 or size>512*1024*1024:raise DwgError('LARGE_OVERVIEW_EXPANSION_LIMIT')
        with (destination/'view.cadview').open('wb') as target:
            target.write(b'CADVIEWZ'+struct.pack('<I',size))
            with gzip.GzipFile(fileobj=target,mode='wb',mtime=0,compresslevel=3) as zipped:
                zipped.write(b'CADVIEW1'+struct.pack('<I',len(metadata))+metadata+bytes((-len(metadata))%4))
                with (work/'overview.bin').open('rb') as raw:
                    while block:=raw.read(1024*1024):zipped.write(block)
        if (destination/'view.cadview').stat().st_size>128*1024*1024:raise DwgError('LARGE_OVERVIEW_COMPRESSED_LIMIT')
        timings['packageSeconds']=round(time.perf_counter()-package_started,3)
        timings['totalSeconds']=round(timings.get('parseSeconds',0.)+time.perf_counter()-started,3)
    return manifest
