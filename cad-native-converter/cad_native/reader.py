"""Read-only native analysis with explicit coverage; no conversion fallback."""

from collections import Counter
import hashlib
from pathlib import Path,PureWindowsPath
import time
from .binary import DwgError
from .container import Container
from .r21container import R21Container
from .objects import ObjectFrame, classes, handle_map
from .decode import decode
from .geometry import occurrences
from .display_header import read as read_display_header


BUILD = 'original-python-reader-0.1'


def _read_native(path, max_input=128*1024*1024, progress=None, compact=False):
    started = time.perf_counter()
    path = Path(path).resolve()
    if path.stat().st_size > max_input:
        raise DwgError('INPUT_LIMIT_EXCEEDED')
    data = path.read_bytes()
    if len(data)>max_input:raise DwgError('INPUT_LIMIT_EXCEEDED during read')
    container = R21Container(data) if data[:6]==b'AC1021' else Container(data)
    # Verify every declared nonempty section, not just those used for geometry.
    section_names = [name for name in container.sections if name]
    for section_index, name in enumerate(section_names, 1):
        container.read(name)
        if progress:progress('section',section_index,len(section_names))
    catalogue = classes(container)
    mapped = handle_map(container)
    if len(mapped)>1000000:
        raise DwgError('Object inventory exceeds resource budget')
    payload = container.read('AcDb:AcDbObjects')
    objects, errors = {}, []
    styles={}
    for index,(handle, offset) in enumerate(mapped.items(),1):
        frame = ObjectFrame(payload,offset,handle,catalogue,version=container.version)
        try:
            record = decode(frame,container.version=='AC1032')
        except DwgError as error:
            record = frame.metadata()
            record.update(decodeStatus='error',error=str(error))
            errors.append({'handle':record['handle'],'type':frame.type,'message':str(error)})
        if compact:
            record={k:v for k,v in record.items() if k not in ('sourceOffset','sourceSize','isEntity','remainingDataBits','remainingStringBits','remainingHandleBits') and (k!='extendedData' or v)}
            if record.get('style'):
                key=tuple(sorted(record['style'].items()))
                record['style']=styles.setdefault(key,record['style'])
        else:record['rawPayloadSha256'] = hashlib.sha256(frame.data).hexdigest()
        objects[record['handle']] = record
        if progress and index%25000==0:progress('objects',index,len(mapped))
    for record in objects.values():
        if record['nativeType']=='POLYLINE_2D' and record.get('geometry'):
            vertices=[objects.get(h,{}) for h in record.get('vertexHandles',[])]
            if all(v.get('decodeStatus')=='decoded' and v.get('geometry',{}).get('kind')=='VERTEX_2D' for v in vertices):
                g=record['geometry']
                g.update(vertices=[[v['geometry']['point'][0],v['geometry']['point'][1],g['elevation']] for v in vertices],bulges=[v['geometry']['bulge'] for v in vertices],closed=bool(g['flags']&1),geometryAssemblyStatus='complete')
            else:
                record['geometry']['geometryAssemblyStatus']='partial'
    from .wipeout import bind as bind_wipeouts
    bind_wipeouts(objects)
    from .annotation import bind
    annotation_scale=bind(objects)
    expanded, graph_issues = [],[]
    status = Counter(item['decodeStatus'] for item in objects.values())
    types = Counter(item['nativeType'] for item in objects.values())
    active_unsupported = Counter(row['nativeType'] for row in expanded if row['decodeStatus']!='decoded')
    report = {
        'schemaVersion':'reader-0.1','engineBuild':BUILD,
        'source':{'name':path.name,'path':str(path),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'dwgVersion':container.version},
        'summary':{'objectsTotal':len(mapped),'objectsDecoded':status['decoded'],'objectsPartial':status['partial'],'objectsUnsupported':status['unsupported'],'objectsError':status['error'],'layers':types['LAYER'],'blockDefinitions':types['BLOCK_HEADER'],'inserts':types['INSERT']+types['MINSERT'],'groups':types['GROUP'],'occurrences':len(expanded),'types':dict(types),'activeUnsupportedTypes':dict(active_unsupported),'complete':False,'autocadComparisonVerified':False},
        'integrity':{'verifiedChecksums':len(container.integrity)+len(mapped),'containerChecks':container.integrity,'objectCrcsVerified':len(mapped)},
        'coordinateConvention':{'matrixStorage':'row-major','vectors':'column','angles':'radians','modelAxes':'WCS XYZ; SVG top view uses Y inversion only'},
        'units':{'status':'header-not-decoded','unit':'drawing-unit','note':'Block insertUnits are retained per block; not assumed to equal drawing INSUNITS.'},
        'sections':list(container.sections.values()),'classes':list(catalogue.values()),
        'layers':[v for v in objects.values() if v['nativeType']=='LAYER'],
        'blockDefinitions':[v for v in objects.values() if v['nativeType']=='BLOCK_HEADER'],
        'groups':[v for v in objects.values() if v['nativeType']=='GROUP'],
        'objects':list(objects.values()),'occurrences':expanded,
        'errors':errors,'graphIssues':graph_issues,
        'limitations':['Read-only implementation: DWG writer is not implemented; the HTTP adapter exposes partial reads only.','Unimplemented native objects are inventoried, not silently converted.','SVG preview is partial and has approximate text/font/style rendering.','No comparison against AutoCAD OPEN/AUDIT or an independent native oracle has been performed.'],
        'elapsedSeconds':round(time.perf_counter()-started,3)
    }
    try:
        report['display']=read_display_header(container)
    except DwgError as error:
        report['display']={'status':'unavailable','reason':str(error)}
    if 'insertUnits' in report['display']:
        # Header INSUNITS (block auto-scaling units) only; coordinates stay unit-less drawing units.
        report['units']['insertUnits']=report['display'].pop('insertUnits')
    report['display']['annotationScale']=annotation_scale
    return report


