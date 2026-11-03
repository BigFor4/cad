"""Single formatForm -> formatTo dispatch. No format aliases or external fallback."""
import hashlib
import json
import math
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY
from . import dxf
from .reader import read_drawing
from .scene import from_drawing,analyze
from .svg import preview
from .view import read_snapshot,write_view,strict_json

FORMATS=('DWG','DXF','DWF','DWFx','SVG','PDF','THREEJSVIEW')
READERS=('DWG','DXF','THREEJSVIEW','SVG','PDF','DWF')
WRITERS=('SVG','DXF','THREEJSVIEW','PDF','DWG')
TILED_OCCURRENCES=120000


def request_signature(request):
    dwg_options={'profile':'native-dwg-source-copy-v1'} if request['formatForm']=='DWG' else {'profile':'ac1032-edited-scene-geometry-v1','version':'AC1032'}
    defaults={'DWG':dwg_options,'SVG':{'profile':'static-2d-subset','paper':True},'DXF':{'profile':'ascii-ac1024-geometry-subset','version':'AC1024'},
        'PDF':{'profile':'vector-pdf-2d-subset'},'THREEJSVIEW':{'profile':'diagnostic-analytic-0.1'}}
    options={'curveTolerance':{'value':1.,'unit':'drawing-unit'},**defaults.get(request['formatTo'],{}),**request.get('targetOptions',{})}
    normalized={**request,'mode':request.get('mode','geometry'),'targetOptions':options}
    def numbers(value):
        if type(value)==float and value.is_integer():return int(value)
        if isinstance(value,dict):return {k:numbers(v) for k,v in value.items()}
        if isinstance(value,list):return [numbers(v) for v in value]
        return value
    return hashlib.sha256(json.dumps(numbers(normalized),sort_keys=True,separators=(',',':')).encode()).hexdigest()


class ConversionError(DwgError):
    def __init__(self,code,message,status=422):
        super().__init__(message);self.code,self.status=code,status


def file_sha256(path):
    digest=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b''):
            digest.update(chunk)
    return digest.hexdigest()


def validate_request(request):
    if not isinstance(request,dict) or set(request)-{'sourceVersionId','formatForm','formatTo','mode','targetOptions'}:
        raise ConversionError('INVALID_FORMAT_PAIR','Only sourceVersionId, formatForm, formatTo, mode and targetOptions are accepted',400)
    if not isinstance(request.get('sourceVersionId'),str):raise ConversionError('INVALID_FORMAT_PAIR','sourceVersionId is required',400)
    if request.get('formatForm') not in FORMATS or request.get('formatTo') not in FORMATS:
        raise ConversionError('INVALID_FORMAT_PAIR','One exact formatForm and formatTo key are required',400)
    mode=request.get('mode','geometry')
    if mode not in ('geometry','presentation','strict-native'):raise ConversionError('INVALID_OPTIONS','Invalid mode',400)
    options=request.get('targetOptions',{})
    if not isinstance(options,dict) or set(options)-{'curveTolerance','paper','version','profile'}:raise ConversionError('INVALID_TARGET_OPTIONS','Unknown target option',400)
    allowed={'DWG':{'profile','version','curveTolerance'},'SVG':{'curveTolerance','paper','profile'},'DXF':{'curveTolerance','version','profile'},'THREEJSVIEW':{'curveTolerance','profile'},'PDF':{'curveTolerance','profile'}}
    if request['formatTo'] in allowed and set(options)-allowed[request['formatTo']]:raise ConversionError('INVALID_TARGET_OPTIONS','Option belongs to another target format',400)
    if type(options.get('paper',True))!=bool:raise ConversionError('INVALID_TARGET_OPTIONS','paper must be boolean',400)
    tolerance=options.get('curveTolerance',{'value':1.,'unit':'drawing-unit'})
    if not isinstance(tolerance,dict) or set(tolerance)!={'value','unit'} or type(tolerance.get('value')) not in (int,float) or not math.isfinite(tolerance['value']) or tolerance['value']<=0 or not isinstance(tolerance['unit'],str):raise ConversionError('INVALID_TARGET_OPTIONS','curveTolerance requires a positive value and unit',400)
    if request['formatTo']=='DXF' and options.get('version','AC1024')!='AC1024':raise ConversionError('UNSUPPORTED_CONVERSION','Only ASCII AC1024 DXF output is implemented')
    source_copy=request['formatForm']=='DWG' and options.get('profile','native-dwg-source-copy-v1')=='native-dwg-source-copy-v1'
    if request['formatTo']=='DWG' and not source_copy and options.get('version','AC1032')!='AC1032':
        raise ConversionError('UNSUPPORTED_DWG_VERSION','Edited scene DWG writer supports AC1032 only')
    profiles={'DWG':'native-dwg-source-copy-v1' if source_copy else 'ac1032-edited-scene-geometry-v1','SVG':'static-2d-subset','DXF':'ascii-ac1024-geometry-subset','THREEJSVIEW':'diagnostic-analytic-0.1','PDF':'vector-pdf-2d-subset'}
    if 'profile' in options and options['profile']!=profiles.get(request['formatTo']):raise ConversionError('UNSUPPORTED_CONVERSION','Target profile not implemented')
    return request


