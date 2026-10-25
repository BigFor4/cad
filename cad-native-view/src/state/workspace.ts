import { atom } from 'jotai';
import type { NativeDrawingResult, NativeProgress } from '../types/converter';
import { createEmptyEditorSnapshot } from '../types/editor';

export type DrawingDocument = Omit<NativeDrawingResult, 'buffer'>;

export const documentAtom = atom<DrawingDocument | null>(null);
export const editorSnapshotAtom = atom(createEmptyEditorSnapshot());
export const progressAtom = atom<NativeProgress | null>(null);
export const errorAtom = atom<string | null>(null);
export const dirtyAtom = atom(false);
export const recentFilesAtom = atom<File[]>([]);
export const panelAtom = atom({
  layers: false,
  properties: false,
});
export const commandHistoryAtom = atom<string[]>([]);
