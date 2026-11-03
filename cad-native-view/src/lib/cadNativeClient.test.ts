import { afterEach, describe, expect, it, vi } from 'vitest';
import { CadNativeClient, inferSourceFormat } from './cadNativeClient';
import type { JobEvent } from './jobEvents';
import type {
  NativeDocument,
  NativeFidelityReport,
  NativeJob,
  NativeMetrics,
} from '../types/converter';
const eventListeners = vi.hoisted(() => new Set<(event: JobEvent) => void>());
vi.mock('./jobEvents', () => ({
  jobEvents: () => ({
    subscribe: (listener: (event: JobEvent) => void) => {
      eventListeners.add(listener);
      queueMicrotask(() => listener({ type: 'ready' }));
      return () => eventListeners.delete(listener);
    },
  }),
}));

const sourceId = 'a'.repeat(32);
const jobId = 'b'.repeat(32);
const source: NativeDocument = {
  sourceVersionId: sourceId,
  formatForm: 'DWG',
  sha256: 'c'.repeat(64),
  bytes: 6,
  immutable: true,
  createdAt: '2026-10-24T00:00:00Z',
};
const metrics: NativeMetrics = {
  schemaVersion: 'layer-metrics-0.1',
  units: { unit: 'mm' },
  layers: [],
  complete: false,
  unsupportedTypes: { MULTILEADER: 1 },
};
const report: NativeFidelityReport = {
  formatForm: 'DWG',
  formatTo: 'THREEJSVIEW',
  sourceSha256: source.sha256,
  complete: false,
  autocadComparisonVerified: false,
  issues: [],
  metrics,
  export: { profile: 'diagnostic-analytic-0.1' },
  artifact: 'view.cadview',
};

