import { selectDetailTiles, DETAIL_BYTE_BUDGET } from './tileBudget';
import type * as Three from 'three';
import i18n from '../i18n';

import type {
  EditorDraftingSettings,
  DrawingCommandGuide,
  EditorProperty,
  EditorLayer,
  EditorLayerNode,
  EditorSelection,
  ThreeEditorHandle,
  ThreeEditorOptions,
} from '../types/editor';
import { createEmptyEditorSnapshot } from '../types/editor';

type ThreeRuntime = typeof Three;
type DrawingObject = Three.Object3D & {
  geometry?: Three.BufferGeometry;
  material?: Three.Material | Three.Material[];
  odaMergedRecord?: {setVisible: (visible: boolean) => void; visible: boolean};
};
type SignalHandler = (...args: unknown[]) => void;
interface Signal {
  add: (handler: SignalHandler) => void;
  remove: (handler: SignalHandler) => void;
  removeAll: () => void;
  dispatch: (...args: unknown[]) => void;
}
interface LegacyEditor {
  requestDrawingRender?: () => void;
  updateCadViewport?: (view: {camera: Three.Camera; width: number; height: number}) => void;
  loader: {optimizeNativeDisplay: (scene: Three.Object3D) => Promise<void>};
  getCadBlockSelectionKey?: (object: Three.Object3D) => string | null;
  prepareCadEditSelection?: () => DrawingObject[];
  prepareCadEditObjects?: (objects: DrawingObject[]) => DrawingObject[];
  getCadDisplayPickCandidates?: (rect: {minX:number;minY:number;maxX:number;maxY:number}, camera: Three.Camera, exact: boolean) => Three.Object3D[];
  highlightCadDisplaySelection?: (objects: Three.Object3D[]) => void;
  setPersistentTextLabelVisible?: (labelId: number, visible: boolean) => void;
  commitTextInput?: () => Promise<boolean>;
  translate?: (key: string) => string;
  refreshTextTranslations?: () => void;
  scene: Three.Scene;
  sceneHelpers: Three.Scene;
  camera: Three.PerspectiveCamera;
  selected: DrawingObject | null;
  signals: Record<string, Signal>;
  history: { undos: unknown[]; redos: unknown[]; clear: () => void };
  geometries: Record<string, unknown>;
  orthoMode: boolean;
  objectSnapMode: boolean;
  objectSnapModes: Record<string, boolean>;
  objectSnapTolerance: number;
  config: { setKey: (...args: unknown[]) => void };
  addObject: (object: Three.Object3D) => void;
  removeObject: (object: Three.Object3D) => void;
  deselect: () => void;
  execute: (command: unknown) => void;
  undo: () => void;
  redo: () => void;
  focusTop: (object: Three.Object3D) => void;
  setDrawingMode: (mode: string) => void;
  setDrawingEditMode: (enabled: boolean) => void;
  startCadTransform?: (mode: string, options?: Record<string, unknown>) => void;
  handleCadTransformInput?: (input: string) => boolean;
  getCadTransformPrompt?: () => unknown;
  cancelCadTransform?: () => void;
  disposeViewportInteractions?: () => void;
  setPreparedSnapData?: (root: Three.Object3D, data: unknown) => boolean;
  polarMode: boolean;
  polarAngle: number;
  objectSnapTrackingEnabled: boolean;
  dynamicInputEnabled: boolean;
  lengthInputEnabled: boolean;
  eraserSize: number;
  offsetDistance: number;
  drawingEditMode: boolean;
  selectObjects: (objects: Three.Object3D[]) => void;
  focus: (object: Three.Object3D) => void;
  setView: (view: string) => void;
  setDrawingStyle: (style: Record<string, unknown>) => void;
  setDynamicInputEnabled: (enabled: boolean) => void;
  setCameraNavigationMode?: (mode: 'pan' | 'orbit') => void;
  setOneShotSnap?: (mode: string) => void;
  startCopyBase?: () => void;
  startModifyTool?: (mode: string, args?: string) => boolean;
  handleModifyToolInput?: (input: string) => boolean;
  runSelectionModify?: (command: string, values?: number[]) => string;
  cancelSelectionGesture?: () => void;
  cancelGizmoPreview?: () => boolean;
  cancelClipboardPreview?: () => void;
  cancelNativeGeometryEdit?: () => boolean;
  getNativeGeometryCapabilities?: () => { operations: string[]; reason: string | null };
  previewNativeGeometryChange?: (change: Record<string, unknown>) => boolean;
  applyNativeGeometryChange?: (change: Record<string, unknown>) => boolean;
  resolveImportedText?: (object: DrawingObject) => Promise<Record<string, unknown> | null>;
  restoreDrawingVisibilityContext?: (context: unknown) => void;
  textBoundsEditMode?: boolean;
  setTextBoundsEditMode?: (enabled: boolean) => void;
  isAuthoredText?: (object: DrawingObject) => boolean;
  isTextDrawingObject?: (object: DrawingObject) => boolean;
  isEditableTextDrawingObject?: (object: DrawingObject) => boolean;
  authoredTextProperties?: (object: DrawingObject) => {
    entityType?: string;
    properties: AuthoredTextRow[];
  };
  prepareAuthoredTextProperties?: (object: DrawingObject) => Promise<unknown>;
  applyAuthoredTextProperty?: (
    object: DrawingObject,
    key: string,
    value: string | number | boolean,
  ) => Promise<boolean>;
  applyImportedTextProperty?: (
    object: DrawingObject,
    key: string,
    value: string | number | boolean,
  ) => Promise<boolean>;
  applyImportedTextContents?: (object: DrawingObject, value: string) => Promise<boolean>;
}
interface AuthoredTextRow {
  label: string;
  nativeKey?: string;
  value: unknown;
  nativeValue?: unknown;
  editor?: string | null;
  options?: { value: unknown; label: string }[];
  editable?: boolean;
  supported?: boolean;
  reason?: string;
}
interface NativeEntity {
  id: string;
  handle?: string;
  nativeType?: string;
  layerId: string;
  instancePath?: string[];
  matrix: number[];
  geometry?: Record<string, unknown>;
  [key: string]: unknown;
}
interface NativeLayer {
  id: string;
  name?: string;
  visible?: boolean;
  flags?: number | { off?: boolean; frozen?: boolean; [key: string]: unknown };
  color?: { aci?: number; [key: string]: unknown };
  [key: string]: unknown;
}
interface NativeDecoded {
  manifest: {
    largeDisplay?: {
      textOverlay?: string;
      tiles: { name: string; count: number; bounds: number[][]; expandedBytes?: number }[];
      sourceEntities: number;
    };
    fonts?: { sha256: string; family: string; bold: boolean; italic: boolean; data: string }[];
    texts?: { layout: { lines: { family: string }[][] } }[];
    scene: {
      entities: NativeEntity[];
      layers: NativeLayer[];
      units: unknown;
      source?: { format?: string };
    };
    coordinates: { viewToWcs: number[]; origin?: number[] };
    snapData?: {
      entities: {
        sourceId: string;
        points: { point: number[]; type: string; id?: string }[];
        segments: { start: number[]; end: number[] }[];
        curves?: {
          center: number[];
          axisX: number[];
          axisY: number[];
          start: number;
          sweep: number;
        }[];
      }[];
    };
  };
}
interface NativeBridge {
  resolveStyleColor: (style: Record<string, unknown>) => number;
  unpackView: (buffer: ArrayBuffer) => Promise<ArrayBuffer>;
  decodeView: (buffer: ArrayBuffer) => NativeDecoded;
  createView: (
    decoded: NativeDecoded,
    runtime: ThreeRuntime,
    options?: {
      fontFamily: (family: string, hash?: string) => string;
      displayColor?: (color: number) => number;
    },
  ) => Three.Group;
  captureSnapshot: (
    root: Three.Object3D,
    runtime: ThreeRuntime,
  ) => Record<string, unknown> & { entities: NativeEntity[] };
}
interface CommandDefinition {
  command: string;
  tool?: string;
}

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const transpose = (matrix: number[]) =>
  Array.from({ length: 16 }, (_, index) => matrix[(index % 4) * 4 + Math.floor(index / 4)]);
function loadRuntime(): Promise<unknown[]> {
  const host = window as Window & { __cadNativeRuntime?: Promise<unknown[]> };
  if (host.__cadNativeRuntime) return host.__cadNativeRuntime;
  return new Promise((resolve, reject) => {
    const ready = () => {
      if (!host.__cadNativeRuntime) return;
      window.clearTimeout(timeout);
      window.removeEventListener('cad-native-runtime-ready', ready);
      resolve(host.__cadNativeRuntime);
    };
    const timeout = window.setTimeout(() => {
      window.removeEventListener('cad-native-runtime-ready', ready);
      reject(
        new Error(
          'The CAD runtime did not load. Check the local /cad-native/runtime-loader.js assets.',
        ),
      );
    }, 15000);
    window.addEventListener('cad-native-runtime-ready', ready);
    ready();
  });
}

function disposeObjects(root: Three.Object3D) {
  const resources = new Set<{ dispose: () => void }>();
  root.traverse((node: DrawingObject) => {
    node.userData.cadTextSelection?.dispose?.();
    node.userData.disposeCadBatches?.();
    if ((node as Three.InstancedMesh).isInstancedMesh)
      resources.add(node as Three.InstancedMesh);
    if (node.geometry) resources.add(node.geometry);
    if (node.userData.cadGlyphOutline) resources.add(node.userData.cadGlyphOutline);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material) continue;
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && 'isTexture' in value) {
          resources.add(value as Three.Texture);
        }
      }
    }
  });
  resources.forEach((resource) => resource.dispose());
}

// The copied editor owns document shortcuts and global pointer listeners. Track
// construction-time listeners so React unmount/HMR can release them as well.
function constructViewport(create: () => { dom: HTMLElement }) {
  const listeners: (() => void)[] = [];
  const originals = [window, document].map((target) => {
    const original = target.addEventListener;
    target.addEventListener = function (
      type: string,
      callback: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (!callback) return;
      original.call(target, type, callback, options);
      if (callback) listeners.push(() => target.removeEventListener(type, callback, options));
    } as typeof target.addEventListener;
    return () => {
      target.addEventListener = original;
    };
  });
  try {
    return { viewport: create(), cleanup: () => listeners.forEach((remove) => remove()) };
  } catch (error) {
    listeners.forEach((remove) => remove());
    throw error;
  } finally {
    originals.forEach((restore) => restore());
  }
}

