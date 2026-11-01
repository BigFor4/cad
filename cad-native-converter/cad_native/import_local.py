"""Explicit, non-destructive import of local document/conversion records."""
import argparse
import hashlib
import json
import os
from pathlib import Path

from .cloud import CloudStore, stamp
from .conversion import sniff
from .server import ARTIFACTS, JOB_ID


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', required=True)
    parser.add_argument('--owner', required=True, help='Existing account email; all imported files belong to this account')
    parser.add_argument('--env-file')
    args = parser.parse_args()
    if args.env_file:
        for line in Path(args.env_file).read_text(encoding='utf-8-sig').splitlines():
            if line.strip() and not line.lstrip().startswith('#'):
                key, separator, value = line.partition('=')
                if separator:
                    os.environ.setdefault(key.strip(), value.strip())
    store = CloudStore(start=False)
    try:
        user = store.db.users.find_one({'email': args.owner.strip().lower()})
        if not user:
            parser.error('Owner account does not exist; register it before import.')
        root = Path(args.data_dir).resolve(strict=True)
        sources = {}
        for metadata in sorted((root/'documents').glob('*/document.json')):
            old = json.loads(metadata.read_text(encoding='utf-8'))
            source = (metadata.parent/old['filename']).resolve(strict=True)
            if not source.is_relative_to(root) or source.is_symlink():
                raise ValueError('Source escaped data directory')
            sha = hashlib.sha256(source.read_bytes()).hexdigest()
            if sha != old['sha256'] or sniff(source) != old['formatForm']:
                raise ValueError(f'Source checksum/format mismatch: {metadata.parent.name}')
            legacy_key = str(root)+'|'+old['sourceVersionId']
            record = store.db.drawings.find_one({'ownerId': user['id'], 'legacySource': legacy_key})
            if not record:
                record = store.new_drawing(user['id'], source.name, source.stat().st_size, old['formatForm'])
                store.objects.fput_object(store.bucket, record['sourceKey'], str(source))
                store.db.drawings.update_one({'id': record['id']}, {'$set': {'status': 'uploaded', 'sha256': sha, 'legacySource': legacy_key}})
                record.update(sha256=sha)
            sources[old['sourceVersionId']] = record
        imported = 0
        for metadata in sorted(root.glob('*/job.json')):
            old = json.loads(metadata.read_text(encoding='utf-8'))
            if old.get('kind') != 'conversion' or old.get('status') != 'succeeded':
                print(f'Skipped legacy/incomplete job {metadata.parent.name}')
                continue
            source = sources.get(old['sourceVersionId'])
            if not source or not JOB_ID.fullmatch(old['id']):
                continue
            existing = store.db.jobs.find_one({'legacyJob': str(metadata.resolve()), 'ownerId': user['id']})
            if existing:
                continue
            import uuid
            identifier = uuid.uuid4().hex
            prefix = f"{source['prefix']}/conversions/{identifier}"
            keys = {}
            for name, mime in ARTIFACTS.items():
                artifact = metadata.parent/'artifacts'/name
                if artifact.is_file():
                    keys[name] = prefix+'/'+name
                    store.objects.fput_object(store.bucket, keys[name], str(artifact), content_type=mime)
            target = {'DWG':'output.dwg','THREEJSVIEW': 'view.cadview', 'DXF': 'output.dxf', 'SVG': 'output.svg','PDF':'output.pdf'}[old['formatTo']]
            if not {'report.json', 'metrics.json', target}.issubset(keys):
                print(f'Skipped incomplete artifacts for {old["id"]}')
                continue
            request = json.loads((metadata.parent/'request.json').read_text(encoding='utf-8'))
            request['sourceVersionId'] = source['id']
            store.put_json(prefix+'/request.json', request)
            store.put_json(prefix+'/metadata.json', {'source': store.document(source), 'request': request, 'artifactKeys': keys})
            job = {'id': identifier, 'ownerId': user['id'], 'sourceVersionId': source['id'], 'sourceSha256': source['sha256'],
                   'sourceKey': source['sourceKey'], 'kind': 'conversion', 'formatForm': old['formatForm'], 'formatTo': old['formatTo'],
                   'status': 'succeeded', 'createdAt': old['createdAt'], 'finishedAt': stamp(), 'attempts': 0,
                   'complete': False, 'autocadComparisonVerified': False, 'artifactKeys': keys,
                   'metadataKey': prefix+'/metadata.json', 'requestKey': prefix+'/request.json', 'legacyJob': str(metadata.resolve())}
            store.db.jobs.insert_one(job)
            if old['formatTo'] == 'THREEJSVIEW':
                store.db.drawings.update_one({'id': source['id']}, {'$set': {'status': 'ready', 'currentJobId': identifier}})
            imported += 1
        print(f'Imported/linked {len(sources)} sources and {imported} conversions. Local files preserved.')
    finally:
        store.close()


if __name__ == '__main__':
    main()
