/** Signed PUT with real byte progress. Authentication stays in the signed URL. */
export class UploadTransferError extends Error {
  constructor(readonly status: number) {
    super('Object-store upload failed');
  }
}
export function uploadToObjectStore(
  url: string,
  file: File,
  signal?: AbortSignal,
  progress?: (loaded: number, total: number) => void,
): Promise<void> {
  if (signal?.aborted)
    return Promise.reject(signal.reason ?? new DOMException('Upload cancelled', 'AbortError'));
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const abort = () => request.abort();
    request.open('PUT', url);
    request.withCredentials = false;
    request.upload.onprogress = (event) => progress?.(Math.min(file.size, event.loaded), file.size);
    request.onload = () => {
      cleanup();
      if (request.status >= 200 && request.status < 300) {
        progress?.(file.size, file.size);
        resolve();
      } else reject(new UploadTransferError(request.status));
    };
    request.onerror = () => {
      cleanup();
      reject(new UploadTransferError(request.status));
    };
    request.onabort = () => {
      cleanup();
      reject(signal?.reason ?? new DOMException('Upload cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', abort, { once: true });
    request.send(file);
  });
}