def read_drawing(path, expand=True, max_input=128*1024*1024, progress=None, resource_root=None, cache=None, compact=False):
    """Read the source and authorized local XREF files; never fetch remote URLs."""
    started=time.perf_counter()
    path=Path(path).resolve()
    root=Path(resource_root).resolve() if resource_root else path.parent
    if not path.is_relative_to(root):
        raise DwgError('Input is outside the explicitly bounded resource root')
    cache={} if cache is None else cache
    if path not in cache:
        cache[path]=_read_native(path,max_input,progress,compact)
    result=dict(cache[path]);result['summary']=dict(result['summary'])
    main_id=result['source']['sha256']
    loaded={main_id:result};bindings={};issues=[];loading=set();resolutions={}
    index={}
    for candidate in root.rglob('*.dwg'):
        resolved=candidate.resolve()
        if resolved.is_relative_to(root):index.setdefault(candidate.name.casefold(),[]).append(resolved)

    def dependencies(document,source_path,depth):
        source_id=document['source']['sha256']
        if source_id in loading or depth>32:
            issues.append({'code':'XREF_DEPENDENCY_CYCLE_OR_DEPTH','source':source_id})
            return
        loading.add(source_id)
        for block in document['blockDefinitions']:
            if not block.get('isXref'):
                continue
            name=block.get('xrefPath','').replace('\\','/')
            remote_or_absolute=bool(PureWindowsPath(name).drive) or name.startswith('//') or '://' in name
            candidate=None if remote_or_absolute else (source_path.parent/name).resolve()
            method='relative-path'
            if not name or candidate is None or not candidate.is_relative_to(root) or not candidate.is_file():
                matches=index.get(name.rsplit('/',1)[-1].casefold(),[])
                if len(matches)!=1:
                    issues.append({'code':'XREF_FILE_MISSING_OR_AMBIGUOUS','source':source_id,'handle':block['handle'],'path':name})
                    continue
                candidate=matches[0];method='unique-basename-within-resource-root'
            try:
                if candidate not in cache:cache[candidate]=_read_native(candidate,max_input,progress)
            except (DwgError,OSError,UnicodeError) as error:
                issues.append({'code':'XREF_READ_FAILED','source':source_id,'path':name,'message':str(error)})
                continue
            child=cache[candidate];child_id=child['source']['sha256']
            bindings[(source_id,block['handle'])]=child_id
            if child_id not in loaded:
                loaded[child_id]=child
                dependencies(child,candidate,depth+1)
            if child_id in loading:
                issues.append({'code':'XREF_DEPENDENCY_CYCLE','source':source_id,'target':child_id})
            resolutions.setdefault(source_id,[]).append({'blockHandle':block['handle'],'sourceSha256':child_id,'path':str(candidate),'method':method})
        loading.remove(source_id)

    if expand:
        dependencies(result,path,0)
        external={'drawings':{key:{v['handle']:v for v in doc['objects']} for key,doc in loaded.items() if key!=main_id},'bindings':bindings}
        expanded,graph_issues=occurrences({v['handle']:v for v in result['objects']},external=external,source_id=main_id)
        result['occurrences']=expanded
        result['graphIssues']=[*issues,*graph_issues]
        result['summary']['occurrences']=len(expanded)
        result['summary']['activeUnsupportedTypes']=dict(Counter(row['nativeType'] for row in expanded if row['decodeStatus']!='decoded'))
    result['xrefResolution']=resolutions.get(main_id,[])
    result['xrefDrawings']=[{**doc,'xrefResolution':resolutions.get(key,[])} for key,doc in loaded.items() if key!=main_id]
    result['elapsedSeconds']=round(time.perf_counter()-started,3)
    return result
