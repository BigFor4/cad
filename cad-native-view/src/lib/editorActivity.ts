import type {EditorSnapshot} from '../types/editor';

export function activeEditorCommand(snapshot: Pick<EditorSnapshot,'activeCommand'|'pendingCommand'|'mode'>) {
  const value=String(snapshot.activeCommand || snapshot.pendingCommand || snapshot.mode).toUpperCase();
  const aliases:Record<string,string>={ESC:'SELECT',POLYLINE:'PLINE',BOX:'RECTANGLE',DISTANCE:'DIST',DIMENSION:'DIM',TEXTBOX:'TEXT'};
  return aliases[value] || value;
}