function job(status: NativeJob['status']): NativeJob {
  return {
    id: jobId,
    status,
    createdAt: source.createdAt,
    sourceVersionId: sourceId,
    formatForm: 'DWG',
    formatTo: 'THREEJSVIEW',
    complete: false,
    autocadComparisonVerified: false,
    artifacts:
      status === 'succeeded'
        ? [
            {
              name: 'view.cadview',
              contentType: 'application/octet-stream',
              url: `/v1/jobs/${jobId}/artifacts/view.cadview`,
            },
            {
              name: 'report.json',
              contentType: 'application/json',
              url: `/v1/jobs/${jobId}/artifacts/report.json`,
            },
          ]
        : undefined,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('CadNativeClient direct converter contract', () => {
  it('uploads to MinIO and waits for job events without periodic HTTP polling', async () => {
    vi.useFakeTimers();
    const packet = new TextEncoder().encode('CADVIEW1test');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({ drawing: { id: sourceId }, uploadUrl: 'https://objects.example/upload' }, 201),
      )
      .mockResolvedValueOnce(json(source, 200))
      .mockResolvedValueOnce(json(job('queued'), 202))
      .mockImplementationOnce(async () => {
        queueMicrotask(() =>
          eventListeners.forEach((listener) => listener({ type: 'job.updated', jobId })),
        );
        return json(job('running'));
      })
      .mockResolvedValueOnce(json(job('succeeded')))
      .mockResolvedValueOnce(json(report))
      .mockResolvedValueOnce(new Response(packet));
    vi.stubGlobal('fetch', fetchMock);
    let transfer: FakeXHR | undefined;
    class FakeXHR {
      status = 200;
      withCredentials = true;
      url = '';
      method = '';
      body: File | undefined;
      upload = { onprogress: null as null | ((event: ProgressEvent) => void) };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      constructor() {
        transfer = this;
      }
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
      }
      send(body: File) {
        this.body = body;
        Promise.resolve().then(() => {
          this.upload.onprogress?.({ loaded: body.size, total: body.size } as ProgressEvent);
          this.onload?.();
        });
      }
      abort() {
        this.onabort?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXHR);

    const progress = vi.fn();
    const file = new File(['AC1032'], 'drawing.DWG');
    const promise = new CadNativeClient('/cad-api/').openDrawing(file, {
      onProgress: progress,
      pollIntervalMs: 100,
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.filename).toBe('drawing.DWG');
    expect(new Uint8Array(result.buffer)).toEqual(packet);
    expect(result.report.complete).toBe(false);
    expect(result.metrics.unsupportedTypes).toEqual({ MULTILEADER: 1 });
    const [uploadUrl, uploadInit] = fetchMock.mock.calls[0];
    expect(uploadUrl).toBe('/cad-api/v1/drawings/uploads');
    expect(JSON.parse(String(uploadInit?.body))).toEqual({
      filename: file.name,
      bytes: file.size,
      formatForm: 'DWG',
    });
    expect(uploadInit?.credentials).toBe('include');
    expect(transfer?.url).toBe('https://objects.example/upload');
    expect(transfer?.method).toBe('PUT');
    expect(transfer?.body).toBe(file);
    expect(transfer?.withCredentials).toBe(false);
    expect(fetchMock.mock.calls[1][0]).toBe(`/cad-api/v1/drawings/${sourceId}/complete-upload`);
    const request = {
      sourceVersionId: sourceId,
      formatForm: 'DWG',
      formatTo: 'THREEJSVIEW',
      mode: 'geometry',
      targetOptions: { profile: 'diagnostic-analytic-0.1' },
    };
    // Submission performs the server preflight; no separate round trip.
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      '/cad-api/v1/conversions/preflight',
    );
    expect(fetchMock.mock.calls[2][0]).toBe('/cad-api/v1/conversions');
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual(request);
    expect(fetchMock.mock.calls[3][0]).toBe(`/cad-api/v1/jobs/${jobId}`);
    expect(fetchMock.mock.calls[6][0]).toBe(`/cad-api/v1/jobs/${jobId}/artifacts/view.cadview`);
    expect(
      progress.mock.calls
        .map(([value]) => value.stage)
        .filter((stage, index, all) => index === 0 || stage !== all[index - 1]),
    ).toEqual(['uploading', 'preflight', 'queued', 'running', 'downloading', 'ready']);
  });

  it('refreshes an expired MinIO URL without sending account cookies to storage', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ url: 'https://objects.example/expired' }))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
      .mockResolvedValueOnce(json({ url: 'https://objects.example/fresh' }))
      .mockResolvedValueOnce(new Response('CADVIEW1'));
    vi.stubGlobal('fetch', fetchMock);
    const blob = await new CadNativeClient('/cad-api').downloadArtifact(
      job('succeeded'),
      'view.cadview',
    );
    expect(await blob.text()).toBe('CADVIEW1');
    expect(fetchMock.mock.calls[1][1]?.credentials).toBe('omit');
    expect(fetchMock.mock.calls[3][0]).toBe('https://objects.example/fresh');
  });

  it('exports a viewport snapshot with the actual THREEJSVIEW and DXF profile keys', async () => {
    const snapshot = new Blob(['{"schemaVersion":"threejsview-snapshot-v1"}']);
    const snapshotSource: NativeDocument = { ...source, formatForm: 'THREEJSVIEW' };
    const exportedJob: NativeJob = {
      ...job('succeeded'),
      formatForm: 'THREEJSVIEW',
      formatTo: 'DXF',
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(snapshotSource, 201))
      .mockResolvedValueOnce(json(exportedJob, 202))
      .mockResolvedValueOnce(json({ ...report, formatForm: 'THREEJSVIEW', formatTo: 'DXF' }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new CadNativeClient('/cad-api');
    const uploaded = await client.uploadDocument(snapshot, 'THREEJSVIEW');
    await client.convertSource(uploaded, 'DXF');
    expect(fetchMock.mock.calls[0][0]).toBe('/cad-api/v1/documents?formatForm=THREEJSVIEW');
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      sourceVersionId: sourceId,
      formatForm: 'THREEJSVIEW',
      formatTo: 'DXF',
      mode: 'geometry',
      targetOptions: { profile: 'ascii-ac1024-geometry-subset', version: 'AC1024' },
    });
  });

  it('preserves structured native errors and explains non-JSON proxy failures', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({ error: { code: 'UNSUPPORTED_DWG_VERSION', message: 'Decoder unavailable.' } }, 422),
      )
      .mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    const client = new CadNativeClient('/cad-api');
    await expect(client.capabilities()).rejects.toMatchObject({
      code: 'UNSUPPORTED_DWG_VERSION',
      status: 422,
      message: 'Decoder unavailable.',
    });
    await expect(client.capabilities()).rejects.toMatchObject({
      code: 'CONVERTER_ERROR',
      status: 502,
    });
    await expect(client.capabilities()).rejects.toMatchObject({ code: 'CONVERTER_UNAVAILABLE' });
  });

  it('surfaces failed jobs and aborts polling without inventing a server cancel route', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const client = new CadNativeClient('/cad-api');
    await expect(
      client.waitForJob({
        ...job('failed'),
        error: { code: 'SOURCE_HASH_MISMATCH', message: 'Immutable source changed.' },
      }),
    ).rejects.toMatchObject({ code: 'SOURCE_HASH_MISMATCH' });
    const controller = new AbortController();
    const promise = client.waitForJob(job('queued'), { signal: controller.signal });
    const assertion = expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await assertion;
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rebuilds artifact paths under the configured proxy and requires a published artifact', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('packet'));
    vi.stubGlobal('fetch', fetchMock);
    const client = new CadNativeClient('/cad-api');
    const published = job('succeeded');
    published.artifacts = [
      {
        name: 'view.cadview',
        contentType: 'application/octet-stream',
        url: 'https://unrelated.example/cadview',
      },
    ];
    await client.downloadArtifact(published, 'view.cadview');
    expect(fetchMock.mock.calls[0][0]).toBe(`/cad-api/v1/jobs/${jobId}/artifacts/view.cadview`);
    await expect(client.downloadArtifact(published, 'output.dxf')).rejects.toMatchObject({
      code: 'ARTIFACT_NOT_FOUND',
    });
    await expect(client.waitForJob('../other')).rejects.toMatchObject({ code: 'INVALID_JOB_ID' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight job snapshot between concurrent waiters', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => json(job('succeeded')));
    vi.stubGlobal('fetch', fetchMock);
    const client = new CadNativeClient('/cad-api');
    const [a, b] = await Promise.all([client.waitForJob(jobId), client.waitForJob(jobId)]);
    expect(a.status).toBe('succeeded');
    expect(b).not.toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported and empty inputs before calling the service', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    expect(inferSourceFormat('snapshot.cadview')).toBe('THREEJSVIEW');
    expect(inferSourceFormat('drawing.dxf')).toBe('DXF');
    expect(inferSourceFormat('drawing.pdf')).toBe('PDF');
    expect(inferSourceFormat('drawing.svg')).toBe('SVG');
    expect(() => inferSourceFormat('drawing.exe')).toThrow(/DWG/);
    await expect(
      new CadNativeClient('/cad-api').uploadDocument(new Blob(), 'DWG'),
    ).rejects.toMatchObject({
      code: 'EMPTY_FILE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses socket progress without fetching each tick and ignores stale generations', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ ...job('running'), generation: 2, progressRevision: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController(),
      onProgress = vi.fn();
    const promise = new CadNativeClient('/cad-api').waitForJob(
      { ...job('queued'), generation: 2 },
      { signal: controller.signal, onProgress },
    );
    const assertion = expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const progress = {
      phase: 'compiling' as const,
      stage: 'display',
      completed: 100,
      total: 200,
      percent: 50,
      resumable: true,
      updatedAt: '2026-10-27T00:00:00Z',
    };
    for (const listener of eventListeners)
      listener({
        type: 'job.updated',
        jobId,
        status: 'running',
        generation: 2,
        progressRevision: 2,
        progress,
      });
    const count = onProgress.mock.calls.length;
    for (const listener of eventListeners)
      listener({
        type: 'job.updated',
        jobId,
        status: 'running',
        generation: 1,
        progressRevision: 99,
        progress,
      });
    expect(onProgress.mock.calls).toHaveLength(count);
    expect(onProgress.mock.calls.at(-1)?.[0].job.progress.completed).toBe(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    controller.abort();
    await assertion;
  });

  it.each([
    { generation: 1, revision: 9 },
    { generation: 2, revision: 1 },
  ])('ignores an old HTTP terminal snapshot after a newer event: %j', async (stale) => {
    let release!: (response: Response) => void;
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(
        json({ ...job('succeeded'), generation: 2, revision: 3, progressRevision: 1 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const onProgress = vi.fn();
    let settled = false;
    const promise = new CadNativeClient('/cad-api')
      .waitForJob(jobId, { onProgress })
      .then((value) => {
        settled = true;
        return value;
      });
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const listener of eventListeners)
      listener({
        type: 'job.updated',
        jobId,
        status: 'running',
        generation: 2,
        revision: 2,
        progressRevision: 1,
        progress: {
          phase: 'compiling',
          stage: 'display',
          completed: 1,
          total: 2,
          percent: 50,
          resumable: true,
          updatedAt: '2026-10-27T00:00:00Z',
        },
      });
    release(json({ ...job('succeeded'), ...stale }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);
    for (const listener of eventListeners)
      listener({ type: 'job.updated', jobId, status: 'succeeded', generation: 2 });
    expect((await promise).generation).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
