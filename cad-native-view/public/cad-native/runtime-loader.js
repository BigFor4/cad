// Loaded as a native module from index.html. Keeping these imports outside the
// Vite source pipeline preserves the copied public Three runtime in dev/build.
window.__cadNativeRuntime = Promise.all([
  import('../Three/build/three.module.js'),
  import('../Three/js/Editor.js'),
  import('../Three/js/Viewport.js'),
  import('./threejsview.mjs'),
  import('../Three/js/DrawingCommandRegistry.mjs'),
  import('../Three/js/commands/RemoveObjectCommand.js'),
  import('../Three/js/commands/MultiCmdsCommand.js'),
  import('../Three/js/commands/Commands.js'),
  import('../Three/js/DrawingGeometryVisual.mjs'),
  import('../Three/js/TextFontFamilies.mjs'),
  import('./drawing-structure.mjs'),
  import('./workspace-state.mjs'),
  import('./paint-tool.mjs'),
  import('./large-edit-overlay.mjs'),
  import('../Three/js/DrawingRenderBatches.mjs'),
]);
// React reports the original rejection through its editor loading state.
window.__cadNativeRuntime.catch(() => {});
window.dispatchEvent(new Event('cad-native-runtime-ready'));
