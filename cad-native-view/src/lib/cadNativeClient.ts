import { i18n } from '../i18n';
import { uploadToObjectStore, UploadTransferError } from './uploadTransfer';
import { jobEvents } from './jobEvents';
import { jobProgressMessage } from './jobProgress';
import type {
  NativeArtifactName,
  NativeCapabilities,
  NativeConversionRequest,
  NativeConversionResult,
  NativeDocument,
  NativeDrawingResult,
  NativeFidelityReport,
  NativeJob,
  NativeOperationOptions,
  NativePreflight,
  NativeSourceFormat,
  NativeTargetFormat,
  NativeTargetOptions,
} from '../types/converter';
import type { StoredDrawing } from './accountClient';

const MAX_UPLOAD_BYTES = 128 * 1024 * 1024;
const JOB_ID = /^[0-9a-f]{32}$/;
const TARGET_PROFILES: Record<NativeTargetFormat, NativeTargetOptions> = {
  DWG: { profile: 'ac1032-edited-scene-geometry-v1', version: 'AC1032' },
  SVG: { profile: 'static-2d-subset', paper: true },
  DXF: { profile: 'ascii-ac1024-geometry-subset', version: 'AC1024' },
  THREEJSVIEW: { profile: 'diagnostic-analytic-0.1' },
  PDF: { profile: 'vector-pdf-2d-subset' },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Operation cancelled', 'AbortError');
  }
}

export class CadNativeError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'CadNativeError';
    this.code = code;
    this.status = status;
  }
}

export function inferSourceFormat(filename: string): NativeSourceFormat {
  const extension = filename.split('.').pop()?.toLowerCase();
  if (extension === 'dwg') return 'DWG';
  if (extension === 'dxf') return 'DXF';
  if (extension === 'svg') return 'SVG';
  if (extension === 'pdf') return 'PDF';
  if (extension === 'dwf') return 'DWF';
  if (extension === 'dwfx') return 'DWFx';
  if (extension === 'cadview' || extension === 'json') return 'THREEJSVIEW';
  throw new CadNativeError('UNSUPPORTED_FORMAT', i18n.t('error.UNSUPPORTED_FORMAT'));
}

/** Calls cad-native-converter directly. No legacy backend or cloud SDK is used. */
export class CadNativeClient {
  readonly baseUrl: string;

