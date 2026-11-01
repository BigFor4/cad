"""Small Mongo control records and private MinIO checkpoint chunks.

The manifest is committed after all immutable chunks, fenced by the current
worker attempt. This module does not add a scheduler/framework dependency.
"""
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import time
from datetime import timedelta
from contextlib import contextmanager
import threading
from .checkpoint import Checkpoint, atomic_json, digest_file, validate
from minio.error import S3Error


class WorkerInterrupted(RuntimeError):
    pass


def recovery_capabilities():
    from .checkpoint import large_input_threshold, max_cli_seconds
    return {'checkpointSchema':'cad-checkpoint-v1','metadataStore':'mongodb','payloadStore':'minio',
            'inputThresholdBytes':large_input_threshold(),'sweepSeconds':300,'onStartup':True,
            'leaseHeartbeatSeconds':10,'leaseSeconds':60,'maxAttempts':3,'maxCliSeconds':max_cli_seconds(),
            'batchEntities':max(100,min(100000,int(os.environ.get('CAD_CHECKPOINT_BATCH_ENTITIES','50000')))),
            'retentionHours':max(1,int(os.environ.get('CAD_CHECKPOINT_RETENTION_HOURS','24'))),
            'tiledDwgStages':['parsed','compile-batch','tile','publishing'],
            'otherProfileStages':['parsed-scene','publishing'],'partialParserResume':False,
            'publication':'same-key-idempotent-single-worker'}


@contextmanager
def maintain_lease(store, record, interval=10):
    """Renew throughout restore/download/publication as well as the CLI phase."""
    from .cloud import utc
    from pymongo.errors import PyMongoError
    stopped=threading.Event()
    match={'id':record['id'],'attempt':record['attempt'],'status':'running','generation':record.get('generation',0)}
    def renew():
        while not stopped.wait(interval):
            try:
                changed=store.db.jobs.update_one(match,{'$set':{'leaseUntil':utc()+timedelta(seconds=60)}})
                if not changed.matched_count:return
            except PyMongoError:
                # Publication still checks ownership; another owner can only
                # proceed after lease expiry and the stale writer then fails.
                continue
    thread=threading.Thread(target=renew,daemon=True);thread.start()
    try:yield
    finally:stopped.set();thread.join(timeout=3)


def fingerprint():
    digest = hashlib.sha256(str(sys.version_info[:2]).encode())
    for path in sorted(Path(__file__).parent.glob('*.py')):
        digest.update(path.name.encode()); digest.update(path.read_bytes())
    for folder in [os.environ.get('CAD_FONT_DIR', ''), '/usr/share/fonts/truetype/liberation2']:
        root = Path(folder) if folder else None
        if root and root.is_dir():
            for path in sorted(root.glob('*.ttf')):
                digest.update(path.name.encode()); digest.update(bytes.fromhex(digest_file(path)))
    return digest.hexdigest()


