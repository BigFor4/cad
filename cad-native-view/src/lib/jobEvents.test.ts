// Lifecycle tests exercise the browser transport without exposing session cookies.
import { afterEach, expect, it, vi } from 'vitest';
import { jobEvents, stopJobEvents } from './jobEvents';

class Socket {
  static instances: Socket[] = [];
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  onerror?: () => void;
  constructor(public url: URL) {
    Socket.instances.push(this);
  }
  close() {
    this.onclose?.({ code: 1000 });
  }
  message(type: string) {
    this.onmessage?.({ data: JSON.stringify({ type }) });
  }
}
function setup() {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('location', { href: 'https://cad.example/files' });
  vi.stubGlobal('window', new EventTarget());
  Socket.instances = [];
}
afterEach(() => {
  stopJobEvents();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shares one secure socket, delivers ready to late subscribers and releases the last subscription', async () => {
  setup();
  const hub = jobEvents('/shared-api'),
    a = vi.fn(),
    b = vi.fn();
  const offA = hub.subscribe(a);
  expect(Socket.instances[0].url.href).toBe('wss://cad.example/shared-api/v1/events');
  Socket.instances[0].message('ready');
  const offB = hub.subscribe(b);
  await Promise.resolve();
  expect(b).toHaveBeenCalledWith({ type: 'ready' });
  offA();
  await vi.advanceTimersByTimeAsync(200);
  expect(Socket.instances).toHaveLength(1);
  Socket.instances[0].message('job.updated');
  expect(a).toHaveBeenCalledTimes(1);
  expect(b).toHaveBeenLastCalledWith({ type: 'job.updated' });
  offB();
  await vi.advanceTimersByTimeAsync(200);
  hub.subscribe(a);
  expect(Socket.instances).toHaveLength(2);
});

it('reconnects with backoff and requires a new ready snapshot after disconnection', async () => {
  setup();
  const listener = vi.fn();
  jobEvents('/recover-api').subscribe(listener);
  Socket.instances[0].message('ready');
  Socket.instances[0].close();
  expect(listener).toHaveBeenLastCalledWith({ type: 'disconnected' });
  await vi.advanceTimersByTimeAsync(800);
  expect(Socket.instances).toHaveLength(2);
  expect(listener).toHaveBeenCalledTimes(2);
  Socket.instances[1].message('ready');
  expect(listener).toHaveBeenLastCalledWith({ type: 'ready' });
});

it('expires a revoked session without reconnecting', async () => {
  setup();
  const expired = vi.fn();
  window.addEventListener('cad-session-expired', expired);
  jobEvents('/revoked-api').subscribe(vi.fn());
  Socket.instances[0].onclose?.({ code: 1008 });
  await vi.advanceTimersByTimeAsync(30000);
  expect(expired).toHaveBeenCalledTimes(1);
  expect(Socket.instances).toHaveLength(1);
});