  constructor(baseUrl = import.meta.env.VITE_CAD_CONVERTER_URL || '/cad-api') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    aborted(init.signal ?? undefined);
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        credentials: 'include',
        headers: { 'X-CAD-Request': '1', ...init.headers },
        cache: 'no-store',
      });
    } catch (error) {
      aborted(init.signal ?? undefined);
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new CadNativeError(
        'CONVERTER_UNAVAILABLE',
        'Cannot reach cad-native-converter. Start it with "py -m cad_native.server" and check the converter URL/proxy.',
      );
    }
    if (response.ok) return response;
    if (response.status === 401) window.dispatchEvent(new Event('cad-session-expired'));

    let detail: unknown;
    try {
      detail = await response.json();
    } catch {
      // Proxy failures can return HTML instead of the service error envelope.
    }
    const body = isRecord(detail) && isRecord(detail.error) ? detail.error : detail;
    const code = isRecord(body) && typeof body.code === 'string' ? body.code : 'CONVERTER_ERROR';
    const message =
      isRecord(body) && typeof body.message === 'string'
        ? body.message
        : `cad-native-converter returned HTTP ${response.status}.`;
    throw new CadNativeError(code, message, response.status);
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.request(path, init);
    try {
      return (await response.json()) as T;
    } catch {
      throw new CadNativeError('INVALID_RESPONSE', 'The converter returned invalid JSON.');
    }
  }

  // Concurrent waiters for one job (upload flow, library row, notifications)
  // share a single in-flight GET instead of issuing identical snapshots.
  private inflight = new Map<string, Promise<unknown>>();

  private shared<T>(path: string, signal?: AbortSignal): Promise<T> {
    aborted(signal);
    let pending = this.inflight.get(path) as Promise<T> | undefined;
    if (!pending) {
      pending = this.json<T>(path).finally(() => this.inflight.delete(path));
      this.inflight.set(path, pending);
    }
    const request = pending;
    return new Promise<T>((resolve, reject) => {
      const abort = () =>
        reject(signal?.reason ?? new DOMException('Operation cancelled', 'AbortError'));
      signal?.addEventListener('abort', abort, { once: true });
      request.then(
        (value) => {
          signal?.removeEventListener('abort', abort);
          resolve(structuredClone(value));
        },
        (error) => {
          signal?.removeEventListener('abort', abort);
          reject(error);
        },
      );
    });
  }

  private jobPath(id: string): string {
    if (!JOB_ID.test(id)) throw new CadNativeError('INVALID_JOB_ID', 'Invalid converter job ID.');
    return `/v1/jobs/${id}`;
  }

  health(signal?: AbortSignal): Promise<{ status: 'ok' | 'unavailable' }> {
    return this.json('/healthz', { signal });
  }

  capabilities(signal?: AbortSignal): Promise<NativeCapabilities> {
    return this.json('/v1/capabilities', { signal });
  }

  async uploadDocument(
    content: Blob,
    format: NativeSourceFormat,
    signal?: AbortSignal,
  ): Promise<NativeDocument> {
    if (!content.size) throw new CadNativeError('EMPTY_FILE', 'The drawing file is empty.');
    if (content.size > MAX_UPLOAD_BYTES) {
      throw new CadNativeError(
        'INPUT_LIMIT_EXCEEDED',
        'The converter accepts files up to 128 MiB.',
      );
    }
    // A Blob supplies a known length. The browser supplies Content-Length;
    // multipart, base64 and manually setting that forbidden header are unnecessary.
    const result = await this.json<NativeDocument>(`/v1/documents?formatForm=${format}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: content,
      signal,
    });
    if (!JOB_ID.test(result.sourceVersionId)) {
      throw new CadNativeError(
        'INVALID_RESPONSE',
        'The converter did not return a source version ID.',
      );
    }
    return result;
  }

  preflight(request: NativeConversionRequest, signal?: AbortSignal): Promise<NativePreflight> {
    return this.json('/v1/conversions/preflight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  }

  submitConversion(request: NativeConversionRequest, signal?: AbortSignal): Promise<NativeJob> {
    return this.json('/v1/conversions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  }

  async waitForJob(
    initial: NativeJob | string,
    options: NativeOperationOptions = {},
  ): Promise<NativeJob> {
    const { signal, onProgress, timeoutMs } = options;
    const id = typeof initial === 'string' ? initial : initial.id;
    const path = this.jobPath(id);
    let latestJob = typeof initial === 'string' ? undefined : initial;
    let knownGeneration = latestJob?.generation ?? 0;
    let knownRevision = latestJob?.revision ?? 0;
    let knownProgressRevision = latestJob?.progressRevision ?? 0;
    aborted(signal);
    if (typeof initial !== 'string' && initial.status === 'succeeded') return initial;
    if (typeof initial !== 'string' && initial.status === 'failed')
      throw new CadNativeError(
        initial.error?.code ?? 'CONVERSION_FAILED',
        initial.error?.message ?? i18n.t('account.genericError'),
      );
    if (
      typeof initial !== 'string' &&
      (initial.status === 'queued' || initial.status === 'running')
    )
      onProgress?.({
        stage: initial.status,
        message: initial.progress
          ? jobProgressMessage(initial.progress)
          : i18n.t(`progress.${initial.status}`),
        job: initial,
      });
    return new Promise<NativeJob>((resolve, reject) => {
      let pending = false,
        again = false,
        done = false;
      let retries = 0;
      let recovery: ReturnType<typeof setTimeout> | undefined;
      let unsubscribe = () => {};
      const finish = (error?: unknown, job?: NativeJob) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(recovery);
        unsubscribe();
        signal?.removeEventListener('abort', cancel);
        if (error) reject(error);
        else resolve(job!);
      };
      const cancel = () =>
        finish(signal?.reason ?? new DOMException('Operation cancelled', 'AbortError'));
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(
              () => finish(new CadNativeError('JOB_TIMEOUT', i18n.t('account.jobTimeout'))),
              timeoutMs,
            );
      const refresh = async () => {
        if (done) return;
        if (pending) {
          again = true;
          return;
        }
        pending = true;
        try {
          const job = await this.shared<NativeJob>(path, signal);
          const generation = job.generation ?? 0;
          if (
            generation < knownGeneration ||
            (generation === knownGeneration &&
              ((job.revision !== undefined && job.revision < knownRevision) ||
                (job.progressRevision !== undefined &&
                  job.progressRevision < knownProgressRevision)))
          )
            return;
          if (generation > knownGeneration) {
            knownRevision = 0;
            knownProgressRevision = 0;
          }
          knownGeneration = job.generation ?? 0;
          knownRevision = Math.max(knownRevision, job.revision ?? 0);
          knownProgressRevision = Math.max(knownProgressRevision, job.progressRevision ?? 0);
          latestJob = job;
          if (done) return;
          if (job.status === 'succeeded') {
            finish(undefined, job);
            return;
          }
          if (job.status === 'failed') {
            finish(
              new CadNativeError(
                job.error?.code ?? 'CONVERSION_FAILED',
                job.error?.message ?? i18n.t('account.genericError'),
              ),
            );
            return;
          }
          if (job.status !== 'queued' && job.status !== 'running') {
            finish(new CadNativeError('INVALID_RESPONSE', 'Invalid job status'));
            return;
          }
          onProgress?.({
            stage: job.status,
            message: job.progress
              ? jobProgressMessage(job.progress)
              : i18n.t(`progress.${job.status}`),
            job,
          });
        } catch (error) {
          if (
            !signal?.aborted &&
            (!(error instanceof CadNativeError) || !error.status || error.status >= 500) &&
            retries++ < 3
          ) {
            onProgress?.({ stage: 'running', message: i18n.t('account.reconnecting') });
            recovery = setTimeout(() => void refresh(), 1000 * retries);
          } else finish(error);
        } finally {
          pending = false;
          if (again) {
            again = false;
            void refresh();
          }
        }
      };
      unsubscribe = jobEvents(this.baseUrl).subscribe((event) => {
        if (event.type === 'disconnected')
          onProgress?.({ stage: 'running', message: i18n.t('account.reconnecting') });
        if (
          event.type === 'job.updated' &&
          event.jobId === id &&
          event.progress &&
          (event.status === 'queued' || event.status === 'running')
        ) {
          const generation = event.generation ?? 0;
          if (
            generation < knownGeneration ||
            (generation === knownGeneration &&
              ((event.revision !== undefined && event.revision < knownRevision) ||
                (event.progressRevision !== undefined &&
                  event.progressRevision < knownProgressRevision)))
          )
            return;
          if (generation > knownGeneration) {
            knownRevision = 0;
            knownProgressRevision = 0;
          }
          knownGeneration = generation;
          knownRevision = Math.max(knownRevision, event.revision ?? 0);
          knownProgressRevision = Math.max(knownProgressRevision, event.progressRevision ?? 0);
          if (latestJob)
            latestJob = {
              ...latestJob,
              status: event.status,
              generation,
              revision: event.revision ?? latestJob.revision,
              progress: event.progress,
              progressRevision: event.progressRevision,
            };
          onProgress?.({
            stage: event.status,
            message: jobProgressMessage(event.progress),
            job: latestJob,
          });
          return;
        }
        if (event.type === 'ready' || (event.type === 'job.updated' && event.jobId === id))
          void refresh();
      });
      signal?.addEventListener('abort', cancel, { once: true });
      // ready is delivered after ownership-checked connection registration;
      // the first snapshot then covers jobs completed before subscription.
    });
  }

  async downloadArtifact(
    job: NativeJob,
    name: NativeArtifactName,
    signal?: AbortSignal,
  ): Promise<Blob> {
    if (job.status !== 'succeeded' || !job.artifacts?.some((artifact) => artifact.name === name)) {
      throw new CadNativeError('ARTIFACT_NOT_FOUND', `The conversion did not publish ${name}.`);
    }
    // The authenticated converter returns a short-lived MinIO URL in account mode.
    const response = await this.request(`${this.jobPath(job.id)}/artifacts/${name}`, { signal });
    if (response.headers.get('content-type')?.includes('application/json')) {
      const signed = (await response.json()) as { url?: string };
      if (!signed.url) return new Blob([JSON.stringify(signed)], { type: 'application/json' });
      let object = await fetch(signed.url, { signal, credentials: 'omit', cache: 'no-store' });
      if (object.status === 403) {
        const refreshed = await this.json<{ url: string }>(
          `${this.jobPath(job.id)}/artifacts/${name}`,
          { signal },
        );
        object = await fetch(refreshed.url, { signal, credentials: 'omit' });
      }
      if (!object.ok)
        throw new CadNativeError('DOWNLOAD_FAILED', i18n.t('account.downloadError'), object.status);
      return object.blob();
    }
    return response.blob();
  }

  async artifactJson<T>(
    job: NativeJob,
    name: NativeArtifactName,
    signal?: AbortSignal,
  ): Promise<T> {
    const artifact = await this.downloadArtifact(job, name, signal);
    try {
      return JSON.parse(await artifact.text()) as T;
    } catch {
      throw new CadNativeError(
        'INVALID_ARTIFACT',
        `The converter returned invalid JSON in ${name}.`,
      );
    }
  }

  async convertSource(
    source: NativeDocument,
    target: NativeTargetFormat,
    options: NativeOperationOptions = {},
  ): Promise<NativeConversionResult> {
    const { signal, onProgress, targetOptions } = options;
    const request: NativeConversionRequest = {
      sourceVersionId: source.sourceVersionId,
      formatForm: source.formatForm,
      formatTo: target,
      mode: 'geometry',
      targetOptions: { ...TARGET_PROFILES[target], ...targetOptions },
    };
    onProgress?.({ stage: 'preflight', message: i18n.t('progress.preflight') });
    // POST /v1/conversions runs the same server-side preflight and source
    // checks with the same error codes; a separate preflight round trip only
    // delayed queueing.
    const queued = await this.submitConversion(request, signal);
    const job = await this.waitForJob(queued, options);
    onProgress?.({ stage: 'downloading', message: i18n.t('progress.downloading'), job });
    const report = await this.artifactJson<NativeFidelityReport>(job, 'report.json', signal);
    return { source, job, report, metrics: report.metrics };
  }

  async openDrawing(
    file: File,
    options: NativeOperationOptions = {},
  ): Promise<NativeDrawingResult> {
    const { signal, onProgress } = options;
    const source = await this.uploadDrawing(file, options);
    const result = await this.convertSource(source, 'THREEJSVIEW', options);
    const artifact = await this.downloadArtifact(result.job, 'view.cadview', signal);
    const buffer = await artifact.arrayBuffer();
    aborted(signal);
    onProgress?.({ stage: 'ready', message: i18n.t('progress.ready'), job: result.job });
    return { ...result, filename: file.name, buffer };
  }

  async uploadDrawing(
    file: File,
    options: NativeOperationOptions = {},
    fileId?: string,
  ): Promise<NativeDocument> {
    const { signal, onProgress } = options;
    const format = inferSourceFormat(file.name);
    if (!file.size) throw new CadNativeError('EMPTY_FILE', 'The drawing file is empty.');
    if (file.size > MAX_UPLOAD_BYTES)
      throw new CadNativeError(
        'INPUT_LIMIT_EXCEEDED',
        'The converter accepts files up to 128 MiB.',
      );
    onProgress?.({
      stage: 'uploading',
      message: i18n.t('account.uploadProgress', { name: file.name }),
    });
    const upload = await this.json<{ drawing: StoredDrawing; uploadUrl: string }>(
      '/v1/drawings/uploads',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          filename: file.name,
          bytes: file.size,
          formatForm: format,
          ...(fileId ? { fileId } : {}),
        }),
      },
    );
    const drawingId = upload.drawing.fileId || upload.drawing.id;
    const reportUpload = (loadedBytes: number, totalBytes: number) =>
      onProgress?.({
        stage: 'uploading',
        message: i18n.t('account.uploadProgress', { name: file.name }),
        drawingId,
        loadedBytes,
        totalBytes,
        uploadPercent: Math.min(100, Math.floor((loadedBytes / Math.max(1, totalBytes)) * 100)),
      });
    reportUpload(0, file.size);
    try {
      await uploadToObjectStore(upload.uploadUrl, file, signal, reportUpload);
    } catch (error) {
      if (error instanceof UploadTransferError)
        throw new CadNativeError('UPLOAD_FAILED', i18n.t('account.uploadError'), error.status);
      throw error;
    }
    onProgress?.({ stage: 'preflight', message: i18n.t('account.verifying'), drawingId });
    const source = await this.json<NativeDocument>(
      `/v1/drawings/${upload.drawing.id}/complete-upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal,
      },
    );
    return source;
  }

  async ensureDrawingConversion(
    drawing: Pick<StoredDrawing, 'id' | 'sourceVersionId'>,
    options: NativeOperationOptions = {},
  ): Promise<NativeJob> {
    return this.json<NativeJob>(
      `/v1/drawings/${drawing.sourceVersionId || drawing.id}/conversions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false }),
        signal: options.signal,
      },
    );
  }

  async openStoredDrawing(
    id: string,
    options: NativeOperationOptions = {},
    version?: string,
  ): Promise<NativeDrawingResult> {
    const { signal, onProgress } = options;
    const drawing = await this.json<StoredDrawing>(
      `/v1/drawings/${encodeURIComponent(id)}${version ? `?version=${encodeURIComponent(version)}` : ''}`,
      {
        signal,
      },
    );
    if (!drawing.currentJobId && !['uploaded', 'queued', 'converting'].includes(drawing.status))
      throw new CadNativeError('NOT_READY', i18n.t('account.sourceNotReady'));
    // Independent requests overlap: source metadata with the job wait, and
    // the report with the viewer packet download.
    const sourceRequest = this.json<NativeDocument>(
      `/v1/documents/${drawing.sourceVersionId || id}`,
      { signal },
    );
    sourceRequest.catch(() => {});
    const resumed = ['uploaded', 'queued', 'converting'].includes(drawing.status)
      ? await this.ensureDrawingConversion(drawing, options)
      : null;
    const activeJob = resumed?.id || drawing.currentJobId;
    if (!activeJob) throw new CadNativeError('NOT_READY', i18n.t('account.sourceNotReady'));
    let job: NativeJob;
    if (!resumed && drawing.status === 'ready') {
      // A published drawing needs one snapshot, not the event-socket handshake.
      const snapshot = await this.shared<NativeJob>(this.jobPath(activeJob), signal);
      job = snapshot.status === 'succeeded' ? snapshot : await this.waitForJob(snapshot, options);
    } else job = await this.waitForJob(activeJob, options);
    onProgress?.({ stage: 'downloading', message: i18n.t('account.downloading'), job });
    const [source, report, buffer] = await Promise.all([
      sourceRequest,
      this.artifactJson<NativeFidelityReport>(job, 'report.json', signal),
      this.downloadArtifact(job, 'view.cadview', signal).then((blob) => blob.arrayBuffer()),
    ]);
    return { source, job, report, metrics: report.metrics, filename: drawing.filename, buffer };
  }
}

export const cadNativeClient = new CadNativeClient();