export async function createThreeEditor(
  container: HTMLElement,
  options: ThreeEditorOptions = {},
): Promise<ThreeEditorHandle> {
  const [
    runtime,
    editorModule,
    viewportModule,
    bridgeModule,
    registryModule,
    removeModule,
    multiModule,
    commandsModule,
  ] = await loadRuntime();
  const THREE = runtime as ThreeRuntime;
  const { Editor } = editorModule as { Editor: new () => LegacyEditor };
  const { Viewport } = viewportModule as {
    Viewport: new (editor: LegacyEditor) => { dom: HTMLElement };
  };
  const bridge = bridgeModule as NativeBridge;
  const registry = registryModule as {
    resolveCommand: (input: string) => CommandDefinition | null;
    DRAWING_COMMAND_GUIDE: DrawingCommandGuide[];
  };
  const { RemoveObjectCommand } = removeModule as {
    RemoveObjectCommand: new (editor: LegacyEditor, object: Three.Object3D) => unknown;
  };
  const { MultiCmdsCommand } = multiModule as {
    MultiCmdsCommand: new (editor: LegacyEditor, commands: unknown[]) => unknown;
  };
  const structure = (await loadRuntime())[10] as {
    canExplodeDrawingObject: (object: Three.Object3D) => boolean;
    explodeDrawingText: (object: Three.Object3D) => Promise<Three.Object3D[]>;
  };
  const commands = commandsModule as Record<string, new (...args: unknown[]) => unknown>;
  if (!('format' in Number.prototype)) {
    Object.defineProperty(Number.prototype, 'format', {
      configurable: true,
      value(this: number) {
        return this.toLocaleString('en-US');
      },
    });
  }
  const editor = new Editor();
  editor.translate = (key) => i18n.t(key);
  const refreshTextLanguage = () => editor.refreshTextTranslations?.();
  i18n.on('languageChanged', refreshTextLanguage);
  const drafting = createEmptyEditorSnapshot().drafting;
  try { const saved=localStorage.getItem('cad-native-view.backgroundColor');if(saved&&/^#[\da-f]{6}$/i.test(saved))drafting.backgroundColor=saved; } catch { /* Storage can be unavailable in private sessions. */ }
  editor.config.setKey('project/renderer/shadows', false);
  editor.objectSnapMode = true;
  editor.objectSnapTolerance = 13;
  editor.objectSnapModes = { ...drafting.snapModes };
  editor.lengthInputEnabled = drafting.lengthInput;
  editor.eraserSize = drafting.eraserSize;
  editor.polarAngle = drafting.polarAngle;
  editor.objectSnapTrackingEnabled = drafting.tracking;
  editor.orthoMode = false;
  const { viewport, cleanup } = constructViewport(() => new Viewport(editor));
  Object.assign(viewport.dom.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
  });
  container.append(viewport.dom);
  let renderer: Three.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (error) {
    cleanup();
    viewport.dom.remove();
    throw error;
  }
  let disposed = false;
  const packetFontFaces = new Set<FontFace>();
  const render = renderer.render.bind(renderer);
  renderer.render = (...args: Parameters<Three.WebGLRenderer['render']>) => {
    // The legacy viewport batches render requests in animation frames. React
    // StrictMode can dispose a renderer before one of those frames executes.
    if (!disposed) render(...args);
  };
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  editor.scene.background = new THREE.Color(drafting.backgroundColor);
  editor.signals.rendererCreated.dispatch(renderer);
  const workspaceModule = (await loadRuntime())[11] as {
    createWorkspaceState: (...args: unknown[]) => {
      reset: () => void;
      capture: () => Record<string, unknown>;
      restore: (state: Record<string, unknown>) => Promise<void>;
    };
  };
  const workspace = workspaceModule.createWorkspaceState(editor, THREE);
  const largeEditModule = (await loadRuntime())[13] as {
    createLargeEditOverlay: (...args: unknown[]) => {
      bind: (root: Three.Group, name: string) => void;
      sync: () => void;
      prepare: (objects: DrawingObject[]) => DrawingObject[];
    };
  };
  const largeEdits = largeEditModule.createLargeEditOverlay(editor, THREE);
  editor.prepareCadEditSelection = () => largeEdits.prepare(selectedObjects());
  editor.prepareCadEditObjects = objects => largeEdits.prepare(objects);
  const paintModule = (await loadRuntime())[12] as {
    createPaintTool: (...args: unknown[]) => {
      active: boolean;
      setActive: (value: boolean) => void;
      setColor: (value: string) => void;
      dispose: () => void;
    };
  };
  const paint = paintModule.createPaintTool(
    editor,
    THREE,
    commands,
    viewport.dom,
    (message: string) => options.onMessage?.(message),
  );
  let loading = false;
  let mode = 'select';
  let activeTransformCommand = '';
  let selection: DrawingObject[] = [];
  let importedRoot: Three.Group | null = null;
  let layerDefinitions: NativeLayer[] = [];
  const layerVisibility = new Map<string, boolean>();
  let clipboardReady = false;
  let textInputActive = false;
  let lastCommand = '';
  let pendingCommand = '';
  let pendingMirror = '';
  type VisibilityEntries = [DrawingObject, boolean][];
  let isolationStack: VisibilityEntries[] = [];
  let hiddenObjects: VisibilityEntries = [];
  let scheduledFrame: number | null = null;
  const subscriptions: (() => void)[] = [];
  const cadToEditor = new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);

  function layerId(object: Three.Object3D): string {
    for (
      let node: Three.Object3D | null = object;
      node && node !== editor.scene;
      node = node.parent
    ) {
      if (node.userData.cadLayerId) return String(node.userData.cadLayerId);
      if (node.userData.drawType === 'drawing-group') return String(node.userData.layerName || '0');
    }
    return 'viewport-default';
  }
  // Task-scoped index of drawing objects by layer. "Show/Hide all" toggles
  // every layer in one task; each toggle used to re-traverse the whole scene.
  // Any scene signal and the end of the current task drop the index.
  let objectIndex: { objects: DrawingObject[]; byLayer: Map<string, DrawingObject[]> } | null =
    null;
  const invalidateObjectIndex = () => {
    objectIndex = null;
  };
  function drawingObjectIndex() {
    if (!objectIndex) {
      const objects = collectDrawingObjects();
      const byLayer = new Map<string, DrawingObject[]>();
      for (const object of objects) {
        const id = layerId(object);
        let members = byLayer.get(id);
        if (!members) byLayer.set(id, (members = []));
        members.push(object);
      }
      objectIndex = { objects, byLayer };
      queueMicrotask(invalidateObjectIndex);
    }
    return objectIndex;
  }
  function drawingObjects() {
    return drawingObjectIndex().objects.slice();
  }
  function collectDrawingObjects() {
    const objects: DrawingObject[] = [];
    editor.scene.traverse((node: DrawingObject) => {
      if (node.userData.cadRole === 'helper' || node.userData.cadLayerSelectionProxy) return;
      if (node.userData.odaMergedRender) return;
      // Glyph outlines belong to one editable text entity. Listing each run
      // separately breaks layer selection and makes resize inflate the count.
      for (let parent = node.parent; parent && parent !== editor.scene; parent = parent.parent)
        if (parent.userData.drawType === 'text') return;
      if (node.geometry || node.userData.drawType === 'text') objects.push(node);
    });
    return objects;
  }
  // Batched CAD sources keep visible=false; their drawn state lives in the
  // GPU batch record. Every visibility read/write of an entity goes through these.
  function shown(object: DrawingObject) {
    return object.odaMergedRecord ? object.odaMergedRecord.visible : object.visible;
  }
  function show(object: DrawingObject, visible: boolean) {
    if (object.odaMergedRecord) {
      object.odaMergedRecord.setVisible(visible);
      object.visible = false;
    } else object.visible = visible;
  }
  function isVisible(object: Three.Object3D) {
    for (let node: Three.Object3D | null = object; node; node = node.parent) {
      if (!(node === object ? shown(node as DrawingObject) : node.visible)) return false;
    }
    return true;
  }
  const batchableDrawing = (object: DrawingObject) =>
    !object.userData.cadText &&
    !object.userData.cadTextVector &&
    !object.userData.cadBackgroundMask &&
    !object.userData.cadTextFrame &&
    !object.userData.cadDisplayOnly &&
    !object.userData.cadTileId &&
    object.userData.cadRole !== 'helper' &&
    // Wide lineweights draw through a child overlay that must stay visible.
    !object.children.length &&
    (object.parent?.userData.drawType !== 'text');
  async function batchDrawing(root: Three.Object3D) {
    const batches = (await loadRuntime())[14] as {
      optimizeDrawingScene: (
        editor: LegacyEditor,
        layer: Three.Object3D,
        progress: () => void,
        options: {
          canBatch: (object: DrawingObject) => boolean;
          renderOrder: (object: DrawingObject, primitive: string) => number;
        },
      ) => Promise<void>;
    };
    if (disposed || importedRoot !== root) return;
    // Thousands of entities otherwise mean thousands of draw calls per frame.
    // Fills stay under linework, as in the plot.
    await batches.optimizeDrawingScene(editor, root, () => {}, {
      canBatch: batchableDrawing,
      renderOrder: (object, primitive) => (primitive === 'line' ? 1 : object.renderOrder),
    });
    if (disposed || importedRoot !== root) return;
    objectIndex = null;
    editor.signals.sceneGraphChanged.dispatch({ snapIndexUpdate: true });
  }
  function focusLargeDisplayBounds(bounds: Three.Box3) {
    if (bounds.isEmpty()) return;
    // Set EditorControls' pan/zoom target from this exact box. Box3Helper only
    // updates its position and scale in updateMatrixWorld, so update it before
    // handing it to the controls.
    const focusBox = new THREE.Box3Helper(bounds, 0xffffff);
    focusBox.updateMatrixWorld(true);
    editor.focusTop(focusBox);
    focusBox.geometry.dispose();
    if (Array.isArray(focusBox.material)) focusBox.material.forEach((material) => material.dispose());
    else focusBox.material.dispose();
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const camera = editor.camera;
    const aspect = Math.max(container.clientWidth / Math.max(container.clientHeight, 1), 0.1);
    const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    // The drawing lies in the XZ plane after CAD-to-editor conversion. Fit that
    // rectangle to the viewport; a bounding sphere wastes most of the screen on
    // landscape drawings whose width is much larger than their height.
    const distance = Math.max(size.z / 2, size.x / (2 * aspect)) / Math.tan(halfFov) * 1.2;
    const direction = new THREE.Vector3(0, 1, 0);
    if (!Number.isFinite(distance) || distance <= 0) return;
    camera.up.set(0, 0, 1);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.near = Math.max(0.01, distance / 10000);
    camera.far = Math.max(1000, distance * 8);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    editor.signals.cameraChanged.dispatch(camera);
  }
  function focusLargeDisplay(target: Three.Object3D) {
    const bounds = new THREE.Box3();
    const objectBounds = new THREE.Box3();
    target.updateWorldMatrix(true, true);
    target.traverseVisible((node: DrawingObject) => {
      if (!node.geometry) return;
      if ((node as Three.InstancedMesh).isInstancedMesh) {
        const instanced = node as Three.InstancedMesh;
        if (instanced.boundingBox === null) instanced.computeBoundingBox();
        if (instanced.boundingBox) bounds.union(objectBounds.copy(instanced.boundingBox).applyMatrix4(node.matrixWorld));
        return;
      }
      if (node.geometry.boundingBox === null) node.geometry.computeBoundingBox();
      if (node.geometry.boundingBox) bounds.union(objectBounds.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld));
    });
    focusLargeDisplayBounds(bounds);
  }
  function treeKey(object: DrawingObject) {
    return `${layerId(object)}/${(object.userData.cadTreePath || object.userData.cadInstancePath || []).join('/')}/entity/${object.userData.handle || object.userData.cadEntityId || object.uuid}`;
  }
  function nodeObjects(id: string) {
    return drawingObjects().filter(
      (object) =>
        treeKey(object) === id ||
        `${layerId(object)}/${(object.userData.cadTreePath || object.userData.cadInstancePath || []).join('/')}` ===
          id ||
        `${layerId(object)}/${(object.userData.cadTreePath || object.userData.cadInstancePath || []).join('/')}`.startsWith(
          id + '/',
        ),
    );
  }
  function focusObjects(objects: DrawingObject[]) {
    if (!objects.length) return;
    const group = new THREE.Group();
    for (const object of objects) {
      const clone = object.clone(object.userData.drawType === 'text');
      clone.visible = true;
      object.updateWorldMatrix(true, false);
      object.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
      group.add(clone);
    }
    editor.focusTop(group);
  }
  function propertyPosition(object: DrawingObject) {
    const entity = object.userData.cadSourceEntity as NativeEntity | undefined;
    const g = entity?.geometry;
    const anchor =
      g?.alignmentPoint && (Number(g.horizontalAlign) || Number(g.verticalAlign))
        ? g.alignmentPoint
        : g?.insertion || g?.center || g?.start || (g?.vertices as number[][] | undefined)?.[0];
    const initial = object.userData.cadPropertyInitialWorld as Three.Matrix4 | undefined;
    if (entity && Array.isArray(anchor) && initial) {
      object.updateWorldMatrix(true, false);
      return new THREE.Vector3()
        .fromArray(anchor)
        .applyMatrix4(new THREE.Matrix4().fromArray(transpose(entity.matrix)))
        .applyMatrix4(cadToEditor)
        .applyMatrix4(initial.clone().invert())
        .applyMatrix4(object.matrixWorld)
        .applyMatrix4(cadToEditor.clone().invert());
    }
    return object.getWorldPosition(new THREE.Vector3()).applyMatrix4(cadToEditor.clone().invert());
  }
  function propertyColor(object: DrawingObject) {
    if (object.userData.textColor) return object.userData.textColor;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    const current =
      material && 'color' in material ? (material.color as Three.Color).getHex() : undefined;
    if (current !== undefined && current !== object.userData.cadOriginalDisplayColor)
      return '#' + current.toString(16).padStart(6, '0');
    return (
      '#' +
      bridge
        .resolveStyleColor(object.userData.cadOriginalStyle || {})
        .toString(16)
        .padStart(6, '0')
    );
  }
  // A snapshot asks for the selection roots several times; memoize them for the
  // current task (hierarchy edits always run in their own command/task).
  let selectedRoots: { selection: DrawingObject[]; selected: DrawingObject | null; roots: DrawingObject[] } | null = null;
  function selectedObjects() {
    if (selectedRoots && selectedRoots.selection === selection && selectedRoots.selected === editor.selected)
      return selectedRoots.roots.slice();
    const objects = selection.length ? selection : editor.selected ? [editor.selected] : [];
    const selected = new Set(objects);
    const roots = objects.filter(object => {
      for(let node=object.parent;node;node=node.parent) if(selected.has(node)) return false;
      return true;
    });
    selectedRoots = { selection, selected: editor.selected, roots };
    queueMicrotask(() => { selectedRoots = null; });
    return roots.slice();
  }
  function visibleContext() {
    return {
      isolation: isolationStack.map((state) => state.slice()),
      hidden: hiddenObjects.slice(),
      layers: [...layerVisibility.entries()],
    };
  }
  function updateLayerMetadata() {
    for (const layer of layerDefinitions) {
      const visible = layerVisibility.get(layer.id) ?? true;
      layer.visible = visible;
      if (typeof layer.flags === 'number') layer.flags = visible ? layer.flags & ~1 : layer.flags;
      else
        layer.flags = {
          ...layer.flags,
          off: !visible,
          frozen: visible ? false : layer.flags?.frozen,
        };
      if (layer.color?.aci)
        layer.color = {
          ...layer.color,
          aci: visible ? Math.abs(layer.color.aci) : -Math.abs(layer.color.aci),
        };
    }
  }
  editor.restoreDrawingVisibilityContext = (value) => {
    const context = value as ReturnType<typeof visibleContext> | null;
    if (context) {
      isolationStack = context.isolation.map((state) => state.slice());
      hiddenObjects = context.hidden.slice();
      layerVisibility.clear();
      for (const [id, visible] of context.layers) layerVisibility.set(id, visible);
      updateLayerMetadata();
      invalidateLayerTree();
    }
    scheduleSnapshot();
  };
  function recordVisibility(
    name: string,
    mutate: () => void,
    nodeVisibility?: Record<string, boolean>,
  ) {
    const before = drawingObjects().map<[DrawingObject, boolean]>((object) => [
      object,
      shown(object),
    ]);
    const beforeContext = visibleContext();
    mutate();
    const afterContext = visibleContext();
    const entries = before.map(([object, visible]) => ({
      object,
      before: visible,
      after: shown(object),
    }));
    before.forEach(([object, visible]) => {
      show(object, visible);
    });
    editor.restoreDrawingVisibilityContext?.(beforeContext);
    const command = new commands.SetDrawingVisibilityCommand(
      editor,
      entries,
      beforeContext,
      afterContext,
      name,
    );
    editor.execute(
      nodeVisibility
        ? new commands.MultiCmdsCommand(editor, [
            new commands.SetValueCommand(editor, editor.scene, 'userData', {
              ...editor.scene.userData,
              cadNodeVisibility: nodeVisibility,
            }),
            command,
          ])
        : command,
    );
  }
  editor.resolveImportedText = async (object) =>
    object.userData.cadText
      ? {
          ...object.userData,
          entityType: object.userData.cadText.geometry.kind,
          text: object.userData.cadText.geometry.text,
        }
      : null;
  const preparedTextProperties = new WeakSet<DrawingObject>();
  function isTextObject(object: DrawingObject) {
    return (
      editor.isTextDrawingObject?.(object) ??
      Boolean(object.userData.text !== undefined || object.userData.cadText)
    );
  }
  function isAuthoredTextObject(object: DrawingObject) {
    return (
      editor.isAuthoredText?.(object) ??
      Boolean(
        object.userData.drawType === 'text' &&
        typeof object.userData.text === 'string' &&
        !object.userData.nativeTextSourceHandle &&
        !object.userData.dwgNativeSourceHandle &&
        !object.userData.handle,
      )
    );
  }
  function ensureTextProperties(object: DrawingObject) {
    if (!isAuthoredTextObject(object) || preparedTextProperties.has(object)) return;
    preparedTextProperties.add(object);
    const prepare = editor.prepareAuthoredTextProperties;
    if (!prepare) return;
    void prepare
      .call(editor, object)
      .then(() => scheduleSnapshot())
      .catch(() => preparedTextProperties.delete(object));
  }
  function importedTextData(object: DrawingObject) {
    const cad = object.userData.cadText as Record<string, unknown> | undefined;
    const geometry = {
      ...(cad?.geometry || {}),
      ...object.userData.nativeTextPropertyEdits,
    } as Record<string, unknown>;
    if (object.userData.nativeTextFrame) {
      geometry.height = object.userData.textSize;
      geometry.attachment =
        object.userData.nativeTextPropertyEdits?.attachment ?? geometry.attachment;
    }
    const layout = (object.userData.cadTextLayout || cad?.layout) as
      { lines?: { char?: string }[][] } | undefined;
    const layoutText = layout?.lines
      ?.map((line) => line.map((character) => character.char || '').join(''))
      .join('\n');
    const rich = object.userData.richText as
      { paragraphs?: { runs: { text: string }[] }[] } | undefined;
    const displayText = rich?.paragraphs
      ? rich.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n')
      : typeof cad?.displayText === 'string'
        ? cad.displayText
        : typeof layoutText === 'string'
          ? layoutText
          : String(geometry.text || '');
    const format: 'plain' | 'rich' | 'unsupported' =
      cad?.textFormat === 'plain' || cad?.textFormat === 'rich' || cad?.textFormat === 'unsupported'
        ? cad.textFormat
        : String(geometry.kind).toUpperCase() === 'MTEXT'
          ? 'rich'
          : 'plain';
    return {
      cad,
      geometry,
      displayText,
      format,
      issues: Array.isArray(cad?.textIssues)
        ? cad.textIssues.filter((issue): issue is string => typeof issue === 'string')
        : [],
      type: String(object.userData.entityType || geometry.kind || '').toUpperCase(),
    };
  }
  function textRows(object: DrawingObject): EditorProperty[] {
    if (!isTextObject(object)) return [];
    const authored = isAuthoredTextObject(object);
    const imported = importedTextData(object);
    const rows: EditorProperty[] = [];
    const push = (property: EditorProperty) => {
      if (!rows.some((row) => row.key === property.key)) rows.push(property);
    };
    if (authored) {
      ensureTextProperties(object);
      const generated = editor.authoredTextProperties?.(object)?.properties || [];
      for (const row of generated) {
        const key = String(row.nativeKey || '');
        if (!key || key === 'rotation') continue;
        const kind =
          row.editor === 'select'
            ? 'select'
            : row.editor === 'number'
              ? 'number'
              : ('text' as EditorProperty['kind']);
        push({
          key,
          label: row.label,
          value:
            (row.nativeValue as string | number | boolean | undefined) ??
            (row.value as string | number | boolean),
          editable: Boolean(row.editable !== false && row.supported !== false && row.editor),
          kind,
          group: 'text',
          options: row.options?.map((option) => ({
            value: option.value as string | number,
            label: option.label,
          })),
          supported: row.supported !== false,
          reason:
            row.supported === false || !row.editor
              ? 'properties.unsupportedTextProperty'
              : undefined,
        });
      }
      push({
        key: 'fontWeight',
        label: 'Bold',
        value: String(object.userData.fontWeight || 'normal'),
        editable: true,
        kind: 'select',
        group: 'text',
        options: [
          { value: 'normal', label: 'Normal' },
          { value: 'bold', label: 'Bold' },
        ],
        supported: true,
      });
      push({
        key: 'fontStyle',
        label: 'Italic',
        value: String(object.userData.fontStyle || 'normal'),
        editable: true,
        kind: 'select',
        group: 'text',
        options: [
          { value: 'normal', label: 'Normal' },
          { value: 'italic', label: 'Italic' },
        ],
        supported: true,
      });
      push({
        key: 'fontUnderline',
        label: 'Underline',
        value: Boolean(object.userData.fontUnderline),
        editable: true,
        kind: 'boolean',
        group: 'text',
        supported: true,
      });
      return rows;
    }

    const mtext = imported.type === 'MTEXT';
    const nativeEditable = mtext && imported.format !== 'unsupported';
    push({
      key: 'contents',
      label: 'Contents',
      value: imported.displayText,
      editable: nativeEditable,
      kind: 'text',
      group: 'text',
      supported: imported.format !== 'unsupported',
      reason:
        imported.format === 'unsupported'
          ? 'properties.textFormatUnsupported'
          : mtext
            ? undefined
            : 'properties.singleLineTextUseEditor',
    });
    push({
      key: 'styleName',
      label: 'Style',
      value: String(
        object.userData.fontFamily ||
          (object.userData.textStyle as Record<string, unknown> | undefined)?.fontName ||
          imported.geometry.fontName ||
          'Arial',
      ),
      editable: nativeEditable,
      kind: 'text',
      group: 'text',
      supported: true,
      reason: nativeEditable ? undefined : 'properties.singleLineTextUseEditor',
    });
    push({
      key: 'attachment',
      label: 'Justify',
      value: Number(imported.geometry.attachment) || 1,
      editable: mtext,
      kind: 'select',
      group: 'text',
      options: Array.from({ length: 9 }, (_, index) => ({
        value: index + 1,
        label: `justify.${index + 1}`,
      })),
      supported: mtext,
      reason: mtext ? undefined : 'properties.singleLineTextAttachment',
    });
    push({
      key: 'textHeight',
      label: 'Text height',
      value: Number(imported.geometry.height) || 2,
      editable: nativeEditable,
      kind: 'number',
      group: 'text',
      supported: true,
      reason: nativeEditable ? undefined : 'properties.singleLineTextUseEditor',
    });
    for (const key of ['lineSpacingFactor', 'lineSpacingDistance', 'width'] as const) {
      const value =
        key === 'lineSpacingFactor'
          ? Number(imported.geometry.lineSpacingFactor) || 1
          : key === 'lineSpacingDistance'
            ? (Number(imported.geometry.height) || 2) *
              (Number(imported.geometry.lineSpacingFactor) || 1) *
              (5 / 3)
            : Number(imported.geometry.width ?? imported.geometry.rectangleWidth) || 0;
      push({
        key,
        label: key === 'width' ? 'Defined width' : key,
        value,
        editable: mtext,
        kind: 'number',
        group: 'text',
        supported: mtext,
        reason: mtext ? undefined : 'properties.singleLineTextUnsupported',
      });
    }
    return rows;
  }
  const isPersistentTextSelection = (object: DrawingObject | undefined) =>
    Boolean(
      largeDisplay &&
      object &&
      object.userData.cadSelectionOnly &&
      Number.isInteger(object.userData.cadTextLabelId) &&
      object.userData.cadTextLabelId >= 0 &&
      object.userData.cadText?.geometry,
    );
  const editableSelection = () =>
    !textInputActive &&
    selectedObjects().every((object) => {
      if (isPersistentTextSelection(object) && !object.userData.layerLocked) return true;
      if (object.userData.cadLargeSourceKey && !object.userData.layerLocked) return true;
      for (let node: Three.Object3D | null = object; node; node = node.parent)
        if (node.userData.locked || node.userData.layerLocked || node.userData.cadDisplayOnly)
          return false;
      return true;
    });
  function canExplode() {
    const targets = selectedObjects();
    const blockKey = targets.length && editor.getCadBlockSelectionKey?.(targets[0]);
    if (blockKey && targets.every(object => !object.userData.layerLocked && editor.getCadBlockSelectionKey?.(object) === blockKey)) return true;
    return (
      editableSelection() && targets.length === 1 && structure.canExplodeDrawingObject(targets[0])
    );
  }
  function blockTexts() {
    const object = selectedObjects()[0],
      path = object?.userData.cadInstancePath as string[] | undefined;
    const grouped = object?.userData.drawType === 'drawing-group';
    if (!grouped && !path?.length) return [];
    const result: { id: string; text: string }[] = [];
    editor.scene.traverse((child: DrawingObject) => {
      if (!child.userData.cadText && child.userData.drawType !== 'text') return;
      if (child.userData.cadDecoration) return;
      let inside = false;
      for (let parent = child.parent; parent; parent = parent.parent)
        if (parent === object) inside = true;
      if (grouped ? inside : child.userData.cadInstancePath?.[0] === path?.[0])
        result.push({
          id: child.uuid,
          text: String(child.userData.text ?? child.userData.cadText?.displayText ?? child.name),
        });
    });
    return result;
  }
  let exploding = false;
  async function explodeSelection() {
    if (exploding || !canExplode()) return;
    exploding = true;
    const object = selectedObjects()[0];
    try {
      editor.setTextBoundsEditMode?.(false);
      const blockKey = selectedObjects().length===1 && structure.canExplodeDrawingObject(object) ? null : editor.getCadBlockSelectionKey?.(object);
      if (blockKey) {
        editor.execute(new commands.SetValueCommand(editor, editor.scene, 'userData', {
          ...editor.scene.userData,
          cadExplodedBlockPaths: [...(editor.scene.userData.cadExplodedBlockPaths || []), blockKey],
        }));
        editor.selectObjects(selectedObjects());
      } else if (object.userData.drawType === 'drawing-group')
        editor.execute(new commands.GroupDrawingObjectsCommand(editor, [object], true));
      else {
        const parts = await structure.explodeDrawingText(object);
        if (!object.parent || selectedObjects()[0] !== object)
          throw new Error(i18n.t('message.selectionChanged'));
        if (parts.length < 2) throw new Error(i18n.t('message.textNoLines'));
        editor.execute(
          new MultiCmdsCommand(editor, [
            new RemoveObjectCommand(editor, object),
            new commands.AddMultipleObjectsCommand(editor, parts),
          ]),
        );
        editor.selectObjects(parts);
      }
      options.onMessage?.(i18n.t('message.explodeDone'));
    } catch (error) {
      options.onMessage?.(error instanceof Error ? error.message : String(error));
    } finally {
      exploding = false;
      scheduleSnapshot();
    }
  }
  function textCapability() {
    const targets = selectedObjects();
    if (targets.length !== 1) return null;
    const object = targets[0];
    if (!isTextObject(object)) return null;
    const authored = isAuthoredTextObject(object);
    const imported = importedTextData(object);
    const mode = authored ? 'authored' : imported.type === 'MTEXT' ? 'mtext' : 'text';
    const editable =
      editor.isEditableTextDrawingObject?.(object) ?? Boolean(object.userData.handle);
    const resizing = Boolean(editor.textBoundsEditMode);
    return {
      mode,
      format: authored ? 'rich' : imported.format,
      canResize: editable && !textInputActive && (authored || mode === 'mtext'),
      resizing,
      editableContents: authored || (mode === 'mtext' && imported.format !== 'unsupported'),
      issues: imported.issues,
    } as const;
  }
  function selectionProperties(): EditorProperty[] {
    const targets = selectedObjects();
    const object = targets[0];
    if (!object) return [];
    const positions=new Map<DrawingObject,Three.Vector3>();
    const names=new Map(layerDefinitions.map(layer=>[layer.id,layer.name]));
    const getPropertyValue = (target: DrawingObject, key: string) => {
      const material = Array.isArray(target.material) ? target.material[0] : target.material;
      if (key === 'layer')
        return names.get(layerId(target)) || layerId(target);
      if (key === 'color') return propertyColor(target);
      if (key === 'positionX'||key === 'positionY'||key === 'elevation') {
        let position=positions.get(target);if(!position){position=propertyPosition(target);positions.set(target,position);}
        return key==='positionX'?position.x:key==='positionY'?position.y:position.z;
      }
      if (key === 'rotation') return (target.rotation.y * 180) / Math.PI;
      if (key === 'opacity')
        return Math.round(
          Number(
            target.userData.textOpacity ??
              Number(target.userData.opacity ?? material?.opacity ?? 1) * 100,
          ),
        );
      return '';
    };
    // Stop at the first differing value: a bulk selection otherwise computed
    // every target's native position (two matrix inversions each) per snapshot.
    const aggregateProperty = (key: string) => {
      const first = getPropertyValue(targets[0], key);
      for (let index = 1; index < targets.length; index++)
        if (getPropertyValue(targets[index], key) !== first) return '*VARIES*';
      return first;
    };
    const properties: EditorProperty[] = [
      {
        key: 'name',
        label: 'Name',
        value: object.name,
        editable: targets.length === 1,
        kind: 'text',
      },
      {
        key: 'entityType',
        label: 'Entity type',
        value:
          targets.length === 1
            ? String(object.userData.entityType || object.userData.drawType || object.type)
            : 'Multiple objects',
        editable: false,
        kind: 'text',
      },
      {
        key: 'handle',
        label: 'Handle',
        value: String(object.userData.handle || ''),
        editable: false,
        kind: 'text',
      },
      {
        key: 'layer',
        label: 'Layer',
        value: aggregateProperty('layer'),
        editable: true,
        kind: 'text',
      },
      {
        key: 'color',
        label: 'Color',
        value: aggregateProperty('color'),
        editable: true,
        kind: 'color',
      },
      {
        key: 'positionX',
        label: 'Position X',
        value: aggregateProperty('positionX'),
        editable: true,
        kind: 'number',
      },
      {
        key: 'positionY',
        label: 'Position Y',
        value: aggregateProperty('positionY'),
        editable: true,
        kind: 'number',
      },
      {
        key: 'elevation',
        label: 'Elevation',
        value: aggregateProperty('elevation'),
        editable: true,
        kind: 'number',
      },
      {
        key: 'rotation',
        label: 'Rotation',
        value: aggregateProperty('rotation'),
        editable: true,
        kind: 'number',
      },
      {
        key: 'opacity',
        label: 'Opacity',
        value: aggregateProperty('opacity'),
        editable: true,
        kind: 'number',
      },
    ];
    if (targets.length === 1) properties.push(...textRows(object));
    if (!largeDisplay || object.userData.cadLargeSourceKey && !object.userData.layerLocked) return properties;
    const persistentText = isPersistentTextSelection(object);
    const textEditKeys = new Set([
      'contents', 'styleName', 'attachment', 'textHeight',
      'lineSpacingFactor', 'lineSpacingDistance', 'width',
    ]);
    return properties.map((property) => ({
      ...property,
      editable: persistentText && textEditKeys.has(property.key) && property.editable,
    }));
  }
  function nativeDescriptor(entity: NativeEntity | undefined, object: DrawingObject) {
    const raw = entity?.geometry;
    const point = (value: unknown) => {
      const values = Array.isArray(value) ? (value as number[]) : [0, 0, 0];
      return { x: values[0], y: values[1], z: values[2] || 0 };
    };
    let geometry: Record<string, unknown> | null = null;
    if (raw?.kind === 'LINE')
      geometry = { kind: 'line', start: point(raw.start), end: point(raw.end) };
    if (raw?.kind === 'CIRCLE')
      geometry = {
        kind: 'circle',
        center: point(raw.center),
        radius: raw.radius,
        normal: raw.normal || [0, 0, 1],
      };
    if (raw?.kind === 'ARC') {
      const center = point(raw.center),
        startAngle = Number(raw.startAngle) || 0,
        radius = Number(raw.radius);
      geometry = {
        kind: 'arc',
        center,
        start: {
          x: center.x + radius * Math.cos(startAngle),
          y: center.y + radius * Math.sin(startAngle),
          z: center.z,
        },
        sweep:
          (((Number(raw.endAngle) - startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
        normal: raw.normal || [0, 0, 1],
      };
    }
    if (
      raw &&
      ['LWPOLYLINE', 'POLYLINE_2D'].includes(String(raw.kind)) &&
      Array.isArray(raw.vertices)
    ) {
      geometry = {
        kind: 'polyline',
        vertices: raw.vertices.map(point),
        bulges: raw.bulges || raw.vertices.map(() => 0),
        closed: Boolean(raw.closed),
        width: Number(raw.width || raw.constantWidth || 0),
        normal: raw.normal || [0, 0, 1],
        startWidths: raw.startWidths,
        endWidths: raw.endWidths,
        variableWidth: Boolean(raw.variableWidth),
      };
    }
    object.updateWorldMatrix(true, false);
    const entityMatrix = new THREE.Matrix4().fromArray(transpose(entity?.matrix || identity));
    const frame = cadToEditor.clone().multiply(entityMatrix).multiply(cadToEditor.clone().invert());
    return {
      source: { handle: entity?.id || object.uuid, instancePath: entity?.instancePath || [] },
      type: entity?.nativeType || raw?.kind || object.type,
      layer: object.userData.layer,
      geometry,
      originalGeometry: geometry && structuredClone(geometry),
      units: 1,
      topProjection: false,
      sceneToLocal: object.matrixWorld.clone().invert().multiply(frame).toArray(),
      reason: geometry ? null : 'This entity has no editable native geometry parameters.',
    };
  }
  // Layer toggles in one task (Show/Hide all) notify the scene once. The change
  // carries preservePreparedSnaps: visibility never moves snap geometry.
  let layerVisibilityPending = false;
  function scheduleLayerVisibilityChanged() {
    if (layerVisibilityPending) return;
    layerVisibilityPending = true;
    queueMicrotask(() => {
      layerVisibilityPending = false;
      if (!disposed)
        editor.signals.sceneGraphChanged.dispatch({
          type: 'SetLayerVisibility',
          preservePreparedSnaps: true,
        });
    });
  }
  // The layer tree depends only on the scene, layer definitions and visibility;
  // selection-only snapshots reuse it instead of re-walking every entity.
  let layerTree: { layers: Map<string, EditorLayer>; objectCount: number } | null = null;
  function invalidateLayerTree() {
    layerTree = null;
  }
  function emitSnapshot() {
    if (disposed) return;
    if (!layerTree) layerTree = buildLayerTree();
    const { layers } = layerTree;
    const selectedIds = new Set<string>();
    const selected = selection
      .filter((object) => {
        const id = String(object.userData.drawingEntityId || object.uuid);
        if (!object.parent || selectedIds.has(id)) return false;
        selectedIds.add(id);
        return true;
      })
      .map<EditorSelection>((object) => ({
        id: object.uuid,
        name: object.name || 'Drawing object',
        type: String(object.userData.entityType || object.userData.drawType || object.type),
        layer: layers.get(layerId(object))?.name || 'Markup',
        handle: String(object.userData.handle || object.userData.cadEntityId || ''),
        visible: isVisible(object),
      }));
    const targets = selectedObjects();
    const editable = editableSelection();
    options.onSnapshot?.({
      readOnlyDisplay: false,
      canSaveWorkspace: Boolean(importedRoot),
      canExplode: canExplode(),
      canGroup:
        editable &&
        new Set(targets.map((object) => object.userData.drawingEntityId || object.uuid)).size > 1,
      blockTexts: blockTexts(),
      layers: [...layers.values()],
      selection: selected,
      objectCount: largeDisplay?.sourceEntities || layerTree.objectCount,
      canUndo: editor.history.undos.length > 0,
      canRedo: editor.history.redos.length > 0,
      mode,
      activeCommand: String((editor.getCadTransformPrompt?.() as {commandId?: string} | null)?.commandId || activeTransformCommand || pendingCommand || mode).toUpperCase(),
      pendingCommand,
      drafting: { ...drafting, snapModes: { ...drafting.snapModes } },
      clipboardReady,
      canRestoreVisibility: isolationStack.length > 0 || hiddenObjects.length > 0,
      lastCommand,
      editing: editor.drawingEditMode,
      textInputActive,
      commandPrompt: (editor.getCadTransformPrompt?.() as Record<string, unknown> | null) ?? null,
      nativeGeometry: {
        geometry: targets[0]?.userData.drawingDescriptor?.geometry || null,
        ...(editor.getNativeGeometryCapabilities?.() || { operations: [], reason: null }),
      },
      properties: selectionProperties(),
      text: textCapability(),
    });
  }
  function buildLayerTree() {
    const objects = drawingObjects();
    const layers = new Map<string, EditorLayer>();
    const definedLayers = new Set(layerDefinitions.map((layer) => layer.id));
    const treeMaps = new Map<string, Map<string, EditorLayerNode>>();
    const seenEntities = new Set<string>();
    for (const layer of layerDefinitions) {
      layers.set(layer.id, {
        id: layer.id,
        name: layer.name || layer.id,
        count: largeDisplay ? Number(layer.sourceEntityCount || 0) : 0,
        visible: layerVisibility.get(layer.id) ?? true,
        color:
          '#' +
          bridge
            .resolveStyleColor(
              layer.color
                ? {
                    ...(layer.color.aci !== undefined ? { aci: Math.abs(layer.color.aci) } : {}),
                    ...(layer.color.rgb !== undefined ? { rgb: layer.color.rgb } : {}),
                    ...(layer.color.colorMethod === 195
                      ? { aci: layer.color.rgb, rgb: undefined }
                      : {}),
                  }
                : {},
            )
            .toString(16)
            .padStart(6, '0'),
      });
    }
    for (const object of objects) {
      const id = layerId(object);
      const layer = layers.get(id) || {
        id,
        name: id === 'viewport-default' ? 'Markup' : id,
        count: 0,
        visible: false,
        color: '#a6b7c5',
      };
      if (!layerVisibility.has(id)) layer.visible ||= isVisible(object);
      const material = Array.isArray(object.material) ? object.material[0] : object.material;
      if (!definedLayers.has(id) && material && 'color' in material)
        layer.color = `#${(material.color as Three.Color).getHexString()}`;
      layers.set(id, layer);
      const entityId = String(object.userData.drawingEntityId || object.uuid);
      if (!seenEntities.has(entityId)) {
        if (!largeDisplay) layer.count++;
        seenEntities.add(entityId);
        layer.children ||= [];
        let children = layer.children;
        let prefix = id;
        const path: string[] = object.userData.cadTreePath || object.userData.cadInstancePath || [];
        for (const member of path) {
          const key = `${prefix}/${member}`;
          let nodes = treeMaps.get(prefix);
          if (!nodes) {
            nodes = new Map();
            treeMaps.set(prefix, nodes);
          }
          let node = nodes.get(key);
          if (!node) {
            node = {
              id: key,
              name: member.startsWith('MTEXT:') ? `MTEXT ${member.slice(6)}` : `INSERT ${member}`,
              children: [],
            };
            nodes.set(key, node);
            children.push(node);
          }
          children = node.children!;
          prefix = key;
        }
        children.push({
          id: treeKey(object),
          visible: isVisible(object),
          name: `${object.userData.entityType || object.type} · ${object.userData.handle || entityId}`,
        });
      }
    }
    const aggregateNodes = (nodes: EditorLayerNode[]) => {
      for (const node of nodes)
        if (node.children) {
          aggregateNodes(node.children);
          node.visible = node.children.some((n) => n.visible);
          node.mixed = node.children.some(
            (n) => n.visible !== node.children![0]?.visible || n.mixed,
          );
        }
    };
    for (const layer of layers.values()) if (layer.children) aggregateNodes(layer.children);
    return { layers, objectCount: objects.length };
  }
  const escapeTextResize = (event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape' || !editor.textBoundsEditMode) return;
    editor.setTextBoundsEditMode?.(false);
    scheduleSnapshot();
  };
  document.addEventListener('keydown', escapeTextResize, true);
  subscriptions.push(() => document.removeEventListener('keydown', escapeTextResize, true));
  function scheduleSnapshot() {
    if (scheduledFrame !== null || disposed) return;
    scheduledFrame = requestAnimationFrame(() => {
      scheduledFrame = null;
      emitSnapshot();
    });
  }
  function subscribe(name: string, handler: SignalHandler) {
    editor.signals[name]?.add(handler);
    subscriptions.push(() => editor.signals[name]?.remove(handler));
  }
  const sameSelectionEntity = (a: DrawingObject | null, b: DrawingObject | undefined) =>
    a === b ||
    Boolean(
      a?.userData.drawingEntityId && a.userData.drawingEntityId === b?.userData.drawingEntityId,
    );
  subscribe('objectSelected', (value) => {
    const next = value as DrawingObject | null;
    if (editor.textBoundsEditMode && !sameSelectionEntity(next, selection[0]))
      editor.setTextBoundsEditMode?.(false);
    selection = next ? [next] : [];
    scheduleSnapshot();
  });
  subscribe('selectionSetChanged', (value) => {
    const next = Array.isArray(value) ? (value as DrawingObject[]) : [];
    if (
      editor.textBoundsEditMode &&
      (next.length !== 1 || !sameSelectionEntity(next[0], selection[0]))
    )
      editor.setTextBoundsEditMode?.(false);
    selection = next;
    scheduleSnapshot();
    if (selection.length && pendingCommand === 'HIDE') {
      pendingCommand = '';
      handle.action('HIDEOBJECTS');
    }
    if (selection.length && pendingMirror) {
      const action = pendingMirror;
      pendingMirror = '';
      handle.action(action);
    }
  });
  subscribe('drawingModeChanged', (value) => {
    paint.setActive(false);
    mode = String(value || 'select');
    scheduleSnapshot();
  });
  subscribe('modifyPromptChanged', (value) => options.onMessage?.(String(value || 'Ready')));
  subscribe('cadCommandChanged', (value) => {
    activeTransformCommand = String(value || '').toUpperCase();
    scheduleSnapshot();
  });
  subscribe('drawingEditModeChanged', scheduleSnapshot);
  subscribe('clipboardAvailabilityChanged', (value) => {
    clipboardReady = Boolean(value);
    scheduleSnapshot();
  });
  subscribe('textInputStateChanged', (value) => {
    textInputActive = Boolean(value);
    scheduleSnapshot();
  });
  subscribe('trimResultChanged', (value) =>
    options.onMessage?.(value ? 'TRIM: segment trimmed' : 'TRIM: no crossing boundary found'),
  );
  subscribe('historyChanged', () => {
    if (!loading) options.onDirty?.();
    scheduleSnapshot();
  });
  for (const signal of ['sceneGraphChanged', 'objectChanged', 'objectRemoved', 'objectAdded']) {
    subscribe(signal, () => {
      invalidateObjectIndex();
      invalidateLayerTree();
      if (signal === 'sceneGraphChanged') { syncPersistentTextLabels(); largeEdits.sync(); }
      scheduleSnapshot();
    });
  }
  for (const signal of ['objectsChanged', 'historyChanged', 'editorCleared'])
    subscribe(signal, () => {
      invalidateObjectIndex();
      invalidateLayerTree();
    });
  const resize = new ResizeObserver(() => {
    if (!disposed) editor.signals.windowResize.dispatch();
  });
  resize.observe(container);
  const contextMenu = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest?.('.oda-native-grip, .oda-native-grip-menu')) return;
    event.preventDefault();
    if (event.shiftKey) options.onSnapMenu?.({ x: event.clientX, y: event.clientY });
    else if (mode === 'select' && !textInputActive)
      options.onContextMenu?.({ x: event.clientX, y: event.clientY });
  };
  viewport.dom.addEventListener('contextmenu', contextMenu);
  editor.signals.windowResize.dispatch();

  const fontCssCache = new Map<string, string>();
  let retainedFontBytes = 0;
  let largeDisplay: NativeDecoded['manifest']['largeDisplay'] | undefined;
  let tileLoader: ((name: string, signal: AbortSignal) => Promise<ArrayBuffer>) | undefined;
  let tileController = new AbortController();
  let tileTimer: ReturnType<typeof setTimeout> | undefined;
  const loadedTiles = new Map<string, Three.Group>();
  const loadingTiles = new Set<string>();
  const tileBytes = new Map<string, number>();
  let wantedTiles = new Set<string>();
  let persistentText: Three.Group | undefined;
  editor.updateCadViewport = ({camera,width,height}) => persistentText?.userData.cadTextSelection?.updateView(camera,width,height);
  const persistentSuppressedLabels = new Set<number>();
  function syncPersistentTextLabels() {
    if (!largeDisplay) return;
    persistentText?.userData.cadTextSelection?.invalidateView();
    const next = new Set<number>();
    editor.scene.traverse((object: DrawingObject) => {
      const labelId = object.userData.cadPersistentTextLabelId;
      if (object.userData.odaEditorCreated && Number.isInteger(labelId)) {
        next.add(labelId);
        const label=persistentText?.userData.cadTextSelection?.label(labelId);
        if(label) object.userData.nativeTextInstancePath=label.instancePath||[];
      }
    });
    for (const labelId of new Set([...persistentSuppressedLabels, ...next]))
      editor.setPersistentTextLabelVisible?.(labelId, !next.has(labelId));
    persistentSuppressedLabels.clear();
    for (const labelId of next) persistentSuppressedLabels.add(labelId);
  }
  editor.setPersistentTextLabelVisible = (labelId, visible) => {
    if (visible) persistentSuppressedLabels.delete(labelId);
    else persistentSuppressedLabels.add(labelId);
    persistentText?.userData.cadTextSelection?.setLabelVisible(labelId, visible);
  };
  const layerSelectionProxies = new Map<string, Three.Group>();
  editor.getCadDisplayPickCandidates = (rect, camera, exact) => persistentText?.userData.cadTextSelection?.query(rect,camera,exact) || [];
  editor.highlightCadDisplaySelection = (objects) => persistentText?.userData.cadTextSelection?.highlight(objects);
  let textOverlayPending: Promise<void> | undefined;
  async function ensureTextOverlay() {
    if (!largeDisplay?.textOverlay || persistentText || !tileLoader) return;
    if (textOverlayPending) return textOverlayPending;
    const controller = tileController;
    const name = largeDisplay.textOverlay;
    textOverlayPending = (async () => {
      const data = await tileLoader!(name, controller.signal);
      if (controller.signal.aborted) return;
      const root = await preparePacketRoot(bridge.decodeView(await bridge.unpackView(data)));
      if (controller.signal.aborted || disposed) { disposeObjects(root); return; }
      root.traverse((object) => {
        if (object.userData.cadPersistentText)
          object.visible = layerVisibility.get(String(object.userData.cadLayerId)) ?? true;
      });
      root.applyMatrix4(cadToEditor);
      root.userData.locked = true;
      persistentText = root;
      for (const labelId of persistentSuppressedLabels)
        root.userData.cadTextSelection?.setLabelVisible(labelId, false);
      for (const detail of loadedTiles.values()) detail.traverse((object) => {
        if (object.userData.cadText) object.visible = false;
      });
      editor.addObject(root);
      editor.signals.sceneGraphChanged.dispatch();
    })();
    try { await textOverlayPending; } finally { textOverlayPending = undefined; }
  }
  async function preparePacketRoot(decoded: NativeDecoded): Promise<Three.Group> {
    const fontModule = (await loadRuntime())[9] as {
      resolveDrawingFontFamily: (family: string) => string;
      loadDrawingFonts: (family: string) => Promise<unknown>;
      getDrawingFontCss: (family: string) => string;
    };
    const packetFonts = fontCssCache;
    let fontBytes = 0;
    if ((decoded.manifest.fonts?.length || 0) > 64) throw new Error('Font resource count limit');
    for (const resource of decoded.manifest.fonts || []) {
      if (!/^[a-f0-9]{64}$/.test(resource.sha256) || resource.data.length > 12 * 1024 * 1024)
        throw new Error('Invalid font resource');
      if (packetFonts.has(resource.sha256)) continue;
      const bytes = Uint8Array.from(atob(resource.data), (char) => char.charCodeAt(0));
      fontBytes += bytes.length;
      if (
        fontBytes > 16 * 1024 * 1024 ||
        retainedFontBytes + bytes.length > 16 * 1024 * 1024 ||
        packetFonts.size >= 64
      )
        throw new Error('Font resource size limit');
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
        v.toString(16).padStart(2, '0'),
      ).join('');
      if (digest !== resource.sha256) throw new Error('Font resource checksum mismatch');
      const name = `CAD Packet ${digest}`;
      const face = await new FontFace(name, bytes, {
        weight: resource.bold ? '700' : '400',
        style: resource.italic ? 'italic' : 'normal',
      }).load();
      if (disposed) throw new Error(i18n.t('message.editorClosed'));
      globalThis.document.fonts.add(face);
      packetFontFaces.add(face);
      packetFonts.set(digest, `"${name}"`);
      retainedFontBytes += bytes.length;
    }
    const families = new Set(
      (decoded.manifest.texts || []).flatMap((text) =>
        (text.layout.lines || []).flatMap((line) =>
          line.map((run) => fontModule.resolveDrawingFontFamily(run.family)),
        ),
      ),
    );
    await Promise.all([...families].map((family) => fontModule.loadDrawingFonts(family)));
    if (disposed) throw new Error(i18n.t('message.editorClosed'));
    const darkInk = ['DWF', 'PDF', 'SVG'].includes(decoded.manifest.scene.source?.format || '');
    const root = bridge.createView(decoded, THREE, {
      displayColor: (color: number) => (darkInk && color === 0 ? 0xe1e6eb : color),
      fontFamily: (family, hash) =>
        packetFonts.get(hash || '') ||
        fontModule.getDrawingFontCss(fontModule.resolveDrawingFontFamily(family)),
    });
    root.userData.cadRequestRender = () => editor.requestDrawingRender?.();
    if (darkInk)
      root.traverse((object) => {
        object.userData.cadDarkInk = true;
      });
    return root;
  }

  let tileViewRevision = 0;
  function scheduleTiles() {
    if (!largeDisplay || !tileLoader || disposed) return;
    tileViewRevision++;
    if (tileTimer) clearTimeout(tileTimer);
    tileTimer = setTimeout(() => void refreshTiles(), 200);
  }
  let refreshingTiles = false;
  let refreshTilesAgain = false;
  async function refreshTiles() {
    if (refreshingTiles) {
      refreshTilesAgain = true;
      return;
    }
    refreshingTiles = true;
    try {
      await refreshTilesPass();
    } finally {
      refreshingTiles = false;
      if (refreshTilesAgain) {
        refreshTilesAgain = false;
        scheduleTiles();
      }
    }
  }
  async function refreshTilesPass() {
    if (!largeDisplay || !tileLoader || !importedRoot || disposed) return;
    try { await ensureTextOverlay(); }
    catch (error) { if (!tileController.signal.aborted) options.onMessage?.(String(error)); }
    const controller = tileController;
    const viewRevision = tileViewRevision;
    editor.camera.updateMatrixWorld();
    const width = container.clientWidth,
      height = container.clientHeight;
    const visibleCandidates = largeDisplay.tiles
      .map((tile) => {
        const projected = [];
        for (const x of [tile.bounds[0][0], tile.bounds[1][0]])
          for (const y of [tile.bounds[0][1], tile.bounds[1][1]])
            for (const z of [tile.bounds[0][2], tile.bounds[1][2]]) {
              projected.push(
                // Tile bounds are WCS coordinates. The camera is framed in the
                // same WCS frame because each packet root restores its own origin.
                new THREE.Vector3(x,y,z).applyMatrix4(cadToEditor).project(editor.camera),
              );
            }
        const minX = Math.min(...projected.map((p) => p.x)),
          maxX = Math.max(...projected.map((p) => p.x));
        const minY = Math.min(...projected.map((p) => p.y)),
          maxY = Math.max(...projected.map((p) => p.y));
        const visible = maxX >= -1 && minX <= 1 && maxY >= -1 && minY <= 1;
        return {
          tile,
          visible,
          size: Math.max(((maxX - minX) * width) / 2, ((maxY - minY) * height) / 2),
          distance: Math.hypot((minX + maxX) / 2, (minY + maxY) / 2),
        };
      })
      .filter((t) => t.visible && t.size > 350)
      .sort((a, b) => a.distance - b.distance);
    const candidates = selectDetailTiles(visibleCandidates, tileBytes);
    const wanted = new Set(candidates.map((t) => t.tile.name));
    wantedTiles = wanted;
    for (const [name, root] of loadedTiles)
      if (!wanted.has(name)) {
        editor.removeObject(root);
        disposeObjects(root);
        loadedTiles.delete(name);
      }
    importedRoot.traverse((object) => {
      if (object.userData.cadTileId)
        object.visible =
          !loadedTiles.has(object.userData.cadTileId) &&
          (layerVisibility.get(String(object.userData.cadLayerId)) ?? true);
    });
    for (const { tile } of candidates) {
      if (viewRevision !== tileViewRevision) break;
      if (loadedTiles.has(tile.name) || loadingTiles.has(tile.name)) continue;
      loadingTiles.add(tile.name);
      try {
        const data = await tileLoader(tile.name, controller.signal);
        if (controller.signal.aborted) return;
        if (viewRevision !== tileViewRevision) break;
        const compressed =
          data.byteLength >= 12 &&
          new TextDecoder().decode(new Uint8Array(data, 0, 8)) === 'CADVIEWZ';
        const expandedBytes = compressed ? new DataView(data).getUint32(8, true) : data.byteLength;
        tileBytes.set(tile.name, expandedBytes);
        const retainedBytes = [...loadedTiles.keys()].reduce(
          (sum, name) => sum + (tileBytes.get(name) || 0),
          0,
        );
        if (retainedBytes + expandedBytes > DETAIL_BYTE_BUDGET) continue;
        const decoded = bridge.decodeView(await bridge.unpackView(data));
        // Lettering has its own permanent, shared-glyph packet. Geometry tile
        // eviction must never remove it or draw duplicate glyphs over it.
        if (persistentText) decoded.manifest.texts = [];
        const root = await preparePacketRoot(decoded);
        if (
          controller.signal.aborted ||
          viewRevision !== tileViewRevision ||
          !wantedTiles.has(tile.name)
        ) {
          disposeObjects(root);
          break;
        }
        const entities = new Map(decoded.manifest.scene.entities.map((e) => [e.id, e]));
        const names = new Map(layerDefinitions.map((l) => [l.id, l.name]));
        root.userData.locked = true;
        root.name = tile.name;
        root.traverse((object: DrawingObject) => {
          if (!object.geometry) return;
          const entity = entities.get(String(object.userData.cadEntityId));
          object.userData.drawingEntityId = tile.name + ':' + (entity?.id || object.uuid);
          object.userData.entityType = entity?.nativeType || object.type;
          object.userData.handle = entity?.handle || entity?.id;
          object.userData.layer = names.get(String(object.userData.cadLayerId));
          object.userData.cadInstancePath = entity?.instancePath || [];
          object.userData.cadSourceEntity = entity;
          const layer=layerDefinitions.find(l=>l.id===String(object.userData.cadLayerId));
          object.userData.layerLocked = typeof layer?.flags === 'object' ? Boolean(layer.flags?.locked) : Boolean(Number(layer?.flags||0)&4);
          object.userData.cadDisplayOnly = true;
          object.visible &&=
            (layerVisibility.get(String(object.userData.cadLayerId)) ?? true) &&
            (editor.scene.userData.cadNodeVisibility?.[treeKey(object)] ?? true);
        });
        // createView already positions this packet root at its own WCS origin;
        // translating it again relative to the overview origin double-shifts tiles.
        root.applyMatrix4(cadToEditor);
        root.updateMatrixWorld(true);
        root.traverse((object: DrawingObject) => {
          if (object.geometry) {
            object.userData.cadPropertyInitialWorld = object.matrixWorld.clone();
            const entity=entities.get(String(object.userData.cadEntityId));
            if(entity){object.userData.drawingDescriptor=nativeDescriptor(entity,object);object.userData.cadAllowAnalyticSnaps=Boolean(object.userData.drawingDescriptor.geometry);}
          }
        });
        largeEdits.bind(root,tile.name);
        await editor.loader.optimizeNativeDisplay(root);
        if(controller.signal.aborted || !wantedTiles.has(tile.name)) { disposeObjects(root); continue; }
        loadedTiles.set(tile.name, root);
        editor.addObject(root);
        importedRoot?.traverse((object) => {
          if (object.userData.cadTileId === tile.name) object.visible = false;
        });
        scheduleSnapshot();
        editor.signals.sceneGraphChanged.dispatch();
      } catch (error) {
        if (!controller.signal.aborted) options.onMessage?.(String(error));
      } finally {
        loadingTiles.delete(tile.name);
      }
    }
    editor.signals.sceneGraphChanged.dispatch();
  }
  subscribe('cameraChanged', scheduleTiles);
  subscribe('windowResize', scheduleTiles);

  const handle: ThreeEditorHandle = {
    selectLayerNode(id) {
      if(largeDisplay && layerDefinitions.some(layer=>layer.id===id)) {
        let proxy=layerSelectionProxies.get(id);
        if(!proxy){
          const layer=layerDefinitions.find(item=>item.id===id)!;
          proxy=new THREE.Group();
          proxy.name=layer.name||id;
          proxy.userData={cadLayerSelectionProxy:true,cadDisplayLayerSelection:true,cadDisplayLayerId:id,cadLayerId:id,entityType:'Layer',layer:layer.name||id,drawingEntityId:'layer:'+id,locked:true};
          editor.addObject(proxy);
          layerSelectionProxies.set(id,proxy);
        }
        // A layer can contain tens of thousands of tiled entities. Selecting a
        // single logical proxy keeps the selection/highlight path constant-size;
        // the persistent glyph batches tint every label in the selected layer.
        editor.selectObjects([proxy]);
        return;
      }
      const matches = nodeObjects(id);
      if (matches.length) {
        editor.selectObjects(matches);
        return;
      }
      const objects = drawingObjects();
      const direct = objects.find((object) => object.uuid === id);
      if (direct)
        editor.selectObjects(
          objects.filter(
            (object) => object.userData.drawingEntityId === direct.userData.drawingEntityId,
          ),
        );
      else
        editor.selectObjects(
          objects.filter((object) => {
            const prefix = `${layerId(object)}/${(object.userData.cadTreePath || object.userData.cadInstancePath || []).join('/')}`;
            return prefix === id || prefix.startsWith(id + '/');
          }),
        );
    },
    setLayerNodeVisible(id, visible) {
      const objects = nodeObjects(id);
      const state = { ...editor.scene.userData.cadNodeVisibility };
      for (const object of objects) state[treeKey(object)] = visible;
      recordVisibility(
        visible ? 'Show drawing node' : 'Hide drawing node',
        () => {
          for (const object of objects)
            show(object, visible && (layerVisibility.get(layerId(object)) ?? true));
        },
        state,
      );
    },
    zoomLayerNode(id) {
      focusObjects(nodeObjects(id));
    },
    async loadDrawing(buffer, filename, loadArtifact) {
      tileController.abort();
      tileController = new AbortController();
      loadedTiles.clear();
      if (persistentText) { editor.removeObject(persistentText); disposeObjects(persistentText); }
      persistentText = undefined;
      textOverlayPending = undefined;
      tileBytes.clear();
      loadingTiles.clear();
      largeDisplay = undefined;
      editor.scene.userData.cadLargeSuppressedKeys=[];
      editor.scene.userData.cadLargeSourceIdentities={};
      tileLoader = loadArtifact;
      if (disposed) throw new Error(i18n.t('message.editorClosed'));
      for (const face of packetFontFaces) globalThis.document.fonts.delete(face);
      packetFontFaces.clear();
      fontCssCache.clear();
      retainedFontBytes = 0;
      const decoded = bridge.decodeView(await bridge.unpackView(buffer));
      largeDisplay = decoded.manifest.largeDisplay;
      persistentSuppressedLabels.clear();
      const root = await preparePacketRoot(decoded);
      const fonts = (await loadRuntime())[9] as {
        resolveDrawingFontStyle: (name: string) => Record<string, string> | null;
      };
      const entities = new Map(
        decoded.manifest.scene.entities.map((entity) => [entity.id, entity]),
      );
      const layerNames = new Map(
        decoded.manifest.scene.layers.map((layer) => [layer.id, layer.name || layer.id]),
      );
      root.name = filename;
      if (largeDisplay) root.userData.locked = true;
      root.traverse((object: DrawingObject) => {
        if (!object.geometry) return;
        const entityId = String(object.userData.cadEntityId || object.userData.cadText?.id || '');
        const entity = entities.get(entityId) || object.userData.cadText;
        object.userData.cadEntityId = entityId;
        object.userData.cadSourceEntity = entity;
        object.userData.cadDisplayOnly = Boolean(largeDisplay || entity?.displayOnly);
        object.userData.drawingEntityId = entityId || object.uuid;
        object.userData.layer = layerNames.get(String(object.userData.cadLayerId)) || '0';
        object.userData.entityType = entity?.nativeType || entity?.geometry?.kind || object.type;
        if (object.userData.cadText) {
          const cad = object.userData.cadText,
            geometry = cad.geometry;
          object.userData.text = String(cad.displayText ?? geometry.text ?? '');
          Object.assign(
            object.userData,
            fonts.resolveDrawingFontStyle(String(cad.textStyle?.fontName || 'Arial')) || {
              fontFamily: 'Arial',
            },
          );
          object.userData.textSize = Number(geometry.height) || 2;
          object.userData.textColor = propertyColor(object);
          object.userData.odaDrawingRole = 'text';
        }
        object.userData.cadInstancePath = entity?.instancePath || [];
        object.userData.handle = entity?.handle || entityId;
        object.userData.drawingDescriptor = {
          source: { handle: entityId || object.uuid, instancePath: [] },
          type: object.userData.entityType,
          layer: object.userData.layer,
          geometry: null,
          reason: 'Use Move, Rotate or Scale to transform native entities.',
        };
        // Preserve analytic source metadata on fills too: one entity may have
        // multiple render primitives; the snapshot collector deduplicates them.
        if (!largeDisplay && entity && !object.userData.cadText) {
          object.userData.cadAnalytic = entity;
          object.userData.cadOriginalPositions = Array.from(
            object.geometry.getAttribute('position').array,
          );
        }
      });
      root.applyMatrix4(cadToEditor);
      root.updateMatrixWorld(true);
      root.traverse((object: DrawingObject) => {
        if (!object.geometry) return;
        object.userData.cadPropertyInitialWorld = object.matrixWorld.clone();
        object.userData.drawingDescriptor = nativeDescriptor(
          entities.get(String(object.userData.cadEntityId)),
          object,
        );
        const layer = decoded.manifest.scene.layers.find(
          (item) => item.id === object.userData.cadLayerId,
        );
        object.userData.layerLocked =
          typeof layer?.flags === 'object'
            ? Boolean(layer.flags.locked)
            : Boolean(Number(layer?.flags) & 4);
      });
      loading = true;
      try {
        handle.command('SELECT');
        for (const child of [...editor.scene.children]) {
          editor.removeObject(child);
          disposeObjects(child);
        }
        editor.geometries = {};
        importedRoot = root;
        if (largeDisplay) scheduleTiles();
        isolationStack = [];
        hiddenObjects = [];
        pendingCommand = '';
        pendingMirror = '';
        layerVisibility.clear();
        layerSelectionProxies.clear();
        editor.scene.userData.cadNodeVisibility = {};
        layerDefinitions = decoded.manifest.scene.layers.map((layer) => {
          const flags = layer.flags;
          const hidden =
            typeof flags === 'number' ? Boolean(flags & 1) : Boolean(flags?.off || flags?.frozen);
          const visible = layer.visible ?? (!hidden && (layer.color?.aci ?? 7) >= 0);
          layerVisibility.set(layer.id, visible);
          return { ...layer };
        });
        editor.scene.userData.cadLayers = layerDefinitions;
        editor.scene.userData.cadUnits = decoded.manifest.scene.units;
        const world = new THREE.Matrix4().fromArray(
          transpose(decoded.manifest.coordinates.viewToWcs || identity),
        );
        editor.scene.userData.cadCoordinates = {
          viewToWcs: transpose(world.multiply(cadToEditor.clone().invert()).toArray()),
        };
        const sourceFormat = (decoded.manifest.scene as unknown as { source?: { format?: string } })
          .source?.format;
        editor.scene.background = new THREE.Color(drafting.backgroundColor);
        // Native plot colors remain in cadOriginalStyle/Properties/export;
        // only pure-black display ink is lifted on the dark workspace.
        if (['DWF', 'PDF', 'SVG'].includes(sourceFormat || ''))
          root.traverse((object: DrawingObject) => {
            const material = Array.isArray(object.material) ? object.material[0] : object.material;
            if (material && 'color' in material && (material.color as Three.Color).getHex() === 0) {
              (material.color as Three.Color).setHex(0xe1e6eb);
              object.userData.cadOriginalDisplayColor = 0xe1e6eb;
            } else if (
              material &&
              'color' in material &&
              (object as Three.Mesh).isMesh &&
              !object.userData.cadTextVector &&
              (material.color as Three.Color).getHex() === 0xffffff
            ) {
              // Paper-white fills are masks on the sheet; show them as workspace, not glare.
              (material.color as Three.Color).setHex(0x111820);
              object.userData.cadOriginalDisplayColor = 0x111820;
            }
          });
        editor.addObject(root);
        workspace.reset();
        if (largeDisplay) focusLargeDisplay(root);
        else {
          editor.focusTop(root);
          void batchDrawing(root).catch((error) => console.warn('CAD render batching skipped.', error));
        }
        editor.history.clear();
        editor.deselect();
        selection = [];
        mode = 'select';
        emitSnapshot();
      } finally {
        loading = false;
      }
    },
    async commitTextEdit() {
      return (await editor.commitTextInput?.()) ?? true;
    },
    captureWorkspace() {
      return workspace.capture();
    },
    async restoreWorkspace(state) {
      loading = true;
      try {
        await workspace.restore(state);
        largeEdits.sync();
        emitSnapshot();
      } finally {
        loading = false;
      }
    },
    snapshot() {
      if (!importedRoot) throw new Error(i18n.t('message.openBeforeExport'));
      if (largeDisplay) {
        const edits=new THREE.Group();edits.userData={...editor.scene.userData};
        editor.scene.updateMatrixWorld(true);
        const removed=Object.values(editor.scene.userData.cadLargeSourceIdentities||{});
        for(const object of editor.scene.children) {
          if(!(object.userData.odaEditorCreated || object.userData.drawType) || object.userData.cadDisplayOnly || object.userData.cadRole==='helper')continue;
          const copy=object.clone(true);object.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale);edits.add(copy);
          if(object.userData.nativeTextSourceHandle)removed.push({handle:object.userData.nativeTextSourceHandle,instancePath:object.userData.nativeTextInstancePath||[]});
        }
        return {schemaVersion:'cad-large-edit-snapshot-v1',removedSources:removed,snapshot:bridge.captureSnapshot(edits,THREE)};
      }
      editor.scene.traverse((object: DrawingObject) => {
        if (!object.geometry) return;
        object.userData.cadLayerId ||= layerId(object);
        const initial = object.userData.cadInitialWorld as
          Three.Matrix4 | { elements?: number[] } | undefined;
        if (initial && !('clone' in initial) && initial.elements) {
          object.userData.cadInitialWorld = new THREE.Matrix4().fromArray(initial.elements);
        }
      });
      const result = bridge.captureSnapshot(editor.scene, THREE);
      const signatures = new Set<string>();
      const ids = new Map<string, number>();
      result.entities = result.entities.filter((entity) => {
        const signature = JSON.stringify([
          entity.id,
          entity.layerId,
          entity.matrix,
          entity.geometry,
          entity.style,
          entity.visible,
        ]);
        if (signatures.has(signature)) return false;
        signatures.add(signature);
        const count = ids.get(entity.id) || 0;
        ids.set(entity.id, count + 1);
        if (count) entity.id = `${entity.id}:copy:${count}`;
        return true;
      });
      return result;
    },
    command(input) {
      if (disposed) return false;
      const raw = input.trim();
      const upper = raw.toUpperCase();
      if (upper === 'PAINT' || upper === 'HATCH' || upper === 'H') return handle.action('PAINT');
      if (upper === 'ESC') paint.setActive(false);
      if (['GROUP', 'G'].includes(upper)) return handle.action('GROUP');
      if (['EXPLODE', 'X'].includes(upper)) return handle.action('EXPLODE');
      if (['ZOOM PREVIOUS', 'ZP'].includes(upper)) {
        editor.setView('previous');
        return true;
      }
      const snapOverride: Record<string, string> = {
        END: 'endpoint',
        MID: 'midpoint',
        CEN: 'center',
        QUA: 'quadrant',
        INT: 'intersection',
        PER: 'perpendicular',
        TAN: 'tangent',
        NEA: 'nearest',
        NON: 'none',
        GCE: 'geometricCenter',
        NOD: 'node',
        INS: 'insertion',
        APP: 'apparentIntersection',
        EXT: 'extension',
        PAR: 'parallel',
      };
      if (snapOverride[upper]) {
        editor.setOneShotSnap?.(snapOverride[upper]);
        return true;
      }
      if (editor.getCadTransformPrompt?.() && editor.handleCadTransformInput?.(raw)) return true;
      // Active EXTEND/FILLET/CHAMFER/... tools take their typed options and Enter.
      if (editor.handleModifyToolInput?.(raw)) return true;
      const selectionModify = /^(DIVIDE|DIV|ARRAYRECT)\s+(.+)$/.exec(upper);
      const pendingModify = ['DIVIDE', 'ARRAYRECT'].includes(pendingCommand) && /^[\d.]/.test(raw);
      if (selectionModify || pendingModify) {
        const name = pendingModify ? pendingCommand : selectionModify![1] === 'DIV' ? 'DIVIDE' : selectionModify![1];
        const values = (pendingModify ? raw : selectionModify![2]).split(/[\s,;]+/).filter(Boolean).map(Number);
        pendingCommand = '';
        editor.runSelectionModify?.(name, values);
        lastCommand = raw;
        scheduleSnapshot();
        return true;
      }
      if (!raw) {
        if (mode !== 'select' || textInputActive) editor.signals.drawingSaveRequested.dispatch();
        else if (lastCommand) return handle.command(lastCommand);
        return true;
      }
      if (pendingCommand === 'OFFSET' && Number(raw) > 0) {
        pendingCommand = '';
        editor.offsetDistance = Number(raw);
        editor.setDrawingMode('offset');
        return true;
      }
      const offset = /^(?:OFFSET|OF)\s+([+]?\d*\.?\d+)$/.exec(upper);
      if (offset) {
        editor.offsetDistance = Number(offset[1]);
        editor.setDrawingMode('offset');
        lastCommand = raw;
        return true;
      }
      const direct = /^(MOVE|M|COPY|CO)\s+([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)$/.exec(upper);
      if (direct) {
        editor.startCadTransform?.(['COPY', 'CO'].includes(direct[1]) ? 'copy' : 'move');
        editor.handleCadTransformInput?.('#0,0');
        editor.handleCadTransformInput?.(`@${direct[2]},${direct[3]}`);
        editor.cancelCadTransform?.();
        lastCommand = raw;
        return true;
      }
      const array = /^(?:ARRAY|ARR)\s+(\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)$/.exec(
        upper,
      );
      if (array) {
        const count = Number(array[1]);
        if (count < 1 || count > 50) throw new RangeError('ARRAY count must be between 1 and 50.');
        const copies: Three.Object3D[] = [];
        for (let index = 1; index <= count; index++)
          for (const source of selectedObjects()) {
            const clone = source.clone(true) as DrawingObject;
            clone.traverse((object: DrawingObject) => {
              if (object.geometry) object.geometry = object.geometry.clone();
              if (object.material)
                object.material = Array.isArray(object.material)
                  ? object.material.map((item) => item.clone())
                  : object.material.clone();
              object.userData.drawingEntityId = `entity:${clone.uuid}`;
              if (object.userData.drawingDescriptor)
                object.userData.drawingDescriptor.source = {
                  ...object.userData.drawingDescriptor.source,
                  handle: null,
                };
            });
            source.updateWorldMatrix(true, true);
            source.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
            clone.position.add(
              new THREE.Vector3(-Number(array[2]) * index, 0, Number(array[3]) * index),
            );
            copies.push(clone);
          }
        if (copies.length) editor.execute(new commands.AddMultipleObjectsCommand(editor, copies));
        lastCommand = raw;
        return true;
      }
      const circleSize = /^(?:RADIUS|RAD|DIAMETER|DIA)\s+([+]?\d*\.?\d+)$/.exec(upper);
      if (mode === 'circle' && circleSize) {
        editor.signals.drawingCircleSizeRequested.dispatch(
          Number(circleSize[1]) / (/^(DIA)/.test(upper) ? 2 : 1),
        );
        return true;
      }
      if (
        mode === 'arc' &&
        Number.isFinite(Number(raw)) &&
        ['sca', 'scl', 'sea', 'ser', 'csa', 'csl'].includes(drafting.arcMethod)
      ) {
        editor.signals.drawingArcValueRequested.dispatch(Number(raw));
        return true;
      }
      if (mode === 'circle' && /^\d+(\.\d+)?$/.test(raw) && Number(raw) > 0) {
        editor.signals.drawingCircleSizeRequested.dispatch(Number(raw));
        return true;
      }
      const definition = registry.resolveCommand(raw);
      const command = definition?.command || raw.toUpperCase();
      if (definition && !['REPEAT', 'UNDO', 'REDO'].includes(command)) lastCommand = raw;
      scheduleSnapshot();
      if (
        definition?.tool &&
        editor.startModifyTool?.(definition.tool, raw.split(/\s+/).slice(1).join(' '))
      ) {
        pendingCommand = '';
        return true;
      }
      if (command === 'JOIN') {
        pendingCommand = '';
        editor.runSelectionModify?.('JOIN');
        return true;
      }
      if (command === 'DIVIDE' || command === 'ARRAYRECT') {
        pendingCommand = command;
        options.onMessage?.(
          i18n.t(command === 'DIVIDE' ? 'modifyTool.divide.count' : 'modifyTool.arrayRect.usage'),
        );
        return true;
      }
      if (definition?.tool) {
        editor.setDrawingEditMode(false);
        editor.setDrawingMode(definition.tool);
        if (definition.tool === 'arc')
          editor.signals.drawingArcMethodChanged.dispatch(drafting.arcMethod);
        options.onMessage?.(
          i18n.t('message.pickPoints', { command: definition.command }),
        );
        return true;
      }
      if (['SELECT', 'ESC', 'CANCEL'].includes(command)) {
        pendingCommand = '';
        pendingMirror = '';
        if (editor.cancelNativeGeometryEdit?.() || editor.cancelGizmoPreview?.()) return true;
        editor.cancelCadTransform?.();
        editor.cancelSelectionGesture?.();
        editor.cancelClipboardPreview?.();
        editor.signals.drawingCancelRequested.dispatch();
        editor.setDrawingMode('select');
        editor.setDrawingEditMode(false);
        editor.signals.selectionSetRequested.dispatch([]);
        return true;
      }
      if (['ZOOM', 'ZOOM EXTENTS', 'FIT', 'Z', 'ZE'].includes(command)) {
        handle.fit();
        return true;
      }
      if (command === 'UNDO') {
        handle.undo();
        return true;
      }
      if (command === 'REDO') {
        handle.redo();
        return true;
      }
      if (['MOVE', 'ROTATE', 'SCALE', 'COPY'].includes(command)) {
        editor.setDrawingMode('select');
        editor.startCadTransform?.(command.toLowerCase());
        return true;
      }
      if (command === 'ERASE') {
        const selected = largeEdits.prepare(selection.length ? selection : editor.selected ? [editor.selected] : []);
        // One batched command: per-object RemoveObjectCommands cost an
        // indexOf + splice each, quadratic when erasing thousands of siblings.
        if (selected.length) editor.execute(new commands.RemoveObjectsCommand(editor, selected));
        editor.signals.selectionSetRequested.dispatch([]);
        return true;
      }
      if (command === 'EDIT') {
        editor.setDrawingEditMode(true);
        return true;
      }
      if (command === 'TRIM') {
        editor.setDrawingMode('trim');
        return true;
      }
      if (command === 'OSNAP') {
        handle.setSnap(!editor.objectSnapMode);
        return true;
      }
      if (command === 'ORTHO') {
        handle.setOrtho(!editor.orthoMode);
        return true;
      }
      if (['POLAR', 'F10'].includes(command)) {
        handle.setSettings({ polar: !drafting.polar });
        return true;
      }
      if (['DYN', 'F12'].includes(command)) {
        handle.setSettings({ dynamicInput: !drafting.dynamicInput });
        return true;
      }
      if (['OTRACK', 'F11'].includes(command)) {
        handle.setSettings({ tracking: !drafting.tracking });
        return true;
      }
      if (['LEN', 'LENGTHINPUT'].includes(command) && !selectedObjects().length) {
        handle.setSettings({ lengthInput: !drafting.lengthInput });
        return true;
      }
      if (command === 'REPEAT') return lastCommand ? handle.command(lastCommand) : true;
      if (command === 'COPYBASE') {
        editor.startCopyBase?.();
        return true;
      }
      if (command === 'OFFSET') {
        pendingCommand = 'OFFSET';
        options.onMessage?.(i18n.t('message.offsetDistance'));
        return true;
      }
      if (command === 'ARRAY') {
        options.onMessage?.(i18n.t('message.arrayUsage'));
        return true;
      }
      if (['ZOOM IN', 'ZOOM OUT', 'ZI', 'ZO'].includes(command)) {
        editor.setView('remember');
        editor.camera.zoom *= ['ZOOM IN', 'ZI'].includes(command) ? 1.2 : 0.8;
        editor.camera.updateProjectionMatrix();
        editor.signals.cameraChanged.dispatch(editor.camera);
        return true;
      }
      if (['ZOOM OBJECT', 'ZOOBJECT'].includes(command)) {
        if (selectedObjects()[0]) editor.focus(selectedObjects()[0]);
        return true;
      }
      if (['ZOOM LAYER', 'ZL'].includes(command)) {
        if (selectedObjects()[0]) handle.zoomLayer(layerId(selectedObjects()[0]));
        return true;
      }
      if (['LAYERS', 'LA'].includes(command)) {
        options.onAction?.('layers');
        return true;
      }
      if (['PROPERTIES', 'CHPROP', 'PEDIT', 'STRETCH'].includes(command)) {
        options.onAction?.('properties');
        return true;
      }
      if (['HELP', '?'].includes(command)) {
        options.onAction?.('help');
        return true;
      }
      if (['TEXTEDIT', 'DDEDIT'].includes(command)) {
        editor.signals.textEditRequested.dispatch(editor.selected);
        return true;
      }
      if (['LENGTH', 'PERIMETER', 'LEN'].includes(command)) {
        let length = 0,
          segments = 0;
        for (const root of selectedObjects())
          root.traverse((object: DrawingObject) => {
            if (!('isLine' in object) || !object.isLine || !object.geometry) return;
            const points = object.geometry.getAttribute('position');
            const stride = 'isLineSegments' in object && object.isLineSegments ? 2 : 1;
            for (let i = 0; i + 1 < points.count; i += stride) {
              length += object
                .localToWorld(new THREE.Vector3().fromBufferAttribute(points, i))
                .distanceTo(
                  object.localToWorld(new THREE.Vector3().fromBufferAttribute(points, i + 1)),
                );
              segments++;
            }
          });
        options.onMessage?.(i18n.t('message.length', { length: length.toLocaleString(i18n.language), segments }));
        return true;
      }
      if (command === 'AREA') {
        const object = selectedObjects()[0];
        if (object?.geometry) {
          const attr = object.geometry.getAttribute('position'),
            points: Three.Vector3[] = [];
          for (let i = 0; i < attr.count; i++)
            points.push(object.localToWorld(new THREE.Vector3().fromBufferAttribute(attr, i)));
          const twiceArea = points.reduce(
            (sum, point, i) =>
              sum +
              point.x * points[(i + 1) % points.length].z -
              points[(i + 1) % points.length].x * point.z,
            0,
          );
          options.onMessage?.(i18n.t('message.area', { area: Math.abs(twiceArea / 2).toLocaleString(i18n.language) }));
        } else editor.setDrawingMode('area');
        return true;
      }
      if (
        [
          'CUT',
          'COPYCLIP',
          'PASTE',
          'MIRROR',
          'ISOLATEOBJECTS',
          'ISOLATE',
          'HIDEOBJECTS',
          'HIDE',
          'UNISOLATEOBJECTS',
          'UNISOLATE',
          'UNHIDE',
          'UNHIDEALL',
          'LAYISO',
          'LAYUNISO',
          'LAYON',
          'LAYOFF',
        ].includes(command)
      )
        return handle.action(command === 'COPYCLIP' ? 'COPY' : command);
      if (raw && (/^[@#]?[+-]?[\d.]+\s*[,<]/.test(raw) || /^\d+(\.\d+)?$/.test(raw))) {
        editor.signals.drawingCoordinateRequested.dispatch(raw);
        return true;
      }
      options.onMessage?.(
        i18n.t('message.unknownCommand', { command: raw }),
      );
      return false;
    },
    fit() {
      if (largeDisplay) focusLargeDisplay(editor.scene);
      else editor.focusTop(editor.scene);
    },
    undo() {
      editor.undo();
      scheduleSnapshot();
    },
    redo() {
      editor.redo();
      scheduleSnapshot();
    },
    setLayerVisible(id, visible) {
      layerVisibility.set(id, visible);
      const layer = layerDefinitions.find((item) => item.id === id);
      if (layer) {
        layer.visible = visible;
        if (typeof layer.flags === 'number') layer.flags = visible ? layer.flags & ~1 : layer.flags;
        else
          layer.flags = {
            ...layer.flags,
            off: !visible,
            frozen: visible ? false : layer.flags?.frozen,
          };
        if (layer.color?.aci)
          layer.color = {
            ...layer.color,
            aci: visible ? Math.abs(layer.color.aci) : -Math.abs(layer.color.aci),
          };
      }
      const nodeVisibility = editor.scene.userData.cadNodeVisibility as
        Record<string, boolean> | undefined;
      const hasNodeVisibility = Boolean(nodeVisibility && Object.keys(nodeVisibility).length);
      for (const object of drawingObjectIndex().byLayer.get(id) || []) {
        const next = visible && (!hasNodeVisibility || (nodeVisibility![treeKey(object)] ?? true));
        show(object, next);
      }
      invalidateLayerTree();
      scheduleLayerVisibilityChanged();
      if (!loading) options.onDirty?.();
      scheduleSnapshot();
      if (largeDisplay)
        persistentText?.traverse((object) => {
          if (object.userData.cadLayerId === id) object.visible = visible;
        });
      if (largeDisplay)
        importedRoot?.traverse((object) => {
          if (object.userData.cadLayerId === id && object.userData.cadTileId)
            object.visible = visible && !loadedTiles.has(object.userData.cadTileId);
        });
    },
    setGrid(enabled) {
      drafting.grid = enabled;
      editor.signals.showGridChanged.dispatch(enabled);
      scheduleSnapshot();
    },
    setOrtho(enabled) {
      handle.setSettings({ ortho: enabled });
    },
    setSnap(enabled) {
      handle.setSettings({ snap: enabled });
    },
    action(action, pointer) {
      const upper = action.toUpperCase();
      if (upper === 'PAINT') {
        const active = !paint.active;
        editor.setDrawingMode('select');
        editor.setDrawingEditMode(false);
        paint.setActive(active);
        mode = active ? 'paint' : 'select';
        scheduleSnapshot();
        options.onMessage?.(
          i18n.t('message.paintHint'),
        );
        return true;
      }
      paint.setActive(false);
      if (upper === 'GROUP') {
        if (!editableSelection() || selectedObjects().length < 2) return false;
        largeEdits.prepare(selectedObjects());
        editor.setDrawingMode('select');
        editor.setDrawingEditMode(false);
        editor.execute(new commands.GroupDrawingObjectsCommand(editor, selectedObjects()));
        scheduleSnapshot();
        return true;
      }
      if (upper === 'EXPLODE') {
        if (!canExplode()) return false;
        void explodeSelection();
        return true;
      }
      if (upper === 'RESIZE_TEXT') {
        if (largeDisplay && !textCapability()?.canResize) return false;
        try {
          handle.setTextBoundsEditMode(!editor.textBoundsEditMode);
        } catch (error) {
          options.onMessage?.(error instanceof Error ? error.message : String(error));
        }
        return true;
      }
      if (upper === 'CUT') {
        editor.signals.clipboardCutRequested.dispatch();
        return true;
      }
      if (upper === 'COPY') {
        editor.signals.clipboardCopyRequested.dispatch();
        return true;
      }
      if (upper === 'PASTE') {
        editor.signals.clipboardPasteRequested.dispatch(pointer);
        return true;
      }
      if (upper === 'ARC_CONTINUE') {
        editor.setDrawingMode('arc');
        editor.signals.drawingArcContinueRequested.dispatch();
        return true;
      }
      if (upper === 'SAVE_EDIT') {
        editor.signals.drawingEditSaveRequested.dispatch();
        return true;
      }
      if (upper === 'CANCEL_EDIT') {
        editor.signals.drawingEditCancelRequested.dispatch();
        return true;
      }
      if (upper === 'SAVE') {
        editor.signals.drawingSaveRequested.dispatch();
        return true;
      }
      if (upper === 'CANCEL') {
        editor.signals.drawingCancelRequested.dispatch();
        return true;
      }
      if (upper === 'BLOCK_TEXT') {
        options.onAction?.('block-text');
        return true;
      }
      if (upper === 'PROPERTIES') {
        options.onAction?.('properties');
        return true;
      }
      if (upper === 'PALETTE') {
        options.onAction?.('palette');
        return true;
      }
      if (upper === 'MIRROR' || action.startsWith('mirror-')) {
        if (!selectedObjects().length) {
          pendingMirror = action;
          options.onMessage?.(i18n.t('message.mirrorSelect'));
          return true;
        }
        editor.setDrawingMode('select');
        editor.setDrawingEditMode(true);
        editor.signals.editCommandRequested.dispatch(upper === 'MIRROR' ? 'mirror' : action);
        return true;
      }
      const targets = selectedObjects();
      const targetGeometry = drawingObjects().filter((object) =>
        targets.some((target) => {
          for (let node: Three.Object3D | null = object; node; node = node.parent)
            if (node === target) return true;
          return false;
        }),
      );
      if (['ISOLATEOBJECTS', 'ISOLATE', 'LAYISO'].includes(upper)) {
        if (!targets.length) {
          options.onMessage?.(i18n.t('message.selectFirst'));
          return true;
        }
        recordVisibility('Isolate drawing objects', () => {
          isolationStack.push(drawingObjects().map((object) => [object, shown(object)]));
          if (isolationStack.length > 20) isolationStack.shift();
          const ids = new Set(targets.map(layerId));
          for (const object of drawingObjects())
            show(object, upper === 'LAYISO' ? ids.has(layerId(object)) : targetGeometry.includes(object));
          if (upper === 'LAYISO')
            for (const id of layerVisibility.keys()) layerVisibility.set(id, ids.has(id));
        });
        return true;
      }
      if (['UNISOLATEOBJECTS', 'UNISOLATE', 'LAYUNISO'].includes(upper)) {
        recordVisibility('Restore drawing visibility', () => {
          const state = upper === 'LAYUNISO' ? isolationStack.pop() : isolationStack[0];
          if (upper !== 'LAYUNISO') isolationStack = [];
          for (const [object, visible] of state || []) show(object, visible);
          if (upper !== 'LAYUNISO') {
            for (const [object, visible] of hiddenObjects) show(object, visible);
            hiddenObjects = [];
          }
          for (const id of layerVisibility.keys()) {
            const objects = drawingObjects().filter((object) => layerId(object) === id);
            if (objects.length)
              layerVisibility.set(
                id,
                objects.some((object) => shown(object)),
              );
          }
        });
        return true;
      }
      if (['HIDEOBJECTS', 'HIDE', 'LAYOFF'].includes(upper)) {
        if (!targets.length) {
          pendingCommand = 'HIDE';
          options.onMessage?.(i18n.t('message.hideSelect'));
          return true;
        }
        recordVisibility('Hide drawing objects', () => {
          const ids = new Set(targets.map(layerId));
          const objects =
            upper === 'LAYOFF'
              ? drawingObjects().filter((object) => ids.has(layerId(object)))
              : targetGeometry;
          for (const object of objects) {
            if (!hiddenObjects.some(([hidden]) => hidden === object))
              hiddenObjects.push([object, shown(object)]);
            show(object, false);
          }
          if (upper === 'LAYOFF') for (const id of ids) layerVisibility.set(id, false);
        });
        editor.signals.selectionSetRequested.dispatch([]);
        return true;
      }
      if (['UNHIDE', 'UNHIDEALL', 'LAYON'].includes(upper)) {
        recordVisibility('Show drawing objects', () => {
          if (upper === 'LAYON') {
            for (const object of drawingObjects()) show(object, true);
            for (const id of layerVisibility.keys()) layerVisibility.set(id, true);
          } else for (const [object, visible] of hiddenObjects) show(object, visible);
          hiddenObjects = [];
        });
        return true;
      }
      return handle.command(action);
    },
    setSettings(patch) {
      Object.assign(drafting, patch);
      if (patch.snapModes)
        drafting.snapModes = {
          ...editor.objectSnapModes,
          ...patch.snapModes,
        } as EditorDraftingSettings['snapModes'];
      if (patch.ortho === true) drafting.polar = false;
      if (patch.polar === true) drafting.ortho = false;
      drafting.snapTolerance = Math.max(6, Math.min(30, drafting.snapTolerance));
      if(!/^#[\da-f]{6}$/i.test(drafting.backgroundColor))drafting.backgroundColor='#111820';
      editor.scene.background=new THREE.Color(drafting.backgroundColor);
      if(patch.backgroundColor)try {localStorage.setItem('cad-native-view.backgroundColor',drafting.backgroundColor);} catch { /* Keep the current session setting. */ }
      editor.requestDrawingRender?.();
      drafting.crosshair = Math.max(10, Math.min(100, drafting.crosshair));
      drafting.eraserSize = Math.max(4, Math.min(200, drafting.eraserSize));
      editor.orthoMode = drafting.ortho;
      editor.polarMode = drafting.polar;
      editor.polarAngle = drafting.polarAngle;
      editor.objectSnapMode = drafting.snap;
      editor.objectSnapModes = { ...drafting.snapModes };
      editor.objectSnapTolerance = drafting.snapTolerance;
      editor.objectSnapTrackingEnabled = drafting.tracking;
      editor.lengthInputEnabled = drafting.lengthInput;
      editor.eraserSize = drafting.eraserSize;
      editor.setDynamicInputEnabled(drafting.dynamicInput);
      editor.setCameraNavigationMode?.(drafting.navigation);
      editor.signals.showGridChanged.dispatch(drafting.grid);
      editor.signals.crosshairLengthChanged.dispatch(drafting.crosshair);
      if (patch.arcMethod) editor.signals.drawingArcMethodChanged.dispatch(drafting.arcMethod);
      scheduleSnapshot();
    },
    oneShotSnap(mode) {
      editor.setOneShotSnap?.(mode);
    },
    setNavigation(mode) {
      handle.setSettings({ navigation: mode });
    },
    setStyle(style) {
      if (largeDisplay && selectedObjects().length && !isPersistentTextSelection(selectedObjects()[0])) largeEdits.prepare(selectedObjects());
      const normalized = {
        ...style,
        color: style.color ?? style.lineColor ?? style.textColor,
        opacity:
          style.opacity ??
          (style.textOpacity === undefined ? undefined : Number(style.textOpacity) / 100),
      };
      if (textInputActive) {
        const apply = (
          editor as LegacyEditor & {
            applyActiveTextStyle?: (style: Record<string, unknown>) => void;
          }
        ).applyActiveTextStyle;
        apply?.(normalized);
      } else if (editor.drawingEditMode && selectedObjects().length) {
        for (const object of selectedObjects())
          editor.signals.drawingAppearanceChanged.dispatch(object, normalized);
      }
      if (normalized.color) {
        paint.setColor(
          String(normalized.color) +
            (normalized.opacity !== undefined
              ? Math.round(Math.max(0, Math.min(1, Number(normalized.opacity))) * 255)
                  .toString(16)
                  .padStart(2, '0')
              : ''),
        );
        if (
          mode !== 'paint' &&
          !textInputActive &&
          !editor.drawingEditMode &&
          selectedObjects().length
        )
          editor.execute(
            new commands.SetOdaObjectColorCommand(
              editor,
              selectedObjects(),
              String(normalized.color) +
                (normalized.opacity !== undefined
                  ? Math.round(Math.max(0, Math.min(1, Number(normalized.opacity))) * 255)
                      .toString(16)
                      .padStart(2, '0')
                  : ''),
            ),
          );
      }
      editor.setDrawingStyle(style);
      scheduleSnapshot();
    },
    setTextBoundsEditMode(enabled) {
      if (largeDisplay && enabled && !textCapability()?.canResize) return;
      if (enabled && !textCapability()?.canResize)
        throw new Error(i18n.t('message.resizeOneText'));
      editor.setTextBoundsEditMode?.(enabled);
      scheduleSnapshot();
    },
    selectObject(id) {
      const object = editor.scene.getObjectByProperty('uuid', id);
      if (object) editor.selectObjects([object]);
    },
    async setSelectionProperty(key, value) {
      let targets = selectedObjects();
      if (!targets.length) throw new Error(i18n.t('message.selectObject'));
      const persistentText = largeDisplay && targets.length === 1 && isPersistentTextSelection(targets[0]);
      if (largeDisplay && !persistentText) targets=largeEdits.prepare(targets);
      for (const object of targets)
        for (let node: Three.Object3D | null = object; node; node = node.parent)
          if (
            node.userData.layerLocked ||
            (!persistentText && node.userData.locked) ||
            (persistentText && node === object && node.userData.locked && !node.userData.cadSelectionOnly)
          )
            throw new Error(i18n.t('message.locked'));
      if (targets.length === 1 && isTextObject(targets[0])) {
        const object = targets[0];
        const authored = isAuthoredTextObject(object);
        const imported = importedTextData(object);
        const authoredKeys = new Set([
          'contents',
          'styleName',
          'attachment',
          'textHeight',
          'lineSpacingFactor',
          'lineSpacingDistance',
          'width',
          'fontWeight',
          'fontStyle',
          'fontUnderline',
        ]);
        const importedKeys = new Set([
          'contents',
          'styleName',
          'attachment',
          'textHeight',
          'lineSpacingFactor',
          'lineSpacingDistance',
          'width',
        ]);
        if (authored && authoredKeys.has(key)) {
          if (key === 'textHeight' && !(Number(value) > 0))
            throw new RangeError('Text height must be greater than zero.');
          const apply = editor.applyAuthoredTextProperty;
          if (!apply) throw new Error(i18n.t('message.authoredTextUnavailable'));
          const applied = await apply.call(editor, object, key, value);
          if (!applied) throw new Error(i18n.t('message.textChanged'));
          preparedTextProperties.delete(object);
          scheduleSnapshot();
          return;
        }
        if (!authored && importedKeys.has(key)) {
          if (key === 'textHeight' && !(Number(value) > 0))
            throw new RangeError('Text height must be greater than zero.');
          if (key !== 'contents' && imported.type !== 'MTEXT')
            throw new Error(i18n.t('message.singleLineLayout'));
          if (key === 'contents') {
            if (!editor.applyImportedTextContents)
              throw new Error(i18n.t('message.nativeTextUnavailable'));
            const applied = await editor.applyImportedTextContents(object, String(value));
            if (!applied) throw new Error(i18n.t('message.textChanged'));
          } else {
            if (!editor.applyImportedTextProperty)
              throw new Error(i18n.t('message.nativeTextUnavailable'));
            const applied = await editor.applyImportedTextProperty(object, key, value);
            if (!applied) throw new Error(i18n.t('message.textChanged'));
          }
          preparedTextProperties.delete(object);
          scheduleSnapshot();
          return;
        }
      }
      const changes: unknown[] = [];
      if (key === 'name' && targets.length !== 1)
        throw new Error(i18n.t('message.renameOne'));
      for (const object of targets) {
        if (key === 'name') {
          const name = String(value).trim();
          if (!name) throw new RangeError('Object name cannot be empty.');
          changes.push(new commands.SetValueCommand(editor, object, 'name', name));
        } else if (key === 'color')
          changes.push(new commands.SetOdaObjectColorCommand(editor, object, String(value)));
        else if (['positionX', 'positionY', 'elevation'].includes(key)) {
          const position = object.getWorldPosition(new THREE.Vector3());
          const native = propertyPosition(object);
          const desired = native.clone();
          if (!Number.isFinite(Number(value))) throw new RangeError('Enter a finite coordinate.');
          if (key === 'positionX') desired.x = Number(value);
          if (key === 'positionY') desired.y = Number(value);
          if (key === 'elevation') desired.z = Number(value);
          position.add(desired.applyMatrix4(cadToEditor).sub(native.applyMatrix4(cadToEditor)));
          if (object.parent) object.parent.worldToLocal(position);
          changes.push(new commands.SetOdaObjectPositionCommand(editor, object, position));
        } else if (key === 'rotation') {
          if (!Number.isFinite(Number(value))) throw new RangeError('Enter a finite rotation.');
          changes.push(
            new commands.SetOdaObjectRotationCommand(
              editor,
              object,
              (Number(value) * Math.PI) / 180,
            ),
          );
        } else if (key === 'layer') {
          const id =
            layerDefinitions.find((l) => l.name === String(value) || l.id === String(value))?.id ||
            String(value);
          if (!layerDefinitions.some((layer) => layer.id === id)) {
            layerDefinitions.push({ id, name: id, visible: true });
            layerVisibility.set(id, true);
          }
          changes.push(
            new commands.SetValueCommand(editor, object, 'userData', {
              ...object.userData,
              cadLayerId: id,
              layer: layerDefinitions.find((layer) => layer.id === id)?.name || id,
            }),
          );
        } else if (key === 'opacity') {
          if (!Number.isFinite(Number(value))) throw new RangeError('Enter a finite opacity.');
          const opacity = Math.max(0, Math.min(100, Number(value))) / 100;
          changes.push(
            new commands.SetValueCommand(editor, object, 'userData', {
              ...object.userData,
              opacity,
              textOpacity: opacity * 100,
            }),
          );
          object.traverse((child: DrawingObject) => {
            for (const material of Array.isArray(child.material)
              ? child.material
              : [child.material])
              if (material) {
                changes.push(
                  new commands.SetMaterialValueCommand(editor, child, 'opacity', opacity),
                );
                changes.push(
                  new commands.SetMaterialValueCommand(editor, child, 'transparent', opacity < 1),
                );
              }
          });
        } else if (
          [
            'text',
            'textSize',
            'fontFamily',
            'textAlign',
            'fontWeight',
            'fontStyle',
            'fontUnderline',
          ].includes(key)
        ) {
          if (key === 'textSize' && !(Number(value) > 0))
            throw new RangeError('Text height must be greater than zero.');
          changes.push(
            new commands.SetValueCommand(editor, object, 'userData', {
              ...object.userData,
              [key]: value,
            }),
          );
          editor.signals.drawingAppearanceChanged.dispatch(object, {
            ...object.userData,
            [key]: value,
            color: object.userData.textColor || '#ffffff',
            forceTextLayout: true,
          });
        } else throw new RangeError(`The property ${key} cannot be edited.`);
      }
      if (changes.length) editor.execute(new MultiCmdsCommand(editor, changes));
      scheduleSnapshot();
    },
    setSelectionVisible(visible) {
      const targets = selectedObjects();
      if (!targets.length) return;
      recordVisibility(visible ? 'Show selected objects' : 'Hide selected objects', () => {
        const descendants = drawingObjects().filter((object) =>
          targets.some((target) => {
            for (let node: Three.Object3D | null = object; node; node = node.parent) {
              if (node === target) return true;
            }
            return false;
          }),
        );
        for (const object of descendants) show(object, visible);
      });
      scheduleSnapshot();
    },
    zoomSelection() {
      const target = selectedObjects()[0];
      if (target) editor.focus(target);
    },
    applyNativeGeometry(change, preview = false) {
      if (preview) editor.previewNativeGeometryChange?.(change);
      else editor.applyNativeGeometryChange?.(change);
      scheduleSnapshot();
    },
    cancelNativeGeometry() {
      editor.cancelNativeGeometryEdit?.();
      scheduleSnapshot();
    },
    selectLayer(id) {
      editor.selectObjects(
        drawingObjects().filter((object) => layerId(object) === id && isVisible(object)),
      );
    },
    zoomLayer(id) {
      if (largeDisplay) {
        const bounds = new THREE.Box3();
        const objectBounds = new THREE.Box3();
        editor.scene.updateMatrixWorld(true);
        editor.scene.traverseVisible((object: DrawingObject) => {
          if (String(object.userData.cadLayerId) !== id || !object.geometry) return;
          if ((object as Three.InstancedMesh).isInstancedMesh) {
            const instanced = object as Three.InstancedMesh;
            if (instanced.boundingBox === null) instanced.computeBoundingBox();
            if (instanced.boundingBox) bounds.union(objectBounds.copy(instanced.boundingBox).applyMatrix4(object.matrixWorld));
            return;
          }
          if (object.geometry.boundingBox === null) object.geometry.computeBoundingBox();
          if (object.geometry.boundingBox) bounds.union(objectBounds.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld));
        });
        if (!bounds.isEmpty()) {
          focusLargeDisplayBounds(bounds);
        }
        return;
      }
      const objects = drawingObjects().filter(
        (object) => layerId(object) === id && isVisible(object),
      );
      const group = new THREE.Group();
      // Focus only needs aggregate world bounds; clones share immutable geometry.
      for (const object of objects) {
        const clone = object.clone(false);
        object.updateWorldMatrix(true, false);
        object.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
        group.add(clone);
      }
      editor.focusTop(group);
    },
    getCommandGuide() {
      // English source entries; components localize them with localizeCommandGuide.
      return registry.DRAWING_COMMAND_GUIDE.map((item) => ({ ...item }));
    },
    dispose() {
      paint.dispose();
      i18n.off('languageChanged', refreshTextLanguage);
      tileController.abort();
      if (tileTimer) clearTimeout(tileTimer);
      loadedTiles.clear();
      tileBytes.clear();
      for (const face of packetFontFaces) globalThis.document.fonts.delete(face);
      packetFontFaces.clear();
      if (disposed) return;
      disposed = true;
      resize.disconnect();
      if (scheduledFrame !== null) cancelAnimationFrame(scheduledFrame);
      editor.disposeViewportInteractions?.();
      subscriptions.forEach((unsubscribe) => unsubscribe());
      cleanup();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer.forceContextLoss();
      disposeObjects(editor.scene);
      disposeObjects(editor.sceneHelpers);
      Object.values(editor.signals).forEach((signal) => signal.removeAll());
      viewport.dom.remove();
      viewport.dom.removeEventListener('contextmenu', contextMenu);
      importedRoot = null;
    },
  };
  emitSnapshot();
  return handle;
}
