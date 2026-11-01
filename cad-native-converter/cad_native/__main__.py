import argparse
import json
import math
from pathlib import Path
import sys
import time
from .binary import DwgError
from .reader import read_drawing
from .svg import preview


def write_json(path, value):
    temporary=path.with_suffix(path.suffix+'.tmp')
    with temporary.open('w',encoding='utf-8') as stream:
        json.dump(value,stream,ensure_ascii=False,allow_nan=False,indent=2)
        stream.write('\n')
    # Windows readers can briefly hold the target without FILE_SHARE_DELETE.
    # Keep the old complete JSON visible and retry the atomic replacement only.
    for attempt in range(6):
        try:
            temporary.replace(path)
            break
        except PermissionError:
            if attempt==5:raise
            time.sleep(.01*(2**attempt))


def main():
    parser=argparse.ArgumentParser(description='Original local DWG reader — explicit partial coverage, no CAD libraries.')
    commands=parser.add_subparsers(dest='command',required=True)
    read=commands.add_parser('read',help='Read native objects and model-space occurrences')
    read.add_argument('input',type=Path)
    read.add_argument('--out',type=Path,required=True)
    read.add_argument('--svg',action='store_true',help='Also produce partial top-view SVG preview')
    read.add_argument('--resource-root',type=Path,help='Bounded directory for local XREFs; defaults to source directory')
    conversion=commands.add_parser('convert',help='Convert exactly one implemented format pair')
    conversion.add_argument('--input',type=Path,required=True)
    conversion.add_argument('--request',type=Path,required=True)
    conversion.add_argument('--out',type=Path,required=True)
    conversion.add_argument('--expected-sha256')
    conversion.add_argument('--base-drawing',type=Path)
    conversion.add_argument('--progress-file',type=Path)
    conversion.add_argument('--checkpoint-dir',type=Path)
    conversion.add_argument('--checkpoint-binding',type=Path)
    audit=commands.add_parser('audit',help='Read all DWG files recursively; produce per-file coverage')
    audit.add_argument('directory',type=Path)
    audit.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    if args.command=='convert':
        from .conversion import convert
        from .view import strict_json
        def progress(stage,done,total):
            if args.progress_file:
                from .checkpoint import atomic_json
                phase={'parsed':'parsed','display':'compiling','analysis':'compiling','tile':'writing','writing':'writing','publishing':'publishing'}.get(stage,'parsing')
                atomic_json(args.progress_file,{'phase':phase,'stage':stage,'completed':done,'total':total or None,'updatedAt':time.time()})
        checkpoint=None
        try:
            if args.checkpoint_dir:
                from .checkpoint import Checkpoint
                if not args.checkpoint_binding:raise ValueError('Checkpoint binding is required')
                if args.out.resolve()!=(args.checkpoint_dir/'output').resolve():raise ValueError('Checkpoint output must be its output subdirectory')
                checkpoint=Checkpoint(args.checkpoint_dir,strict_json(args.checkpoint_binding.read_bytes()))
            report=convert(args.input,strict_json(args.request.read_bytes()),args.out,args.expected_sha256,progress=progress,checkpoint=checkpoint,base_drawing=args.base_drawing)
            (args.out/'failure.json').unlink(missing_ok=True)
            if checkpoint:checkpoint.capture([p for p in args.out.iterdir() if p.is_file()],'publishing',1,1)
            progress('publishing',0,1)
        except (DwgError,ValueError,KeyError,IndexError,OSError,UnicodeError) as error:
            args.out.mkdir(parents=True,exist_ok=True)
            write_json(args.out/'failure.json',{'code':getattr(error,'code','INVALID_SOURCE_OR_GEOMETRY'),'message':str(error) if isinstance(error,DwgError) else 'Read/encode failed; see worker log.'})
            print(str(error),file=sys.stderr)
            return 2
        print(json.dumps({'artifact':report['artifact'],'formatForm':report['formatForm'],'formatTo':report['formatTo'],'complete':False}))
        (args.out/'failure.json').unlink(missing_ok=True)
        return 0
    if args.command=='read':
        result=read_drawing(args.input,resource_root=args.resource_root)
        output=args.out.resolve();output.mkdir(parents=True,exist_ok=True)
        if args.svg:
            result['svgPreview']=preview(result,output/'preview.svg')
        write_json(output/'drawing.json',result)
        write_json(output/'layers.json',{'source':result['source'],'layers':result['layers']})
        write_json(output/'blocks.json',{'source':result['source'],'blocks':result['blockDefinitions']})
        documents={doc['source']['sha256']:doc for doc in [result,*result.get('xrefDrawings',[])]}
        maps={key:{v['handle']:v for v in doc['objects']} for key,doc in documents.items()}
        inserts=[]
        for occurrence in result['occurrences']:
            if occurrence['nativeType'] not in ('INSERT','MINSERT'):continue
            entity=maps[occurrence['sourceSha256']][occurrence['entityHandle']]
            g=entity.get('geometry',{})
            block=maps[occurrence['sourceSha256']].get(entity.get('blockHandle'),{})
            inserts.append({'occurrenceId':occurrence['occurrenceId'],'sourceSha256':occurrence['sourceSha256'],'handle':entity['handle'],'blockHandle':entity.get('blockHandle'),'blockName':block.get('name'),'position':g.get('insertion'),'rotationRadians':g.get('rotation'),'rotationDegrees':math.degrees(g['rotation']) if 'rotation' in g else None,'scale':g.get('scale'),'normal':g.get('normal'),'worldInsertion':occurrence.get('worldInsertion'),'localToWorld':occurrence['worldMatrix'],'arrayInstances':occurrence.get('insertInstances',[]),'decodeStatus':entity['decodeStatus']})
        write_json(output/'inserts.json',{'complete':False,'autocadComparisonVerified':False,'coordinateConvention':result['coordinateConvention'],'inserts':inserts})
        write_json(output/'report.json',{'source':result['source'],'summary':result['summary'],'integrity':result['integrity'],'graphIssues':result['graphIssues'],'errors':result['errors'],'limitations':result['limitations'],'svgPreview':result.get('svgPreview')})
        print(json.dumps({'source':result['source'],'summary':{k:v for k,v in result['summary'].items() if k!='types'},'elapsedSeconds':result['elapsedSeconds']},ensure_ascii=False))
        return 0
    files=sorted(args.directory.resolve().rglob('*.dwg'))
    if not files:
        raise DwgError('No DWG files found')
    output=args.out.resolve();output.mkdir(parents=True,exist_ok=True)
    records=[];cache={}
    for index,path in enumerate(files,1):
        print(f'[{index}/{len(files)}] {path.name}',flush=True)
        try:
            def progress(stage,done,total):
                if stage=='objects':print(f'  objects {done}/{total}',flush=True)
            result=read_drawing(path,progress=progress,resource_root=args.directory,cache=cache)
            record={'source':result['source'],'summary':result['summary'],'integrityChecks':result['integrity']['verifiedChecksums'],'errors':result['errors'],'graphIssues':result['graphIssues'],'elapsedSeconds':result['elapsedSeconds'],'status':'partial'}
        except (DwgError,OSError,UnicodeError,KeyError) as error:
            with path.open('rb') as stream:
                version=stream.read(6).decode('ascii',errors='replace')
            record={'source':{'path':str(path),'name':path.name,'dwgVersion':version,'bytes':path.stat().st_size},'status':'unsupported-or-invalid','error':str(error)}
        records.append(record)
        write_json(output/'audit.json',{'complete':False,'autocadComparisonVerified':False,'files':records})
        print(f'  {record["status"]}: '+str(record.get('summary',{}).get('objectsTotal',record.get('error',''))),flush=True)
    return 0 if all(r['status']=='partial' for r in records) else 2


if __name__=='__main__':
    try:
        sys.exit(main())
    except (DwgError,OSError,UnicodeError) as error:
        print(json.dumps({'error':str(error),'complete':False}),file=sys.stderr)
        sys.exit(2)
