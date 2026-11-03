import { Command } from '../Command.js';

class SetDrawingVisibilityCommand extends Command {
  constructor(editor, entries = [], beforeContext = null, afterContext = null, name = 'Change drawing visibility') {
    super(editor);
    this.type = 'SetDrawingVisibilityCommand';
    this.name = name;
    this.entries = entries;
    this.beforeContext = beforeContext;
    this.afterContext = afterContext;
    // Visibility never changes source geometry; snap rebuilds keep prepared data.
    this.preservePreparedSnaps = true;
  }
  apply(forward) {
    const attributes = new Set();
    for (const entry of this.entries) {
      const object = entry.object, visible = forward ? entry.after : entry.before;
      if (!object) continue;
      const record = object.odaMergedRecord;
      if (record) {
        record.visible = visible;
        const attribute = record.renderObject?.geometry?.getAttribute('odaVisibility');
        if (attribute) {
          attribute.array.fill(visible ? 1 : 0, record.vertexOffset, record.vertexOffset + record.vertexCount);
          attributes.add(attribute);
        } else record.setVisible(visible);
      } else object.visible = visible;
    }
    for (const attribute of attributes) {
      attribute.clearUpdateRanges(); attribute.addUpdateRange(0, attribute.count); attribute.needsUpdate = true;
    }
    this.editor.restoreDrawingVisibilityContext?.(forward ? this.afterContext : this.beforeContext);
    this.editor.signals.sceneGraphChanged.dispatch(this);
  }
  execute() { this.apply(true); }
  undo() { this.apply(false); }
  toJSON() {
    const encodeState = state => state.map(([object, visible]) => [object.uuid, visible]);
    const encodeContext = context => context && ({ isolation: context.isolation.map(encodeState), hidden: encodeState(context.hidden) });
    return { ...super.toJSON(), entries: this.entries.map(e => ({ uuid: e.object.uuid, before: e.before, after: e.after })), beforeContext: encodeContext(this.beforeContext), afterContext: encodeContext(this.afterContext) };
  }
  fromJSON(json) {
    super.fromJSON(json);
    const decodeState = state => Object.freeze(state.map(([uuid, visible]) => Object.freeze([this.editor.objectByUuid(uuid), visible])).filter(([object]) => object));
    const decodeContext = context => context && ({ isolation: context.isolation.map(decodeState), hidden: decodeState(context.hidden) });
    this.entries = json.entries.map(e => ({ object: this.editor.objectByUuid(e.uuid), before: e.before, after: e.after })).filter(e => e.object);
    this.beforeContext = decodeContext(json.beforeContext); this.afterContext = decodeContext(json.afterContext);
  }
}
export { SetDrawingVisibilityCommand };