def preflight(request):
    validate_request(request)
    identity_dwg=request['formatForm']=='DWG' and request['formatTo']=='DWG' and request.get('targetOptions',{}).get('profile','native-dwg-source-copy-v1')=='native-dwg-source-copy-v1'
    possible=identity_dwg or (request['formatForm'] in READERS and request['formatTo'] in WRITERS)
    if request.get('mode')=='strict-native' and not identity_dwg:raise ConversionError('STRICT_EXPORT_BLOCKED','Independent native preservation is not proven; strict export is blocked')
    if not possible:raise ConversionError('UNSUPPORTED_CONVERSION','This reader/writer pair is not implemented; no fallback will run')
    if identity_dwg:
        return {'ready':True,'formatForm':'DWG','formatTo':'DWG','complete':True,'autocadComparisonVerified':False,
                'profile':'native-dwg-source-copy-v1','warnings':['Exports the immutable original DWG byte-for-byte. Viewport/model edits are not serialized.']}
    if request['formatTo']=='DWG':
        return {'ready':True,'formatForm':request['formatForm'],'formatTo':'DWG','complete':False,
                'autocadComparisonVerified':False,'profile':'ac1032-edited-scene-geometry-v1',
                'warnings':['Exports edited model-space geometry to AC1032. Blocks are expanded. Original paper layouts and custom CAD objects are not retained. Independent AutoCAD OPEN/AUDIT verification is pending.']}
    return {'ready':True,'formatForm':request['formatForm'],'formatTo':request['formatTo'],
            'complete':False,'autocadComparisonVerified':False,
            'warnings':['Geometry subset only. Preflight is a routing check; content issues can still fail the job.']}


def sniff(path):
    with Path(path).open('rb') as stream:prefix=stream.read(4096)
    if prefix.startswith(b'AC10'):return 'DWG'
    if prefix.startswith(b'%PDF-'):return 'PDF'
    if prefix.startswith(b'(DWF '):return 'DWF'
    if prefix.startswith(b'PK'):
        import zipfile
        try:
            with zipfile.ZipFile(path) as package:
                info=package.getinfo('[Content_Types].xml')
                if info.file_size<=1024*1024 and info.compress_size<=1024*1024:
                    types=package.read(info)
                    if b'fixeddocumentsequence' in types.lower() and b'xps' in types.lower():return 'DWFx'
        except (KeyError,zipfile.BadZipFile):pass
    if prefix.startswith((b'CADVIEW1',b'CADVIEWZ')):return 'THREEJSVIEW'
    stripped=prefix.lstrip()
    if stripped.startswith(b'{'):
        try:
            doc=strict_json(Path(path).read_bytes())
            if doc.get('schemaVersion') in ('threejsview-v1','threejsview-snapshot-v1','cad-large-edit-snapshot-v1'):return 'THREEJSVIEW'
        except (ValueError,UnicodeError,AttributeError,DwgError):pass
    if b'<svg' in prefix:return 'SVG'
    if prefix.startswith(b'AutoCAD Binary DXF') or b'SECTION' in prefix and (b'HEADER' in prefix or b'ENTITIES' in prefix):return 'DXF'
    return None


def scene_report(scene):
    source={'sha256':'scene','name':scene.get('source',{}).get('name','source')}
    layers=[{**v,'handle':v['id']} for v in scene['layers']]
    objects=[];occurrences=[]
    for entity in scene['entities']:
        handle=entity['id'];style_handle='style:'+handle
        objects.extend([{'handle':handle,'nativeType':entity.get('nativeType','unknown'),'geometry':entity.get('geometry'),
                         'decodeStatus':entity.get('decodeStatus','decoded'),'styleHandle':style_handle},
                        {'handle':style_handle,**entity.get('textStyle',{})}])
        occurrences.append({'entityHandle':handle,'sourceSha256':'scene','occurrenceId':handle,
            'visible':entity.get('visible',True),'worldMatrix':entity.get('matrix',list(IDENTITY)),
            'effectiveLayerHandle':entity['layerId'],'effectiveLayerSource':'scene','style':entity.get('style',{})})
    return {'source':source,'engineBuild':'original-scene-0.2','objects':objects,'layers':layers,'occurrences':occurrences,
            'limitations':['Geometry subset; clipping, complex text shaping and several entity families remain unsupported.']}


