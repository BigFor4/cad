/** One authenticated user-room connection per API endpoint and browser tab. */
import type { NativeJobProgress } from '../types/converter';
export interface JobEvent {
  type: 'ready' | 'job.updated' | 'library.updated' | 'disconnected';
  jobId?: string;
  status?: string;
  generation?: number;
  revision?: number;
  progress?: NativeJobProgress;
  progressRevision?: number;
  sourceVersionId?: string;
}
type Listener = (event: JobEvent) => void;
class JobEvents {
  private listeners = new Set<Listener>();
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private closing?: ReturnType<typeof setTimeout>;
  private delay = 500;
  private ready = false;
  constructor(private base: string) {}
  subscribe(listener: Listener) {
    clearTimeout(this.closing);
    this.listeners.add(listener);
    if (this.ready)
      queueMicrotask(() => {
        if (this.listeners.has(listener)) listener({ type: 'ready' });
      });
    this.connect();
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.closing = setTimeout(() => this.stop(), 100);
    };
  }
  private connect() {
    if (this.socket || this.retry || !this.listeners.size) return;
    const url = new URL(this.base + '/v1/events', location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onmessage = ({ data }) => {
      let event: JobEvent;
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (!['ready', 'job.updated', 'library.updated'].includes(event.type)) return;
      if (event.type === 'ready') {
        this.ready = true;
        this.delay = 500;
      }
      for (const listener of this.listeners) listener(event);
    };
    socket.onclose = ({ code }) => {
      if (this.socket !== socket) return;
      this.ready = false;
      this.socket = undefined;
      for (const listener of this.listeners) listener({ type: 'disconnected' });
      if (code === 1008) window.dispatchEvent(new Event('cad-session-expired'));
      if (!this.listeners.size || code === 1008) return;
      this.retry = setTimeout(
        () => {
          this.retry = undefined;
          this.connect();
        },
        this.delay + Math.random() * 200,
      );
      this.delay = Math.min(15000, this.delay * 2);
    };
    socket.onerror = () => socket.close();
  }
  stop(clear = false) {
    if (clear) this.listeners.clear();
    clearTimeout(this.retry);
    this.retry = undefined;
    this.ready = false;
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }
}
const hubs = new Map<string, JobEvents>();
export function jobEvents(base = import.meta.env.VITE_CAD_CONVERTER_URL || '/cad-api') {
  base = base.replace(/\/+$/, '');
  if (!hubs.has(base)) hubs.set(base, new JobEvents(base));
  return hubs.get(base)!;
}
export function stopJobEvents() {
  for (const hub of hubs.values()) hub.stop(true);
}
