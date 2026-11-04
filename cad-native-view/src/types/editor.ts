export interface EditorLayer {
  id: string;
  name: string;
  visible: boolean;
  count: number;
  color: string;
  children?: EditorLayerNode[];
}
export interface EditorLayerNode {
  id: string;
  name: string;
  visible?: boolean;
  mixed?: boolean;
  children?: EditorLayerNode[];
}

export interface EditorSelection {
  id: string;
  name: string;
  type: string;
  layer: string;
  handle: string;
  visible: boolean;
}

export type SnapMode =
  | 'endpoint'
  | 'midpoint'
  | 'intersection'
  | 'apparentIntersection'
  | 'extension'
  | 'geometricCenter'
  | 'center'
  | 'tangent'
  | 'quadrant'
  | 'division'
  | 'perpendicular'
  | 'node'
  | 'nearest'
  | 'parallel'
  | 'insertion';
export interface EditorDraftingSettings {
  backgroundColor: string;
  grid: boolean;
  ortho: boolean;
  polar: boolean;
  polarAngle: number;
  snap: boolean;
  snapModes: Record<SnapMode, boolean>;
  snapTolerance: number;
  tracking: boolean;
  dynamicInput: boolean;
  lengthInput: boolean;
  navigation: 'pan' | 'orbit';
  crosshair: number;
  eraserSize: number;
  arcMethod: string;
}
export interface EditorPoint {
  x: number;
  y: number;
}
export interface DrawingCommandGuide {
  command: string;
  alias: string;
  name: string;
  syntax: string;
  description: string;
  category: string;
  tool?: string;
}
export interface NativeGeometryProperties {
  geometry: Record<string, unknown> | null;
  operations: string[];
  reason: string | null;
}
export interface EditorPropertyOption {
  value: string | number;
  label: string;
}
export interface EditorProperty {
  key: string;
  label: string;
  value: string | number | boolean;
  editable: boolean;
  kind: 'text' | 'number' | 'color' | 'boolean' | 'select';
  options?: EditorPropertyOption[];
  group?: 'general' | 'text';
  supported?: boolean;
  reason?: string;
}
export interface EditorTextCapability {
  mode: 'authored' | 'text' | 'mtext' | 'unsupported';
  format: 'plain' | 'rich' | 'unsupported';
  canResize: boolean;
  resizing: boolean;
  editableContents: boolean;
  issues: string[];
}

export interface EditorSnapshot {
  readOnlyDisplay?: boolean;
  canSaveWorkspace?: boolean;
  canGroup?: boolean;
  canExplode?: boolean;
  blockTexts?: { id: string; text: string }[];
  layers: EditorLayer[];
  selection: EditorSelection[];
  objectCount: number;
  canUndo: boolean;
  canRedo: boolean;
  mode: string;
  activeCommand?: string;
  pendingCommand: string;
  drafting: EditorDraftingSettings;
  clipboardReady: boolean;
  canRestoreVisibility: boolean;
  lastCommand: string;
  editing: boolean;
  textInputActive: boolean;
  commandPrompt: Record<string, unknown> | null;
  nativeGeometry: NativeGeometryProperties;
  properties: EditorProperty[];
  text: EditorTextCapability | null;
}

export interface ThreeEditorOptions {
  onSnapshot?: (state: EditorSnapshot) => void;
  onMessage?: (message: string) => void;
  onDirty?: () => void;
  onContextMenu?: (position: EditorPoint) => void;
  onSnapMenu?: (position: EditorPoint) => void;
  onAction?: (action: 'properties' | 'layers' | 'palette' | 'help' | 'block-text') => void;
}

export interface ThreeEditorHandle {
  loadDrawing: (
    buffer: ArrayBuffer,
    filename: string,
    loadArtifact?: (name: string, signal: AbortSignal) => Promise<ArrayBuffer>,
  ) => Promise<void>;
  snapshot: () => Record<string, unknown>;
  commitTextEdit: () => Promise<boolean>;
  captureWorkspace: () => Record<string, unknown>;
  restoreWorkspace: (state: Record<string, unknown>) => Promise<void>;
  command: (input: string) => boolean;
  fit: () => void;
  undo: () => void;
  redo: () => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  setGrid: (enabled: boolean) => void;
  setOrtho: (enabled: boolean) => void;
  setSnap: (enabled: boolean) => void;
  action: (action: string, pointer?: EditorPoint) => boolean;
  setSettings: (settings: Partial<EditorDraftingSettings>) => void;
  oneShotSnap: (mode: SnapMode | 'none') => void;
  setNavigation: (mode: 'pan' | 'orbit') => void;
  setStyle: (style: Record<string, unknown>) => void;
  setSelectionProperty: (key: string, value: string | number | boolean) => Promise<void>;
  setTextBoundsEditMode: (enabled: boolean) => void;
  selectObject: (id: string) => void;
  setSelectionVisible: (visible: boolean) => void;
  zoomSelection: () => void;
  applyNativeGeometry: (change: Record<string, unknown>, preview?: boolean) => void;
  cancelNativeGeometry: () => void;
  selectLayer: (id: string) => void;
  selectLayerNode: (id: string) => void;
  setLayerNodeVisible: (id: string, visible: boolean) => void;
  zoomLayerNode: (id: string) => void;
  zoomLayer: (id: string) => void;
  getCommandGuide: () => DrawingCommandGuide[];
  dispose: () => void;
}

export function createEmptyEditorSnapshot(): EditorSnapshot {
  return {
    layers: [],
    selection: [],
    objectCount: 0,
    canUndo: false,
    canRedo: false,
    mode: 'select',
    pendingCommand: '',
    drafting: {
      grid: false,
      ortho: false,
      polar: false,
      polarAngle: 15,
      snap: true,
      snapModes: {
        endpoint: true,
        midpoint: true,
        intersection: true,
        apparentIntersection: true,
        extension: true,
        geometricCenter: false,
        center: true,
        tangent: false,
        quadrant: false,
        division: true,
        perpendicular: false,
        node: false,
        nearest: false,
        parallel: false,
        insertion: false,
      },
      snapTolerance: 13,
      backgroundColor: '#111820',
      tracking: false,
      dynamicInput: true,
      lengthInput: true,
      navigation: 'pan',
      crosshair: 100,
      eraserSize: 24,
      arcMethod: '3p',
    },
    clipboardReady: false,
    canRestoreVisibility: false,
    lastCommand: '',
    editing: false,
    textInputActive: false,
    commandPrompt: null,
    nativeGeometry: { geometry: null, operations: [], reason: null },
    properties: [],
    text: null,
  };
}