def convert(path,request,out,expected_sha256=None,progress=None,checkpoint=None,base_drawing=None):
    preflight(request);actual=sniff(path)
    if actual!=request['formatForm']:raise ConversionError('SOURCE_FORMAT_MISMATCH','Declared source does not match validated input')
    digest=file_sha256(path)
    if expected_sha256 is not None and digest!=expected_sha256:raise ConversionError('SOURCE_HASH_MISMATCH','Immutable source changed since job acceptance')
    if checkpoint and checkpoint.index.get('phase')=='publishing' and checkpoint.has(Path(out)/'report.json'):
        return json.loads((Path(out)/'report.json').read_text(encoding='utf8'))
    if actual=='DWG' and request['formatTo']=='DWG' and request.get('targetOptions',{}).get('profile','native-dwg-source-copy-v1')=='native-dwg-source-copy-v1':
        destination=Path(out);destination.mkdir(parents=True,exist_ok=True)
        filename='output.dwg';target=destination/filename
        if progress:progress('writing',0,1)
        import shutil
        shutil.copyfile(path,target)
        output_hash=file_sha256(target)
        if output_hash!=digest or sniff(target)!='DWG':
            target.unlink(missing_ok=True)
            raise ConversionError('DWG_PASSTHROUGH_VERIFY_FAILED','Copied DWG did not match the immutable source')
        if progress:progress('writing',1,1)
        metrics={'sourceBytes':Path(path).stat().st_size,'outputBytes':target.stat().st_size}
        report={'formatForm':'DWG','formatTo':'DWG','sourceSha256':digest,'complete':True,
            'autocadComparisonVerified':False,'issues':[], 'metrics':metrics,
            'export':{'profile':'native-dwg-source-copy-v1','method':'byte-for-byte source copy',
                'sourcePreserved':True,'outputSha256':output_hash,'viewportEditsIncluded':False,
                'entityCoverage':'all source bytes preserved without decoding or rewriting'},'artifact':filename}
        (destination/'report.json').write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2)+'\n',encoding='utf-8')
        (destination/'metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,allow_nan=False,indent=2)+'\n',encoding='utf-8')
        return report
    native=None
    if progress:progress('reading',0,0)
    from .checkpoint import large_input_threshold
    def tiled_view():
        from .large_view import write_large
        setting=request.get('targetOptions',{}).get('curveTolerance',{'value':1.,'unit':'drawing-unit'})
        destination=Path(out);view=write_large(path,destination,progress=progress,tolerance=setting['value'],tolerance_unit=setting['unit'],checkpoint=checkpoint)
        report={'formatForm':actual,'formatTo':'THREEJSVIEW','sourceSha256':digest,'complete':False,'autocadComparisonVerified':False,
            'issues':[{'code':'LARGE_VECTOR_TILED_DISPLAY','message':view['largeDisplay']['policy']}], 'metrics':view['metrics'],
            'export':{'profile':view['profile'],'renderObjects':len(view['objects']),'tiles':len(view['largeDisplay']['tiles']),
                'curveTolerance':setting,
                'sourceOccurrences':view['largeDisplay']['sourceOccurrences'],'sourceEntities':view['largeDisplay']['sourceEntities'],
                'performance':view['largeDisplay'].get('performance',{})},'artifact':'view.cadview'}
        for name,value in [('report.json',report),('metrics.json',view['metrics'])]:
            (destination/name).write_text(json.dumps(value,ensure_ascii=False,allow_nan=False)+'\n',encoding='utf8')
        return report
    tiled_target=actual=='DWG' and request['formatTo']=='THREEJSVIEW'
    if tiled_target and Path(path).stat().st_size>large_input_threshold():return tiled_view()
    cached_scene=checkpoint.root/'work/scene.json.gz' if checkpoint else None
    if cached_scene and checkpoint.has(cached_scene):
        import gzip
        with gzip.open(cached_scene,'rt',encoding='utf8') as stream:scene=json.load(stream)
    elif actual=='DWG':native=read_drawing(path,progress=progress);scene=from_drawing(native)
    elif actual=='DXF':scene=dxf.read(path)
    elif actual=='SVG':
        from .svg_input import read
        scene=read(path)
    elif actual=='PDF':
        from .pdf_input import read
        scene=read(path)
    elif actual=='DWF':
        from .dwf_input import read
        scene=read(path)
    else:
        with Path(path).open('rb') as stream:is_json=stream.read(1)==b'{'
        doc=strict_json(Path(path).read_bytes()) if is_json else {}
        if doc.get('schemaVersion')=='cad-large-edit-snapshot-v1':
            from .large_edits import read as read_large_edits
            scene=read_large_edits(path,base_drawing,progress)
        else:scene=read_snapshot(path)
    # Small files can expand to hundreds of thousands of block occurrences. The
    # single view packet then exceeds its budget only after minutes of work, so
    # choose the tiled display by expanded size, not only by input bytes.
    if tiled_target and len(scene['entities'])>TILED_OCCURRENCES:return tiled_view()
    scene['source']={k:v for k,v in scene['source'].items() if k!='path'}
    scene['source'].update(sha256=digest,format=actual)
    large_edit=base_drawing is not None and actual=='THREEJSVIEW'
    limit=1000000 if large_edit and request['formatTo']=='DWG' else 200000
    if len(scene['entities'])>limit:raise ConversionError('OUTPUT_PROFILE_LIMIT','Expanded entity count exceeds the target profile budget')
    if cached_scene and not checkpoint.has(cached_scene):
        import gzip
        cached_scene.parent.mkdir(parents=True,exist_ok=True)
        with gzip.open(cached_scene,'wt',encoding='utf8') as stream:json.dump(scene,stream,ensure_ascii=False,allow_nan=False,separators=(',',':'))
        checkpoint.capture([cached_scene],'parsed',1,1)
    if progress:progress('parsed',1,1)
    options=request.get('targetOptions',{});setting=options.get('curveTolerance',{'value':1.,'unit':'drawing-unit'});tolerance=setting['value']
    if setting['unit'] not in ('drawing-unit',scene['units'].get('unit')):raise ConversionError('UNIT_MISMATCH','Tolerance unit must match validated drawing units; calibration is not yet implemented')
    destination=Path(out);destination.mkdir(parents=True,exist_ok=True)
    if progress:progress('analysis',0,len(scene['entities']))
    compiled,metrics,snaps=analyze(scene,tolerance,static_snaps=False,retain_compiled=not large_edit)
    if progress:progress('analysis',len(scene['entities']),len(scene['entities']))
    if not (metrics.get('renderableOccurrences',0) if large_edit else any(e.get('visible',True) and (p['paths'] or p['fills'] or p.get('text') or p.get('displayMesh')) for e,p in compiled)):
        raise ConversionError('NO_RENDERABLE_GEOMETRY','No supported display geometry; unsupported entity types: '+str(metrics['unsupportedTypes']))
    target=request['formatTo']
    if progress:progress('writing',0,1)
    if target=='SVG':
        from .presentation import svg
        filename='output.svg';details=svg(scene,destination/filename,paper=options.get('paper',True),tolerance=tolerance)
    elif target=='PDF':
        from .presentation import pdf
        filename='output.pdf';details=pdf(scene,destination/filename,tolerance)
    elif target=='DXF':filename='output.dxf';details=dxf.write(scene,destination/filename,tolerance)
    elif target=='DWG':
        from .dwg_writer import write as write_dwg
        filename='output.dwg';details=write_dwg(scene,destination/filename,tolerance,metrics=metrics)
    else:
        filename='view.cadview'
        try:view=write_view(scene,destination/filename,tolerance,compressed=True,static_snaps=False,analysis=(compiled,metrics,snaps))
        except DwgError as error:
            if not tiled_target or 'budget' not in str(error) and 'expansion' not in str(error):raise
            (destination/filename).unlink(missing_ok=True);return tiled_view()
        details={'profile':view['profile'],'renderObjects':len(view['objects']),'snapEntities':len(view['snapData']['entities']),
            'embeddedFonts':len(view.get('fonts',[])),'fontResourceOmissions':view.get('fontResourceOmissions',{}),
            'issues':sorted({issue for text in view['texts'] for issue in text['layout']['issues']})}
    report={'formatForm':actual,'formatTo':target,'sourceSha256':digest,'complete':False,'autocadComparisonVerified':False,
            'issues':scene.get('issues',[]),'metrics':metrics,'export':details,'artifact':filename}
    (destination/'report.json').write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2)+'\n',encoding='utf-8')
    (destination/'metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,allow_nan=False,indent=2)+'\n',encoding='utf-8')
    return report
