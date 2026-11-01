/** Recognized source keys; capabilities determines which readers are implemented. */
export type NativeSourceFormat = 'DWG' | 'DXF' | 'THREEJSVIEW' | 'SVG' | 'PDF' | 'DWF' | 'DWFx';
export type NativeTargetFormat = 'SVG' | 'DXF' | 'THREEJSVIEW' | 'PDF' | 'DWG';
export type NativeFormat = NativeSourceFormat | NativeTargetFormat | 'DWF' | 'DWFx' | 'PDF';

export interface NativeDocument {
  sourceVersionId: string;
  formatForm: NativeSourceFormat;
  bytes: number;
  sha256: string;
  createdAt: string;
  immutable: boolean;
}

export interface NativeTargetOptions {
  profile?:
    | 'static-2d-subset'
    | 'ascii-ac1024-geometry-subset'
    | 'ac1032-edited-scene-geometry-v1'
    | 'diagnostic-analytic-0.1'
    | 'vector-pdf-2d-subset';
  paper?: boolean;
  version?: 'AC1024' | 'AC1032';
  curveTolerance?: { value: number; unit: string };
}

export interface NativeConversionRequest {
  sourceVersionId: string;
  /** This spelling is the converter's actual public API key. */
  formatForm: NativeSourceFormat;
  formatTo: NativeTargetFormat;
  mode?: 'geometry' | 'presentation';
  targetOptions?: NativeTargetOptions;
}

export interface NativePreflight {
  ready: boolean;
  formatForm: NativeSourceFormat;
  formatTo: NativeTargetFormat;
  sourceVersionId: string;
  complete: boolean;
  autocadComparisonVerified: boolean;
  warnings: string[];
}

export interface NativeErrorDetail {
  code: string;
  message: string;
}

export type NativeArtifactName =
  | `tile-${string}.cadview`
  | 'drawing.json'
  | 'layers.json'
  | 'blocks.json'
  | 'inserts.json'
  | 'report.json'
  | 'preview.svg'
  | 'output.svg'
  | 'output.dxf'
  | 'output.dwg'
  | 'output.pdf'
  | 'view.cadview'
  | 'metrics.json';

export interface NativeArtifact {
  name: NativeArtifactName;
  contentType: string;
  url: string;
}

export interface NativeJobProgress {
  phase: 'downloading' | 'parsing' | 'parsed' | 'compiling' | 'writing' | 'publishing';
  stage: string;
  completed: number;
  total: number | null;
  percent: number | null;
  unit?: string;
  resumable: boolean;
  updatedAt: string;
  resumedFrom?: { phase: string; completed: number };
}

export interface NativeJob {
  progress?: NativeJobProgress;
  progressRevision?: number;
  resumeCount?: number;
  resumePending?: boolean;
  generation?: number;
  revision?: number;
  id: string;
  kind?: 'conversion';
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  sourceVersionId: string;
  sourceSha256?: string;
  formatForm: NativeSourceFormat;
  formatTo: NativeTargetFormat;
  complete: boolean;
  autocadComparisonVerified: boolean;
  statusUrl?: string;
  artifacts?: NativeArtifact[];
  error?: NativeErrorDetail;
}

export type NativePoint = [number, number, number];

export interface NativeLayerMetric {
  layerId: string;
  name: string;
  totalLength3d: number | null;
  totalMeasuredLength3d: number;
  measuredOccurrences: number;
  unsupportedOccurrences: number;
  numericalErrorBound: number;
  bounds: [NativePoint, NativePoint] | null;
  complete: boolean;
}

export interface NativeMetrics {
  schemaVersion: string;
  units: { unit?: string; [key: string]: unknown };
  layers: NativeLayerMetric[];
  complete: boolean;
  unsupportedTypes: Record<string, number>;
  policy?: Record<string, unknown>;
}

export interface NativeFidelityReport {
  formatForm: NativeSourceFormat;
  formatTo: NativeTargetFormat;
  sourceSha256: string;
  complete: boolean;
  autocadComparisonVerified: boolean;
  issues: unknown[];
  metrics: NativeMetrics;
  export: Record<string, unknown>;
  artifact: NativeArtifactName;
}

export interface NativeCapabilities {
  engine: string;
  complete: boolean;
  autocadComparisonVerified: boolean;
  schemaVersion: string;
  sourceReaders: NativeSourceFormat[];
  targetWriters: NativeTargetFormat[];
  formatKeys: NativeFormat[];
  operations: Record<string, boolean>;
  versions: {
    header: string;
    autocad: string;
    recognized: boolean;
    read: 'partial' | 'not-implemented';
    svg: 'partial' | 'not-implemented';
    write: boolean;
  }[];
  limits: { maxUploadBytes: number; jobTimeoutSeconds: number; workers: number };
}

export interface NativeProgress {
  stage: 'uploading' | 'preflight' | 'queued' | 'running' | 'downloading' | 'ready';
  message: string;
  job?: NativeJob;
  drawingId?: string;
  loadedBytes?: number;
  totalBytes?: number;
  uploadPercent?: number;
}

export interface NativeOperationOptions {
  signal?: AbortSignal;
  onProgress?: (progress: NativeProgress) => void;
  pollIntervalMs?: number;
  timeoutMs?: number;
  targetOptions?: NativeTargetOptions;
}

export interface NativeConversionResult {
  source: NativeDocument;
  job: NativeJob;
  report: NativeFidelityReport;
  metrics: NativeMetrics;
}

export interface NativeDrawingResult extends NativeConversionResult {
  filename: string;
  buffer: ArrayBuffer;
}
