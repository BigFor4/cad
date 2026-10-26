import base64,json,os,queue,socket,struct,unittest
from cad_native.job_events import EventHub,frame,receive


class Frames(unittest.TestCase):
    def test_mask_control_bounds_and_fragmentation(self):
        a,b=socket.socketpair()
        try:
            b.sendall(b'\x89\x83abcd'+bytes(v^b'abcd'[i%4] for i,v in enumerate(b'cad')))
            self.assertEqual(receive(a),(9,True,b'cad'))
            b.sendall(b'\x09\x80abcd')
            with self.assertRaises(ValueError):receive(a)
        finally:a.close();b.close()
    def test_user_rooms_and_slow_consumer(self):
        hub=EventHub()
        with hub.subscribe('a') as a,hub.subscribe('b') as b:
            hub.publish('a',{'type':'job.updated','jobId':'own'})
            self.assertEqual(json.loads(a.get_nowait())['jobId'],'own')
            with self.assertRaises(queue.Empty):b.get_nowait()
            for _ in range(129):hub.publish('a',{'type':'test'})
            self.assertIsNone(a.get_nowait())
        self.assertFalse(hub.rooms)


@unittest.skipUnless(os.environ.get('CAD_INTEGRATION')=='1','Requires MongoDB/MinIO')
class EventIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from test_cloud_integration import CloudIntegrationTests as Base
        cls.setUpClass=classmethod(Base.setUpClass.__func__)
        cls.tearDownClass=classmethod(Base.tearDownClass.__func__)
        cls.request=Base.request;cls.account=Base.account
        cls.setUpClass()
    def connect(self,cookie,origin=None):
        s=socket.create_connection(('127.0.0.1',self.server.server_port),timeout=5)
        key=base64.b64encode(bytes(range(16))).decode()
        s.sendall((f'GET /v1/events HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nCookie: {cookie}\r\nOrigin: {origin or self.store.origin}\r\n\r\n').encode())
        head=bytearray()
        while not head.endswith(b'\r\n\r\n'):head.extend(s.recv(1))
        return s,head.decode().splitlines()[0]
    def packet(self,s):
        def take(n):
            data=b''
            while len(data)<n:data+=s.recv(n-len(data))
            return data
        a,b=take(2);size=b&127
        if size==126:size=struct.unpack('!H',take(2))[0]
        return a&15,take(size)
    def test_session_origin_owner_and_logout(self):
        user,cookie=self.account();other,foreign=self.account()
        denied,status=self.connect('');self.assertIn('401',status);denied.close()
        denied,status=self.connect(cookie,'https://foreign.example');self.assertIn('403',status);denied.close()
        own,status=self.connect(cookie);self.assertIn('101',status)
        unrelated,status=self.connect(foreign);self.assertIn('101',status)
        self.assertEqual(json.loads(self.packet(own)[1])['userId'],user['id'])
        self.assertEqual(json.loads(self.packet(unrelated)[1])['userId'],other['id'])
        self.store.events.publish(user['id'],{'type':'job.updated','jobId':'owner-only'})
        self.assertEqual(json.loads(self.packet(own)[1])['jobId'],'owner-only')
        unrelated.settimeout(.2)
        with self.assertRaises(TimeoutError):unrelated.recv(2)
        import uuid
        identifier=uuid.uuid4().hex;source=uuid.uuid4().hex
        self.store.db.jobs.insert_one({'id':identifier,'ownerId':user['id'],'sourceVersionId':source,'status':'queued','attempts':3,'revision':41,'generation':2})
        try:
            self.store.fail_queued(user['id'],[source])
            event=json.loads(self.packet(own)[1])
            self.assertEqual((event['jobId'],event['status'],event['revision']),(identifier,'failed',42))
        finally:self.store.db.jobs.delete_one({'id':identifier})
        self.request('POST','/auth/logout',cookie=cookie)
        self.assertEqual(self.packet(own)[0],8)
        own.close();unrelated.close()
        for account in (user,other):
            self.store.db.users.delete_one({'id':account['id']});self.store.db.sessions.delete_many({'userId':account['id']})