class CloudCheckpoint:
    def __init__(self, store, record, root):
        self.store, self.record, self.root = store, record, Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.binding = {'jobId': record['id'], 'generation': record.get('generation', 0),
                        'sourceSha256': record['sourceSha256'], 'requestHash': record.get('requestHash', ''),
                        'pipelineBuild': store.checkpoint_build}
        self.prefix = record.get('artifactPrefix', '') + '/checkpoints/' + record['id'] + '/g' + str(record.get('generation', 0)) + '/'
        self.attempt_prefix = self.prefix + record['attempt'] + '/'
        self.catalog, self.sequence = {}, 0
        self.index_mtime = None
        self.last_progress, self.last_progress_at = None, 0.

    def owned(self):
        match = {'id': self.record['id'], 'attempt': self.record['attempt'], 'status': 'running',
                 'generation': self.record.get('generation', 0)}
        # Legacy records did not have generation. The worker normalizes them.
        if not self.store.db.jobs.find_one(match):
            raise WorkerInterrupted('Worker lease lost')
        return match

    def restore(self):
        saved = self.record.get('checkpoint')
        if not saved:
            return False
        if saved.get('binding') != self.binding:
            self.store.db.jobs.update_one(self.owned(), {'$unset': {'checkpoint': ''}, '$set': {'checkpointRejected': 'BINDING_CHANGED'}})
            return False
        try:
            self.owned()
            raw = self.store.read_json(saved['manifestKey'])
            index = raw['index']
            validate(index, self.binding)
            encoded = json.dumps(raw, ensure_ascii=False, separators=(',', ':')).encode()
            if hashlib.sha256(encoded).hexdigest() != saved['manifestSha256']:
                raise ValueError('Checkpoint manifest checksum mismatch')
            catalog = raw['catalog']
            if set(catalog) != set(index['chunks']):
                raise ValueError('Incomplete checkpoint catalog')
            (self.root / '.chunks').mkdir(exist_ok=True)
            for sha, size in index['chunks'].items():
                key = catalog[sha]
                if not key.startswith(self.prefix) or not key.endswith('/chunks/' + sha):
                    raise ValueError('Checkpoint object is outside this job generation')
                path = self.root / '.chunks' / sha
                self.store.objects.fget_object(self.store.bucket, key, str(path))
                if path.stat().st_size != size or digest_file(path) != sha:
                    raise ValueError('Checkpoint chunk checksum mismatch')
            atomic_json(self.root / 'checkpoint.json', index)
            # The CLI verifies/assembles these chunks before using any cache.
            self.catalog, self.sequence = catalog, index['sequence']
            self.store.db.jobs.update_one(self.owned(), {'$inc': {'resumeCount': 1}})
            self.progress({'phase': index['phase'], 'stage': 'resume', 'completed': index['completed'],
                           'total': index['total'], 'resumedFrom': {'phase': index['phase'], 'completed': index['completed']}}, True)
            return True
        except WorkerInterrupted:
            raise
        except (ValueError, KeyError, TypeError, OSError, S3Error) as error:
            if isinstance(error,S3Error) and error.code not in ('NoSuchKey','NoSuchObject','NoSuchBucket'):
                raise WorkerInterrupted('Checkpoint storage unavailable') from error
            # No partially restored cache is used. Retain the private objects
            # for diagnosis/retention and start a new parse for this attempt.
            (self.root / 'checkpoint.json').unlink(missing_ok=True)
            self.store.db.jobs.update_one(self.owned(), {'$unset': {'checkpoint': ''}, '$set': {'checkpointRejected': 'CHECKSUM_OR_BINDING'}})
            return False

    def persist(self):
        path = self.root / 'checkpoint.json'
        if not path.is_file():
            return False
        mtime = path.stat().st_mtime_ns
        if mtime == self.index_mtime:
            return False
        index = json.loads(path.read_text(encoding='utf8'))
        if index['sequence'] <= self.sequence:
            self.index_mtime = mtime
            return False
        validate(index, self.binding)
        match = self.owned()
        catalog = {}
        for sha, size in index['chunks'].items():
            key = self.catalog.get(sha)
            if not key:
                local = self.root / '.chunks' / sha
                if local.stat().st_size != size or digest_file(local) != sha:
                    raise ValueError('Local checkpoint checksum mismatch')
                key = self.attempt_prefix + 'chunks/' + sha
                self.store.objects.fput_object(self.store.bucket, key, str(local))
            catalog[sha] = key
        payload = {'index': index, 'catalog': catalog}
        encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()
        sha = hashlib.sha256(encoded).hexdigest()
        key = self.attempt_prefix + 'manifests/' + str(index['sequence']) + '-' + sha + '.json'
        self.store.objects.put_object(self.store.bucket, key, io.BytesIO(encoded), len(encoded), content_type='application/json')
        from .cloud import stamp
        pointer = {'manifestKey': key, 'manifestSha256': sha, 'binding': self.binding,
                   'sequence': index['sequence'], 'phase': index['phase'], 'completed': index['completed'],
                   'total': index['total'], 'updatedAt': stamp()}
        changed = self.store.db.jobs.update_one(match, {'$set': {'checkpoint': pointer}})
        if not changed.matched_count:
            raise WorkerInterrupted('Checkpoint publication lease lost')
        # jobs.checkpoint is authoritative on standalone MongoDB. This small
        # inventory supports cleanup and never stores geometry or a chunk list.
        self.store.db.job_checkpoints.update_one({'jobId': self.record['id'], 'generation': self.binding['generation']},
            {'$set': {'ownerId': self.record['ownerId'], 'prefix': self.prefix, **pointer}, '$unset': {'expiresAt': ''}}, upsert=True)
        self.catalog, self.sequence = catalog, index['sequence']
        self.index_mtime = mtime
        return True

    def progress(self, value, force=False):
        now = time.monotonic()
        phase = value.get('phase', 'parsing')
        if phase not in ('downloading', 'parsing', 'parsed', 'compiling', 'writing', 'publishing'):
            phase = 'parsing'
        completed = max(0, int(value.get('completed') or 0))
        total = max(0, int(value.get('total') or 0)) or None
        signature = (phase, value.get('stage'), completed, total)
        if signature == self.last_progress:
            return False
        if not force and self.last_progress and phase == self.last_progress[0] and now - self.last_progress_at < 2:
            return False
        from .cloud import stamp
        progress = {'phase': phase, 'stage': str(value.get('stage', phase))[:32], 'completed': completed,
                    'total': total, 'percent': min(100., round(completed / total * 100, 1)) if total else None,
                    'unit': 'tiles' if phase == 'writing' and value.get('stage') == 'tile' else 'artifacts' if phase in ('writing','publishing') else 'bytes' if phase == 'downloading' else 'entities',
                    'resumable': bool(self.sequence), 'updatedAt': stamp()}
        if value.get('resumedFrom'):
            progress['resumedFrom'] = value['resumedFrom']
        changed = self.store.db.jobs.update_one(self.owned(), {'$set': {'progress': progress}, '$inc': {'progressRevision': 1}})
        if not changed.matched_count:
            raise WorkerInterrupted('Progress lease lost')
        self.last_progress, self.last_progress_at = signature, now
        self.store.notify_job(self.record['id'])
        return True

    def publish(self,path,key,mime):
        """Same-key idempotent upload. A restart skips committed identical objects."""
        self.owned()
        metadata={'cad-job':self.record['id'],'cad-generation':str(self.binding['generation']),
                  'cad-sha256':digest_file(path),'cad-build':self.binding['pipelineBuild'],
                  'cad-request':self.binding['requestHash'] or 'none'}
        try:
            saved=self.store.objects.stat_object(self.store.bucket,key)
            if saved.size==Path(path).stat().st_size and all(saved.metadata.get('x-amz-meta-'+k)==v for k,v in metadata.items()):
                return False
        except S3Error as error:
            if error.code not in ('NoSuchKey','NoSuchObject'):raise
        self.owned()
        self.store.objects.fput_object(self.store.bucket,key,str(path),content_type=mime,metadata=metadata)
        self.owned()
        return True


