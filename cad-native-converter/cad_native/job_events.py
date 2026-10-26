"""Bounded, authenticated user-room events, original RFC6455 transport.

Single API process fanout. DB snapshots on each ready/reconnect recover missed
events; no replay or multi-instance broker is claimed.
"""
import base64,hashlib,json,queue,select,socket,struct,threading,time
from contextlib import contextmanager
from .api_errors import ApiError


class EventHub:
    def __init__(self):self.lock=threading.Lock();self.rooms={}
    @contextmanager
    def subscribe(self,owner):
        channel=queue.Queue(128)
        with self.lock:
            room=self.rooms.setdefault(owner,set())
            if len(room)>=8:raise ApiError(429,'EVENT_LIMIT','Too many event connections')
            room.add(channel)
        try:yield channel
        finally:
            with self.lock:
                self.rooms[owner].discard(channel)
                if not self.rooms[owner]:del self.rooms[owner]
    def publish(self,owner,event):
        payload=json.dumps({'schemaVersion':'job-events-v1',**event},separators=(',',':')).encode()
        with self.lock:
            for channel in self.rooms.get(owner,()):
                try:channel.put_nowait(payload)
                except queue.Full:
                    # Close/resync a slow consumer instead of retaining unbounded data.
                    while not channel.empty():channel.get_nowait()
                    channel.put_nowait(None)


def frame(opcode,payload=b''):
    length=len(payload)
    return bytes([0x80|opcode])+ (bytes([length]) if length<126 else b'\x7e'+struct.pack('!H',length) if length<65536 else b'\x7f'+struct.pack('!Q',length))+payload


def receive(connection):
    def take(n):
        data=bytearray()
        while len(data)<n:
            part=connection.recv(n-len(data))
            if not part:raise EOFError
            data.extend(part)
        return bytes(data)
    a,b=take(2);opcode=a&15;size=b&127
    if a&0x70 or not b&128 or opcode not in (0,1,2,8,9,10):raise ValueError('Invalid frame')
    if size==126:
        size=struct.unpack('!H',take(2))[0]
        if size<126:raise ValueError('Nonminimal length')
    elif size==127:
        size=struct.unpack('!Q',take(8))[0]
        if size<65536:raise ValueError('Nonminimal length')
    if size>4096 or (opcode>=8 and (size>125 or not a&128)):raise ValueError('Frame limit')
    mask=take(4);data=bytes(v^mask[i%4] for i,v in enumerate(take(size)))
    if opcode==8:
        if len(data)==1:raise ValueError('Invalid close')
        if len(data)>=2:
            code=struct.unpack('!H',data[:2])[0]
            if code not in (1000,1001,1002,1003,1007,1008,1009,1010,1011,1012,1013,1014) and not 3000<=code<=4999:raise ValueError('Invalid close code')
            data[2:].decode('utf8')
    return opcode,bool(a&128),data


def serve(handler,store,owner):
    if handler.headers.get('Origin') not in store.allowed_origins:raise ApiError(403,'CSRF_REJECTED','Origin is not allowed')
    try:
        key=handler.headers.get('Sec-WebSocket-Key','')
        if len(base64.b64decode(key,validate=True))!=16:raise ValueError
    except ValueError:raise ApiError(400,'INVALID_WEBSOCKET','Invalid WebSocket key')
    if handler.headers.get('Upgrade','').lower()!='websocket' or 'upgrade' not in [v.strip() for v in handler.headers.get('Connection','').lower().split(',')] or handler.headers.get('Sec-WebSocket-Version')!='13':
        raise ApiError(400,'INVALID_WEBSOCKET','WebSocket version 13 is required')
    with store.events.subscribe(owner) as channel:
        # BaseHTTPRequestHandler otherwise defaults to HTTP/1.0, which cannot
        # express the browser's HTTP/1.1 switching-protocol handshake.
        handler.protocol_version='HTTP/1.1';handler.send_response(101)
        handler.send_header('Upgrade','websocket');handler.send_header('Connection','Upgrade')
        handler.send_header('Sec-WebSocket-Accept',base64.b64encode(hashlib.sha1((key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode())
        handler.end_headers();handler.wfile.flush();handler.close_connection=True
        connection=handler.connection;connection.settimeout(2)
        def send(op,data):connection.sendall(frame(op,data))
        send(1,json.dumps({'type':'ready','schemaVersion':'job-events-v1','userId':owner,'recovery':'http-snapshot'}).encode())
        checked=ping=pong=time.monotonic();fragment=None;message=bytearray()
        try:
            while not store.stopping.is_set():
                now=time.monotonic()
                if now-checked>=3:
                    if store.user(handler)['id']!=owner:break
                    checked=now
                while not channel.empty():
                    payload=channel.get_nowait()
                    if payload is None:send(8,struct.pack('!H',1013));return
                    send(1,payload)
                if now-ping>=15:send(9,b'cad');ping=now
                if now-pong>45:break
                if not select.select([connection],[],[],.2)[0]:continue
                op,fin,data=receive(connection)
                if op==8:send(8,data);return
                if op==9:send(10,data);continue
                if op==10:pong=now;continue
                if op in (1,2):
                    if fragment is not None:raise ValueError('Nested message')
                    fragment=op;message=bytearray()
                elif fragment is None:raise ValueError('Unexpected continuation')
                message.extend(data)
                if len(message)>4096:raise ValueError('Message limit')
                if fin:
                    if fragment==1:message.decode('utf8')
                    # Server push protocol: no userId/room/job commands accepted.
                    send(8,struct.pack('!H',1003));return
        except ApiError:
            try:send(8,struct.pack('!H',1008))
            except OSError:pass
        except (ValueError,UnicodeError):
            try:send(8,struct.pack('!H',1002))
            except OSError:pass
        except (OSError,EOFError):pass
