"""Rebuild only persistent lettering for an already converted large drawing.

Operator CLI: python -m cad_native.refresh_text_overview JOB_ID
Keeps immutable source and existing geometry tiles, publishes new artifact keys
atomically, and refuses a job whose generation changed during the rebuild.
"""
import gzip
import json
from pathlib import Path
import re
import struct
import sys
import tempfile
import uuid
from .cloud import CloudStore
from .text_overview import TextOverview, read_manifest


def refresh(job_id):
    if not re.fullmatch('[a-f0-9]{32}', job_id): raise ValueError('Invalid job id')
    store = CloudStore(start=False)
    job = store.db.jobs.find_one({'id': job_id, 'status': 'succeeded'})
    if not job: raise ValueError('Ready job required')
    keys = job['artifactKeys']
    def manifest(name):
        response = store.objects.get_object(store.bucket, keys[name])
        try: return read_manifest(response)
        finally: response.close(); response.release_conn()
    overview = manifest('view.cadview')
    if not overview.get('largeDisplay'): raise ValueError('Large display required')
    lettering = TextOverview(overview['coordinates']['origin'], overview['scene']['layers'], overview['scene']['source'])
    for index, tile in enumerate(overview['largeDisplay']['tiles']):
        detail=manifest(tile['name'])
        lettering.add_packet(detail)
        if index % 10 == 0: print('Lettering regions', index + 1, '/', len(overview['largeDisplay']['tiles']), flush=True)
    with tempfile.TemporaryDirectory(prefix='cad-text-upgrade-') as temporary:
        root = Path(temporary)
        text = root / 'text-overview.cadview'
        result = lettering.write(text)
        overview['largeDisplay']['textOverlay'] = text.name
        overview['largeDisplay']['policy'] = 'Persistent shared vector glyphs at every zoom; geometry detail is streamed independently.'
        payload = json.dumps(overview, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
        response = store.objects.get_object(store.bucket, keys['view.cadview'])
        try:
            outer = response.read(12)
            size = struct.unpack('<I', outer[8:])[0]
            with gzip.GzipFile(fileobj=response) as source:
                old = source.read(12)
                old_size = struct.unpack('<I', old[8:])[0]
                source.read((old_size + 3) // 4 * 4)
                old_header = 12 + (old_size + 3) // 4 * 4
                new_header = 12 + (len(payload) + 3) // 4 * 4
                with (root / 'view.cadview').open('wb') as output:
                    output.write(b'CADVIEWZ' + struct.pack('<I', size - old_header + new_header))
                    with gzip.GzipFile(fileobj=output, mode='wb', compresslevel=3, mtime=0) as target:
                        target.write(b'CADVIEW1' + struct.pack('<I', len(payload)) + payload + bytes((-len(payload)) % 4))
                        while chunk := source.read(1024 * 1024): target.write(chunk)
        finally: response.close(); response.release_conn()
        prefix = job['artifactPrefix'] + '/lettering-' + uuid.uuid4().hex
        new_keys = dict(keys)
        for name in ('text-overview.cadview', 'view.cadview'):
            key = prefix + '/' + name
            store.objects.fput_object(store.bucket, key, str(root / name), content_type='application/octet-stream')
            new_keys[name] = key
        updated = store.db.jobs.update_one({'id': job_id, 'status': 'succeeded', 'generation': job.get('generation', 0), 'revision': job['revision']}, {'$set': {'artifactKeys': new_keys}, '$inc': {'revision': 1}})
        if updated.modified_count != 1: raise RuntimeError('Job changed; published overlay was not activated')
        print(json.dumps({'labels': result['textOverview']['labels'], 'characters': result['textOverview']['characters'], 'compressedBytes': text.stat().st_size}), flush=True)


if __name__ == '__main__': refresh(sys.argv[1])
