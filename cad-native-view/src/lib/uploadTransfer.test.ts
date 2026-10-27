import { afterEach, describe, it, expect, vi } from 'vitest';
import { uploadToObjectStore, UploadTransferError } from './uploadTransfer';
class Transfer {
  static last: Transfer;
  status = 200;
  withCredentials = true;
  upload = { onprogress: null as null | ((event: ProgressEvent) => void) };
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  onabort: null | (() => void) = null;
  body: File | undefined;
  constructor() {
    Transfer.last = this;
  }
  open = vi.fn();
  send(file: File) {
    this.body = file;
  }
  abort() {
    this.onabort?.();
  }
}
afterEach(() => vi.unstubAllGlobals());
describe('raw signed upload', () => {
  it('reports actual bytes without account credentials', async () => {
    vi.stubGlobal('XMLHttpRequest', Transfer);
    const file = new File(['12345678'], 'drawing.dwg'),
      progress = vi.fn(),
      done = uploadToObjectStore('https://objects.example/signed', file, undefined, progress),
      xhr = Transfer.last;
    expect(xhr.open).toHaveBeenCalledWith('PUT', 'https://objects.example/signed');
    expect(xhr.withCredentials).toBe(false);
    expect(xhr.body).toBe(file);
    xhr.upload.onprogress?.({ loaded: 2, total: 8 } as ProgressEvent);
    expect(progress).toHaveBeenLastCalledWith(2, 8);
    xhr.onload?.();
    await done;
    expect(progress).toHaveBeenLastCalledWith(8, 8);
  });
  it('abort rejects rather than completing a partial upload', async () => {
    vi.stubGlobal('XMLHttpRequest', Transfer);
    const signal = new AbortController(),
      done = uploadToObjectStore('/signed', new File(['test'], 'x.dwg'), signal.signal);
    const result = expect(done).rejects.toMatchObject({ name: 'AbortError' });
    signal.abort();
    await result;
  });
  it('HTTP errors retain their status for the UI', async () => {
    vi.stubGlobal('XMLHttpRequest', Transfer);
    const done = uploadToObjectStore('/signed', new File(['test'], 'x.dwg'));
    Transfer.last.status = 403;
    Transfer.last.onload?.();
    await expect(done).rejects.toBeInstanceOf(UploadTransferError);
  });
});
