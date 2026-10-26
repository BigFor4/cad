import json
import os
from pathlib import Path
import tempfile
import unittest
import uuid
import time
from unittest.mock import patch
from datetime import timedelta
from cad_native.checkpoint import Checkpoint
from cad_native.cloud_checkpoints import CloudCheckpoint, WorkerInterrupted, sweep, maintain_lease


@unittest.skipUnless(os.environ.get('CAD_INTEGRATION')=='1','Requires MongoDB/MinIO')
class CheckpointCloudTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from test_cloud_integration import CloudIntegrationTests as Base
        cls.setUpClass=classmethod(Base.setUpClass.__func__)
        cls.tearDownClass=classmethod(Base.tearDownClass.__func__)
        cls.setUpClass()

    def test_new_process_restores_minio_chunks_and_fences_stale_attempt(self):
        from cad_native.cloud import utc
        job=uuid.uuid4().hex;owner=uuid.uuid4().hex
        record={'id':job,'ownerId':owner,'sourceVersionId':uuid.uuid4().hex,'sourceSha256':'a'*64,
                'requestHash':'b'*64,'generation':1,'revision':1,'attempt':'first',
                'artifactPrefix':'checkpoint-qa/'+job,'status':'running','attempts':3,'leaseUntil':utc()+timedelta(minutes=5)}
        self.store.db.jobs.insert_one(record)
        try:
            with tempfile.TemporaryDirectory() as first,tempfile.TemporaryDirectory() as second:
                manager=CloudCheckpoint(self.store,record,first);cp=Checkpoint(first,manager.binding)
                file=Path(first)/'work/spool';file.parent.mkdir();file.write_bytes(b'committed native batch')
                cp.capture([file],'compiling',100,200,append=[file]);self.assertTrue(manager.persist())
                with patch.object(self.store.objects,'fput_object',wraps=self.store.objects.fput_object) as uploads:
                    self.assertTrue(manager.publish(file,record['artifactPrefix']+'/sample','application/octet-stream'))
                    self.assertFalse(manager.publish(file,record['artifactPrefix']+'/sample','application/octet-stream'))
                    self.assertEqual(uploads.call_count,1)
                self.store.db.jobs.update_one({'id':job},{'$set':{'leaseUntil':utc()+timedelta(seconds=1)}})
                previous=self.store.db.jobs.find_one({'id':job})['leaseUntil']
                with maintain_lease(self.store,record,interval=.02):time.sleep(.1)
                self.assertGreater(self.store.db.jobs.find_one({'id':job})['leaseUntil'],previous)
                saved=self.store.db.jobs.find_one({'id':job})
                self.assertLess(len(json.dumps(saved['checkpoint'])),3000)
                self.assertNotIn('chunks',saved['checkpoint'])
                self.store.db.jobs.update_one({'id':job},{'$set':{'attempt':'second'}})
                saved=self.store.db.jobs.find_one({'id':job})
                other=CloudCheckpoint(self.store,saved,second)
                self.assertTrue(other.restore())
                restored=Checkpoint(second,other.binding)
                self.assertEqual((Path(second)/'work/spool').read_bytes(),b'committed native batch')
                file.write_bytes(b'stale worker output')
                cp.capture([file],'compiling',200,200)
                with self.assertRaises(WorkerInterrupted):manager.persist()
                latest=self.store.db.jobs.find_one({'id':job})
                self.assertEqual(latest['checkpoint']['sequence'],1)
                # Missing objects invalidate a checkpoint rather than inventing data.
                sha=next(iter(other.catalog));self.store.objects.remove_object(self.store.bucket,other.catalog[sha])
                with tempfile.TemporaryDirectory() as third:
                    self.assertFalse(CloudCheckpoint(self.store,latest,third).restore())
        finally:
            for obj in self.store.objects.list_objects(self.store.bucket,prefix=record['artifactPrefix']+'/',recursive=True):
                self.store.objects.remove_object(self.store.bucket,obj.object_name)
            self.store.db.jobs.delete_one({'id':job});self.store.db.job_checkpoints.delete_many({'jobId':job})

    def test_five_minute_sweep_recovers_only_interrupted_jobs(self):
        from cad_native.cloud import utc
        source=uuid.uuid4().hex;job=uuid.uuid4().hex;codec=uuid.uuid4().hex;owner=uuid.uuid4().hex
        self.store.db.drawings.insert_one({'id':source,'ownerId':owner,'status':'ready'})
        common={'sourceVersionId':source,'ownerId':owner,'status':'failed','attempts':3,'generation':1,'revision':4,'checkpoint':{'phase':'writing'},'notBefore':utc()+timedelta(minutes=5)}
        self.store.db.jobs.insert_many([{**common,'id':job,'attempts':1,'error':{'code':'WORKER_INTERRUPTED'}},
                                       {**common,'id':codec,'attempts':1,'error':{'code':'INVALID_SOURCE_OR_GEOMETRY'}}])
        try:
            self.store.checkpoint_sweep_due=0;sweep(self.store)
            recovered=self.store.db.jobs.find_one({'id':job})
            self.assertEqual(recovered['status'],'queued')
            self.assertEqual(recovered['revision'],5)
            self.assertGreater(self.store.checkpoint_sweep_due,0)
            self.assertEqual(self.store.db.jobs.find_one({'id':codec})['status'],'failed')
        finally:
            self.store.db.jobs.delete_many({'id':{'$in':[job,codec]}});self.store.db.drawings.delete_one({'id':source})


if __name__=='__main__':unittest.main()