def sweep(store):
    """Startup and 5-minute recovery/retention sweep; never steals a live lease."""
    if time.monotonic() < store.checkpoint_sweep_due:
        return
    store.checkpoint_sweep_due = time.monotonic() + 300
    from .cloud import utc, stamp
    for job in store.db.jobs.find({'status': 'failed', 'attempts': {'$lt': 3},
                                  'error.code': {'$in': ['WORKER_INTERRUPTED', 'SERVICE_RESTARTED']},
                                  'checkpoint': {'$exists': True}}).limit(100):
        if store.db.drawings.find_one({'id': job['sourceVersionId'], 'status': {'$ne': 'deleted'}}):
            changed = store.db.jobs.update_one({'id': job['id'], 'status': 'failed', 'generation': job.get('generation', 0)},
                {'$set': {'status': 'queued', 'queuedAt': stamp(), 'resumePending': True},
                 '$unset': {'error': '', 'finishedAt': '', 'leaseUntil': ''}, '$inc': {'revision': 1}})
            if changed.modified_count:
                store.notify_job(job['id'])
    # Only retire terminal/old generations. An inventory may reference chunks
    # from multiple attempts; delete the whole generation prefix together.
    retention = max(1, int(os.environ.get('CAD_CHECKPOINT_RETENTION_HOURS', '24')))
    for row in store.db.job_checkpoints.find({}).limit(1000):
        job = store.db.jobs.find_one({'id': row['jobId']})
        live = job and job.get('generation', 0) == row['generation'] and job['status'] in ('queued', 'running')
        if live:
            continue
        if 'expiresAt' not in row:
            store.db.job_checkpoints.update_one({'_id': row['_id']}, {'$set': {'expiresAt': utc() + timedelta(hours=retention)}})
        elif row['expiresAt'] < utc():
            for item in store.objects.list_objects(store.bucket, prefix=row['prefix'], recursive=True):
                store.objects.remove_object(store.bucket, item.object_name)
            store.db.job_checkpoints.delete_one({'_id': row['_id'], 'manifestKey': row['manifestKey']})
