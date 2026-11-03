import { ColorPicker } from './components/ColorPicker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { Icon } from './components/Icon';
import { LayersPanel } from './components/LayersPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { CommandBar } from './components/CommandBar';
import { Modal } from './components/Modal';
import { ContextMenu, SnapContextMenu } from './components/ContextMenu';
import { EditorSettings } from './components/EditorSettings';
import { CommandPalette } from './components/CommandPalette';
import { RibbonTools, type RibbonTab } from './components/RibbonTools';
import { BlockTextPicker } from './components/BlockTextPicker';
import { DrawingToolsMenu } from './components/DrawingToolsMenu';
import { activeEditorCommand } from './lib/editorActivity';
import { DraftingStatusControls } from './components/DraftingStatusControls';
import { FileLibrary } from './components/FileLibrary';
import { localizedError, navigate, postAccount, accountRequest } from './lib/accountClient';
import { jobEvents } from './lib/jobEvents';
import { CadNativeError, cadNativeClient } from './lib/cadNativeClient';
import { createThreeEditor } from './lib/threeEditor';
import { i18n, locales, useTranslation } from './i18n';
import {
  commandHistoryAtom,
  dirtyAtom,
  documentAtom,
  editorSnapshotAtom,
  errorAtom,
  panelAtom,
  progressAtom,
} from './state/workspace';
import type { EditorPoint, EditorSnapshot, ThreeEditorHandle } from './types/editor';
import type { NativeFidelityReport, NativeTargetFormat, NativeJob } from './types/converter';

const LAYERS_WIDTH_KEY = 'cad-native-view.layersWidth';
const PROPERTIES_WIDTH_KEY = 'cad-native-view.propertiesWidth';

function panelLimits() {
  if (typeof window === 'undefined') return { min: 200, max: 640 };
  const compact = window.innerWidth <= 760;
  const min = compact ? 160 : 200;
  const max = Math.min(640, Math.max(min, Math.round(window.innerWidth * (compact ? 0.7 : 0.45))));
  return { min, max };
}
function defaultPanelWidth(kind: 'layers' | 'properties') {
  const { min, max } = panelLimits();
  const preferred =
    typeof window !== 'undefined' && window.innerWidth <= 760 ? 204 : kind === 'layers' ? 236 : 244;
  return Math.max(min, Math.min(max, preferred));
}
function storedPanelWidth(key: string, kind: 'layers' | 'properties') {
  try {
    const value = Number(window.localStorage.getItem(key));
    if (Number.isFinite(value) && value > 0) {
      const { min, max } = panelLimits();
      return Math.max(min, Math.min(max, Math.round(value)));
    }
  } catch {
    // Local storage can be unavailable in private browsing; keep the default.
  }
  return defaultPanelWidth(kind);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadReport(report: NativeFidelityReport, filename: string) {
  download(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    `${filename}.report.json`,
  );
}

function errorMessage(error: unknown) {
  if (error instanceof CadNativeError) return localizedError(error.code);
  return error instanceof Error ? error.message : i18n.t('message.genericError');
}

function issueMessage(issue: unknown): string {
  if (typeof issue === 'string') return issue;
  if (issue && typeof issue === 'object') {
    const detail = issue as Record<string, unknown>;
    return (
      [detail.code, detail.message || detail.reason || detail.type].filter(Boolean).join(' · ') ||
      JSON.stringify(issue)
    );
  }
  return String(issue);
}

export default function App() {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const operationRef = useRef<AbortController | null>(null);
  const openedRoute = useRef<{ id: string; editor: ThreeEditorHandle } | null>(null);
  const [editor, setEditor] = useState<ThreeEditorHandle | null>(null);
  const [document, setDocument] = useAtom(documentAtom);
  const [snapshot, setSnapshot] = useAtom(editorSnapshotAtom);
  const [progress, setProgress] = useAtom(progressAtom);
  const [error, setError] = useAtom(errorAtom);
  const [dirty, setDirty] = useAtom(dirtyAtom);
  const [panels, setPanels] = useAtom(panelAtom);
  const setHistory = useSetAtom(commandHistoryAtom);
  const [layersWidth, setLayersWidth] = useState(() =>
    storedPanelWidth(LAYERS_WIDTH_KEY, 'layers'),
  );
  const [propertiesWidth, setPropertiesWidth] = useState(() =>
    storedPanelWidth(PROPERTIES_WIDTH_KEY, 'properties'),
  );
  const [saving, setSaving] = useState(false);
  const savedRevision = useRef(0);
  const editRevision = useRef(0);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const [message, setMessage] = useState('');
  const [service, setService] = useState<'checking' | 'online' | 'offline'>('checking');
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('home');
  const [drawingColor, setDrawingColor] = useState('#ffffff');
  const [drawingAlpha, setDrawingAlpha] = useState(1);
  const [modal, setModal] = useState<
    'export' | 'report' | 'palette' | 'help' | 'files' | 'block-text' | null
  >(null);
  const [context, setContext] = useState<EditorPoint | null>(null);
  const [snapContext, setSnapContext] = useState<EditorPoint | null>(null);
  const [target, setTarget] = useState<NativeTargetFormat>('DXF');
  const [exportReport, setExportReport] = useState<NativeFidelityReport | null>(null);
  const [dragging, setDragging] = useState(false);
  const busy = progress !== null;
  const closeContext = useCallback(() => {
    setContext(null);
    setSnapContext(null);
  }, []);
  const limits = panelLimits();
  // Remount the inspector when the selection changes. Build the (possibly very
  // long) id key once per snapshot rather than on every App render.
  const inspectorKey = useMemo(
    () =>
      `${snapshot.selection.map((object) => object.id).join(',')}:${JSON.stringify(snapshot.nativeGeometry.geometry)}`,
    [snapshot.selection, snapshot.nativeGeometry.geometry],
  );
  const changePanelWidth = (key: string, setter: (width: number) => void, value: number) => {
    const next = Math.max(limits.min, Math.min(limits.max, Math.round(value)));
    setter(next);
    try {
      window.localStorage.setItem(key, String(next));
    } catch {
      // Width persistence is optional.
    }
  };

  useEffect(() => {
    const clamp = () => {
      const next = panelLimits();
      setLayersWidth((value) => Math.max(next.min, Math.min(next.max, value)));
      setPropertiesWidth((value) => Math.max(next.min, Math.min(next.max, value)));
    };
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, []);

  useEffect(() => {
    if (!document) setPanels({ layers: false, properties: false });
  }, [document, setPanels]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let mounted: ThreeEditorHandle | undefined;
    void createThreeEditor(host, {
      onSnapshot: setSnapshot,
      onMessage: setMessage,
      onDirty: () => {
        editRevision.current++;
        setDirty(true);
      },
      onContextMenu: (point) => {
        setSnapContext(null);
        setContext(point);
      },
      onSnapMenu: (point) => {
        setContext(null);
        setSnapContext(point);
      },
      onAction: (action) => {
        if (action === 'properties' || action === 'layers')
          setPanels((value) => ({ ...value, [action]: true }));
        else setModal(action);
      },
    })
      .then((created) => {
        mounted = created;
        if (cancelled) created.dispose();
        else setEditor(created);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errorMessage(cause));
      });
    return () => {
      cancelled = true;
      mounted?.dispose();
    };
  }, [setSnapshot, setDirty, setError, setPanels]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const collapse = () => {
      if (media.matches) setPanels({ layers: false, properties: false });
    };
    media.addEventListener('change', collapse);
    return () => media.removeEventListener('change', collapse);
  }, [setPanels]);

  useEffect(() => {
    const clearMessage = () => setMessage('');
    i18n.on('languageChanged', clearMessage);
    return () => {
      i18n.off('languageChanged', clearMessage);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void cadNativeClient
      .health(controller.signal)
      .then(() => setService('online'))
      .catch(() => {
        if (!controller.signal.aborted) setService('offline');
      });
    return () => controller.abort();
  }, []);

  useEffect(
    () => () => {
      operationRef.current?.abort();
      setDocument(null);
      setDirty(false);
      setProgress(null);
      setError(null);
      setHistory([]);
    },
    [setDocument, setDirty, setProgress, setError, setHistory],
  );

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const runCommand = useCallback(
    (input: string) => {
      if (!editor || busy) return;
      setHistory((history) => [input, ...history.filter((item) => item !== input)].slice(0, 40));
      try {
        const accepted = editor.command(input);
        if (!accepted) setMessage(t('message.unknownCommand', { command: input }));
      } catch (cause) {
        setError(errorMessage(cause));
      }
    },
    [editor, busy, setHistory, setError, t],
  );
  const toggleModifyCommand = (command: 'TRIM' | 'OFFSET' | 'ERASER') => {
    const isActive =
      snapshot.mode.toUpperCase() === command ||
      (command === 'OFFSET' && snapshot.pendingCommand === 'OFFSET');
    runCommand(isActive ? 'ESC' : command);
  };
  const offsetActive = snapshot.mode === 'offset' || snapshot.pendingCommand === 'OFFSET';

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      const textField = element?.closest('input, textarea, select, [contenteditable="true"]');
      if (
        !modal &&
        editor &&
        !busy &&
        (event.ctrlKey || event.metaKey) &&
        (!textField || element?.id === 'cad-command') &&
        ['z', 'y', 's'].includes(event.key.toLowerCase())
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key.toLowerCase() === 's') void saveRef.current();
        else if (event.key.toLowerCase() === 'y' || event.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (modal || textField) return;
      if (editor && !busy) {
        const settingShortcuts: Record<string, keyof EditorSnapshot['drafting']> = {
          F3: 'snap',
          F8: 'ortho',
          F10: 'polar',
          F11: 'tracking',
          F12: 'dynamicInput',
        };
        const setting = settingShortcuts[event.key];
        if (setting) {
          event.preventDefault();
          editor.setSettings({ [setting]: !snapshot.drafting[setting] });
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        if (!busy && editor) setModal('files');
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setModal('palette');
      }
      if (event.key === 'Escape') runCommand('ESC');
    };
    window.addEventListener('keydown', shortcuts, true);
    return () => window.removeEventListener('keydown', shortcuts, true);
  }, [busy, editor, modal, runCommand, snapshot.drafting]);

  async function openFile(file: File | string, version?: string) {
    if (!editor || busy) return;
    if (dirty && !window.confirm(t('message.unsavedConfirm'))) return;
    operationRef.current?.abort();
    const controller = new AbortController();
    operationRef.current = controller;
    setError(null);
    setProgress({
      stage: 'uploading',
      message: typeof file === 'string' ? t('account.opening') : file.name,
    });
    try {
      const options = {
        signal: controller.signal,
        onProgress: setProgress,
      };
      const result =
        typeof file === 'string'
          ? await cadNativeClient.openStoredDrawing(file, options, version)
          : await cadNativeClient.openDrawing(file, options);
      if (controller.signal.aborted) return;
      await editor.loadDrawing(result.buffer, result.filename, async (name, signal) =>
        (
          await cadNativeClient.downloadArtifact(
            result.job,
            name as import('./types/converter').NativeArtifactName,
            signal,
          )
        ).arrayBuffer(),
      );
      if (controller.signal.aborted) return;
      const workspaceId = typeof file === 'string' ? file : result.source.sourceVersionId;
      const saved = await accountRequest<{
        revision?: number;
        baseRevision?: string;
        url?: string;
      }>(`/v1/drawings/${workspaceId}/workspace?version=${result.source.sourceVersionId}`);
      savedRevision.current = saved.revision || 0;
      if (saved.url && saved.baseRevision !== `${result.job.id}:${result.job.generation || 0}`)
        setError(
          t('workspace.olderSave', {
            defaultValue:
              'Saved edits belong to an older rebuild. They are retained in cloud storage.',
          }),
        );
      if (saved.url && saved.baseRevision === `${result.job.id}:${result.job.generation || 0}`) {
        const response = await fetch(saved.url, { signal: controller.signal });
        if (!response.ok) throw new Error('Cannot load saved drawing.');
        await editor.restoreWorkspace(await response.json());
      }
      // Keep scene buffers in Three.js, outside React/Jotai's document state.
      setDocument({
        filename: result.filename,
        source: result.source,
        job: result.job,
        report: result.report,
        metrics: result.metrics,
      });
      setDirty(false);
      setExportReport(null);
      setHistory([]);
      const fileId = typeof file === 'string' ? file : result.source.sourceVersionId;
      openedRoute.current = { id: fileId, editor };
      window.history.replaceState(
        null,
        '',
        `/viewer/${fileId}${version ? `?version=${encodeURIComponent(version)}` : ''}`,
      );
      setMessage(t('message.opened', { name: result.filename }));
      setService('online');
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (operationRef.current === controller) {
        setProgress(null);
        operationRef.current = null;
      }
    }
  }

  useEffect(() => {
    const identifier = window.location.pathname.match(/^\/viewer\/([a-f0-9]{32})$/)?.[1];
    if (
      editor &&
      identifier &&
      (openedRoute.current?.id !== identifier || openedRoute.current?.editor !== editor)
    ) {
      openedRoute.current = { id: identifier, editor };
      void openFile(
        identifier,
        new URLSearchParams(window.location.search).get('version') || undefined,
      );
    }
    // A route opens once when the editor becomes available; modal selections call openFile directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const reloadFromEvent = useRef<(jobId: string, revision: number) => void>(() => {});
  useEffect(() => {
    reloadFromEvent.current = (id, revision) => {
      if (!document || document.job.id !== id || revision <= (document.job.revision ?? 0) || busy)
        return;
      if (dirty) {
        setMessage(t('account.rebuildReady'));
        return;
      }
      const identifier = window.location.pathname.match(/^\/viewer\/([a-f0-9]{32})$/)?.[1];
      if (identifier)
        void openFile(
          identifier,
          new URLSearchParams(window.location.search).get('version') || undefined,
        );
    };
  });
  useEffect(() => {
    if (!document?.job.id) return;
    const id = document.job.id;
    let cancelled = false;
    const stop = jobEvents().subscribe((event) => {
      if (event.type === 'job.updated' && event.jobId === id && event.status === 'succeeded')
        reloadFromEvent.current(id, event.revision ?? 0);
      if (event.type === 'ready')
        void accountRequest<NativeJob>('/v1/jobs/' + id)
          .then((job) => {
            if (!cancelled && job.status === 'succeeded')
              reloadFromEvent.current(id, job.revision ?? 0);
          })
          .catch(() => {});
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [document?.job.id]);

  function cancelOperation() {
    operationRef.current?.abort();
    setMessage(t('message.cancelled'));
  }

  async function saveDrawing() {
    if (!editor || !document || busy || saving) return;
    const id = window.location.pathname.match(/^\/viewer\/([a-f0-9]{32})$/)?.[1];
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      if (!(await editor.commitTextEdit()))
        throw new Error('Finish editing the text before saving.');
      const revision = editRevision.current;
      const result = await postAccount<{ revision: number }>(
        `/v1/drawings/${id}/workspace?version=${document.source.sourceVersionId}`,
        {
          revision: savedRevision.current,
          baseRevision: `${document.job.id}:${document.job.generation || 0}`,
          state: editor.captureWorkspace(),
        },
      );
      savedRevision.current = result.revision;
      if (revision === editRevision.current) setDirty(false);
      setMessage(t('workspace.saved', { defaultValue: 'Saved to cloud' }));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    saveRef.current = saveDrawing;
  });

  async function exportDrawing() {
    if (!editor || !document || busy) return;
    const controller = new AbortController();
    operationRef.current = controller;
    setError(null);
    setExportReport(null);
    setProgress({ stage: 'uploading', message: 'Snapshot' });
    try {
      if (!(await editor.commitTextEdit()))
        throw new Error('Finish editing the text before exporting.');
      const snapshot=editor.snapshot();
      if(snapshot.schemaVersion==='cad-large-edit-snapshot-v1')Object.assign(snapshot,{baseVersionId:document.source.sourceVersionId,baseJobId:document.job.id,baseGeneration:document.job.generation||0});
      const content = new Blob([JSON.stringify(snapshot)], { type: 'application/json' });
      const source = await cadNativeClient.uploadDocument(
        content,
        'THREEJSVIEW',
        controller.signal,
      );
      const result = await cadNativeClient.convertSource(source, target, {
        signal: controller.signal,
        onProgress: setProgress,
      });
      const artifact =
        target === 'DWG'
          ? 'output.dwg'
          : target === 'SVG'
            ? 'output.svg'
            : target === 'DXF'
              ? 'output.dxf'
              : target === 'PDF'
                ? 'output.pdf'
                : 'view.cadview';
      const blob = await cadNativeClient.downloadArtifact(result.job, artifact, controller.signal);
      if (controller.signal.aborted) return;
      const stem = document.filename.replace(/\.[^.]+$/, '');
      download(
        blob,
        `${stem}.edited.${target === 'THREEJSVIEW' ? 'cadview' : target.toLowerCase()}`,
      );
      setExportReport(result.report);
      setMessage(t('message.exported', { format: target }));
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (operationRef.current === controller) {
        setProgress(null);
        operationRef.current = null;
      }
    }
  }

  const currentReport =
    modal === 'export' ? exportReport : modal === 'report' ? document?.report : null;

  return (
    <div
      className={`cad-workspace ${panels.layers ? 'has-layers' : ''} ${panels.properties ? 'has-properties' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (event.dataTransfer.types.includes('Files')) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) void openFile(file);
      }}
    >
      <input
        ref={fileRef}
        className="visually-hidden"
        type="file"
        accept=".dwg,.dxf,.cadview,.json,.svg,.pdf,.dwf,.dwfx"
        aria-label={t('workspace.openLabel')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void openFile(file);
        }}
      />
      <header className="app-header">
        <a className="brand" href="/files" aria-label="CAD Native">
          <span className="brand-mark">
            <Icon name="logo" size={26} />
          </span>
          <span>
            CAD<span className="brand-native">NATIVE</span>
          </span>
          <span className="version-tag">CLOUD</span>
        </a>
        <div className="header-divider" />
        <div className="header-document">
          <div className="document-bar">
            <div className="document-tab">
              <Icon name="file" size={16} />
              <span>{document?.filename || t('workspace.noDrawing')}</span>
              {dirty && <span className="unsaved-dot" title={t('workspace.edited')} />}
              <span className="document-type">{document?.source.formatForm || 'CAD'}</span>
            </div>
            <span className="document-hint">
              {snapshot.readOnlyDisplay
                ? t('account.largeDisplay')
                : document
                  ? t('workspace.originalPreserved')
                  : 'DWG / DXF / DWF / SVG / PDF / CADVIEW'}
            </span>
            {document && (
              <button className="report-shortcut" onClick={() => setModal('report')}>
                <Icon name="info" size={14} /> {t('workspace.report')}
              </button>
            )}
          </div>
          <div className="editor-options">
            <EditorSettings snapshot={snapshot} editor={editor} disabled={!document || busy} />
            <button className="text-link" onClick={() => setModal('palette')}>
              <Icon name="search" size={14} />
              {t('menu.commandPalette')}
              <kbd>Ctrl K</kbd>
            </button>
            <button className="text-link" onClick={() => setModal('help')}>
              <Icon name="info" size={14} />
              {t('workspace.tools')}
            </button>
          </div>
        </div>
        <div className="header-actions">
          <details className="workspace-account-menu">
            <summary aria-label={t('account.account')}>
              <Icon name="properties" size={16} />
              <span>{t('account.account')}</span>
            </summary>
            <div className="workspace-account-dropdown">
              <button
                className="text-link"
                onClick={() => {
                  if (!dirty || window.confirm(t('message.unsavedConfirm'))) navigate('/files');
                }}
              >
                {t('account.library')}
              </button>
              <button
                className="text-link"
                onClick={() => {
                  if (!dirty || window.confirm(t('message.unsavedConfirm'))) navigate('/account');
                }}
              >
                {t('account.account')}
              </button>
              <button
                className="text-link"
                onClick={() => {
                  if (dirty && !window.confirm(t('message.unsavedConfirm'))) return;
                  void postAccount('/auth/logout')
                    .then(() => window.dispatchEvent(new Event('cad-session-expired')))
                    .catch((cause: unknown) => setError(errorMessage(cause)));
                }}
              >
                {t('account.logout')}
              </button>
            </div>
          </details>
          <select
            className="locale-selector"
            aria-label={t('common.language')}
            value={i18n.resolvedLanguage || i18n.language}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
          >
            {locales.map((locale) => (
              <option key={locale.code} value={locale.code}>
                {locale.nativeLabel}
              </option>
            ))}
          </select>
          <button
            className={`service-status ${service}`}
            title={t('service.check')}
            onClick={() => {
              setService('checking');
              void cadNativeClient
                .health()
                .then(() => setService('online'))
                .catch(() => setService('offline'));
            }}
          >
            <span className="status-dot" />
            <span>
              {service === 'online'
                ? t('service.online')
                : service === 'checking'
                  ? t('service.checking')
                  : t('service.offline')}
            </span>
          </button>
          <button
            className="button secondary open-button"
            disabled={!editor || busy}
            onClick={() => setModal('files')}
          >
            <Icon name="open" /> {t('workspace.open')} <kbd>Ctrl O</kbd>
          </button>
          <button
            className="button secondary save-button"
            disabled={!document || busy || saving || !snapshot.canSaveWorkspace}
            onClick={() => void saveDrawing()}
            title="Ctrl S"
          >
            <Icon name="save" />
            <span>
              {saving
                ? t('workspace.saving', { defaultValue: 'Saving…' })
                : t('workspace.save', { defaultValue: 'Save' })}
            </span>
          </button>
          <button
            className="button primary"
            disabled={!document || busy}
            onClick={() => setModal('export')}
          >
            <Icon name="download" /> <span>{t('workspace.export')}</span>
          </button>
        </div>
      </header>

      <div className="ribbon-tabs" role="tablist" aria-label={t('ribbon.tabs')}>
        {(['home', 'view', 'manage', 'output', 'help'] as const).map((tab) => (
          <button
            key={tab}
            id={'ribbon-tab-' + tab}
            role="tab"
            aria-selected={ribbonTab === tab}
            aria-controls="ribbon-panel"
            tabIndex={ribbonTab === tab ? 0 : -1}
            onClick={() => setRibbonTab(tab)}
            onKeyDown={(event) => {
              const tabs = ['home', 'view', 'manage', 'output', 'help'] as const;
              const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
              if (delta) {
                event.preventDefault();
                const next = tabs[(tabs.indexOf(tab) + delta + tabs.length) % tabs.length];
                setRibbonTab(next);
                window.document.getElementById('ribbon-tab-' + next)?.focus();
              }
            }}
          >
            {t('ribbon.' + tab)}
          </button>
        ))}
      </div>
      <div id="ribbon-panel" role="tabpanel" aria-labelledby={'ribbon-tab-' + ribbonTab}>
        {ribbonTab === 'home' ? (
          <nav className="drawing-toolbar" aria-label={t('workspace.tools')}>
            <div className="toolbar-group history-group">
              <button
                className="tool-button"
                title={t('workspace.undo')}
                aria-label={t('workspace.undo')}
                disabled={busy || !snapshot.canUndo}
                onClick={() => editor?.undo()}
              >
                <Icon name="undo" />
              </button>
              <button
                className="tool-button"
                title={t('workspace.redo')}
                aria-label={t('workspace.redo')}
                disabled={busy || !snapshot.canRedo}
                onClick={() => editor?.redo()}
              >
                <Icon name="redo" />
              </button>
            </div>
            <div className="toolbar-group">
              <DrawingToolsMenu
                editor={editor}
                activeCommand={activeEditorCommand(snapshot)}
                disabled={!document || busy}
                onCommand={runCommand}
              />
            </div>
            <div className="toolbar-group modify-group">
              <label className="drawing-color-control" title="Drawing color">
                <span>Color</span>
                <ColorPicker
                  label="Drawing color"
                  value={drawingColor}
                  alpha={drawingAlpha}
                  disabled={!document || busy}
                  onChange={(color, alpha) => {
                    setDrawingColor(color);
                    setDrawingAlpha(alpha);
                    editor?.setStyle({
                      lineColor: color,
                      opacity: alpha,
                      textOpacity: alpha * 100,
                    });
                  }}
                />
              </label>
              <button
                className={`modify-tool-button ${snapshot.mode === 'paint' ? 'active' : ''}`}
                aria-label={t('workspace.paint', { defaultValue: 'Paint / solid fill' })}
                aria-pressed={snapshot.mode === 'paint'}
                title="HATCH / PAINT"
                disabled={!document || busy}
                onClick={() => runCommand('PAINT')}
              >
                <Icon name="paint" />{' '}
                <span>{t('workspace.paintShort', { defaultValue: 'Fill' })}</span>
              </button>
              <button
                className={`modify-tool-button ${snapshot.mode === 'trim' ? 'active' : ''}`}
                type="button"
                aria-pressed={snapshot.mode === 'trim'}
                disabled={!document || busy}
                onClick={() => toggleModifyCommand('TRIM')}
              >
                TRIM
              </button>
              <button
                className={`modify-tool-button ${offsetActive ? 'active' : ''}`}
                type="button"
                aria-pressed={offsetActive}
                disabled={!document || busy}
                onClick={() => toggleModifyCommand('OFFSET')}
              >
                OFFSET
              </button>
              <button
                className={`modify-tool-button ${snapshot.mode === 'eraser' ? 'active' : ''}`}
                type="button"
                aria-pressed={snapshot.mode === 'eraser'}
                disabled={!document || busy}
                onClick={() => toggleModifyCommand('ERASER')}
              >
                ERASER
              </button>
              <button
                className={`modify-tool-button ${activeEditorCommand(snapshot) === 'SELECT' ? 'active' : ''}`}
                type="button"
                aria-pressed={activeEditorCommand(snapshot) === 'SELECT'}
                disabled={!document || busy}
                onClick={() => runCommand('ESC')}
              >
                SELECT
              </button>
              {(['MOVE', 'ROTATE', 'SCALE'] as const).map(command => (
                <button
                  key={command}
                  className={`modify-tool-button ${activeEditorCommand(snapshot) === command ? 'active' : ''}`}
                  type="button"
                  aria-pressed={activeEditorCommand(snapshot) === command}
                  disabled={!document || busy}
                  onClick={() => runCommand(command)}
                >
                  {command}
                </button>
              ))}
            </div>
            <div className="toolbar-group">
              <button
                className="tool-button fit-button"
                title={t('workspace.fit')}
                aria-label={t('workspace.fit')}
                disabled={!document || busy}
                onClick={() => editor?.fit()}
              >
                <Icon name="fit" />
                <span>{t('workspace.fitShort')}</span>
              </button>
            </div>
            {snapshot.mode === 'eraser' && (
              <label className="drawing-color-control">
                {t('settings.eraserSize')}
                <input
                  aria-label={t('settings.eraserSize')}
                  type="range"
                  min={4}
                  max={128}
                  step={2}
                  value={snapshot.drafting.eraserSize}
                  onChange={(event) =>
                    editor?.setSettings({ eraserSize: Number(event.target.value) })
                  }
                />
                <output>{snapshot.drafting.eraserSize} px</output>
              </label>
            )}
            <div className="toolbar-spacer" />
            <div className="toolbar-group panel-switcher">
              <button
                className={`tool-button ${panels.layers ? 'active' : ''}`}
                title={t('workspace.layersPanel')}
                aria-label={t('workspace.layersPanel')}
                aria-pressed={panels.layers}
                disabled={!document || busy}
                onClick={() => setPanels((value) => ({ ...value, layers: !value.layers }))}
              >
                <Icon name="layers" />
              </button>
              <button
                className={`tool-button ${panels.properties ? 'active' : ''}`}
                title={t('workspace.propertiesPanel')}
                aria-label={t('workspace.propertiesPanel')}
                aria-pressed={panels.properties}
                disabled={!document || busy}
                onClick={() => setPanels((value) => ({ ...value, properties: !value.properties }))}
              >
                <Icon name="properties" />
              </button>
            </div>
          </nav>
        ) : (
          <RibbonTools
            tab={ribbonTab}
            snapshot={snapshot}
            editor={editor}
            disabled={!document || busy}
            onPanel={(panel) => setPanels((value) => ({ ...value, [panel]: !value[panel] }))}
            onExport={(format) => {
              if (format) setTarget(format);
              setModal('export');
            }}
            onHelp={() => setModal('help')}
          />
        )}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <Icon name="warning" size={17} />
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label={t('common.close')}
            onClick={() => setError(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <main className="editor-layout">
        <LayersPanel
          drawingName={document?.filename}
          snapshot={snapshot}
          editor={editor}
          disabled={busy}
          width={layersWidth}
          minWidth={limits.min}
          maxWidth={limits.max}
          onWidthChange={(value) => changePanelWidth(LAYERS_WIDTH_KEY, setLayersWidth, value)}
          onWidthReset={() =>
            changePanelWidth(LAYERS_WIDTH_KEY, setLayersWidth, defaultPanelWidth('layers'))
          }
          onClose={() => setPanels((value) => ({ ...value, layers: false }))}
        />
        <section className="drawing-stage" aria-label={t('workspace.viewport')}>
          <div className="three-host" ref={hostRef} />
          {document && (
            <>
              <div className="viewport-label">
                <span className="view-axis">{t('workspace.top')}</span>
                <span>{t('workspace.wireframe')}</span>
              </div>
              <div className="navigation-hint">{t('workspace.navigation')}</div>
            </>
          )}
          {!document && !busy && (
            <div className="welcome-overlay">
              <div className="welcome-card">
                <div className="welcome-logo">
                  <Icon name="logo" size={39} />
                </div>
                <div className="eyebrow">{t('welcome.eyebrow')}</div>
                <h1>
                  {t('welcome.titleStart')}
                  <br />
                  <span>{t('welcome.titleEnd')}</span>
                </h1>
                <p>{t('welcome.description')}</p>
                <button
                  className="button primary welcome-open"
                  disabled={!editor}
                  onClick={() => setModal('files')}
                >
                  <Icon name="open" />
                  {editor ? t('workspace.open') : t('welcome.opening')}
                  <Icon name="chevron" size={16} />
                </button>
                <span className="drop-hint">{t('welcome.dropHint')}</span>
                <div className="format-chips">
                  <span>.DWG</span>
                  <span>.DXF</span>
                  <span>.CADVIEW</span>
                </div>
                {service === 'offline' && (
                  <div className="offline-help">
                    <Icon name="info" size={15} />
                    <span>
                      {t('welcome.startConverter', { url: '127.0.0.1:8099' })}
                      <br />
                      <code>py -m cad_native.server</code>
                    </span>
                  </div>
                )}
              </div>
              <div className="local-note">
                <span className="tiny-dot" /> {t('welcome.localProcessing')}
              </div>
            </div>
          )}
          {busy && (
            <div className="loading-overlay" role="status" aria-live="polite">
              <div className="loading-card">
                <span className="spinner" />
                <strong>{t(`progress.${progress.stage}`)}</strong>
                <span>{document?.filename || ''}</span>
                <button className="text-link" onClick={cancelOperation}>
                  {t('export.cancel')}
                </button>
              </div>
            </div>
          )}
          {dragging && (
            <div className="drop-overlay">
              <Icon name="upload" size={38} />
              <strong>{t('welcome.dropToOpen')}</strong>
              <span>DWG · DXF · CADVIEW</span>
            </div>
          )}
        </section>
        <InspectorPanel
          key={inspectorKey}
          snapshot={snapshot}
          document={document}
          editor={editor}
          disabled={busy}
          width={propertiesWidth}
          minWidth={limits.min}
          maxWidth={limits.max}
          onWidthChange={(value) =>
            changePanelWidth(PROPERTIES_WIDTH_KEY, setPropertiesWidth, value)
          }
          onWidthReset={() =>
            changePanelWidth(
              PROPERTIES_WIDTH_KEY,
              setPropertiesWidth,
              defaultPanelWidth('properties'),
            )
          }
          onReport={() => setModal('report')}
          onClose={() => setPanels((value) => ({ ...value, properties: false }))}
        />
      </main>

      <CommandBar
        disabled={!editor || !document || busy}
        editor={editor}
        onCommand={runCommand}
        message={message}
      />
      <footer className="status-bar">
        <span className="model-tab">{t('workspace.model')}</span>
        <span className="object-status">
          {t('workspace.objectStatus', {
            count: snapshot.objectCount,
            layers: snapshot.layers.length,
          })}
        </span>
        <span className="status-spacer" />
        <span className="edit-status">
          {snapshot.readOnlyDisplay
            ? t('account.largeDisplay')
            : dirty
              ? t('workspace.modified')
              : document
                ? t('workspace.loaded')
                : t('workspace.ready')}
        </span>
        <DraftingStatusControls snapshot={snapshot} editor={editor} disabled={!editor || busy} />
        <span className="units">{document?.metrics.units.unit || t('workspace.drawingUnits')}</span>
      </footer>
      {document && !busy && (
        <ContextMenu
          position={context}
          snapshot={snapshot}
          editor={editor}
          onClose={closeContext}
          onProperties={() => setPanels((value) => ({ ...value, properties: true }))}
          onPalette={() => setModal('palette')}
        />
      )}
      {document && !busy && (
        <SnapContextMenu position={snapContext} editor={editor} onClose={closeContext} />
      )}

      {modal && (
        <Modal
          wide={modal === 'files'}
          title={
            modal === 'block-text'
              ? t('menu.blockText')
              : modal === 'export'
                ? t('workspace.export')
                : modal === 'report'
                  ? t('report.title')
                  : modal === 'files'
                    ? t('workspace.open')
                    : modal === 'help'
                      ? t('workspace.tools')
                      : t('menu.commandPalette')
          }
          onClose={() => {
            if (!busy) setModal(null);
          }}
        >
          {(modal === 'palette' || modal === 'help') && (
            <CommandPalette
              editor={editor}
              disabled={!document || busy}
              guide={modal === 'help'}
              onChoose={(command) => {
                setModal(null);
                if (document) runCommand(command);
              }}
            />
          )}
          {modal === 'block-text' && (
            <BlockTextPicker
              snapshot={snapshot}
              editor={editor}
              onChoose={() => {
                setModal(null);
                setPanels((value) => ({ ...value, properties: true }));
              }}
            />
          )}
          {modal === 'files' && (
            <FileLibrary
              picker
              onOpen={(file, version) => {
                setModal(null);
                void openFile(file.id, version);
              }}
              onUpload={() => {
                setModal(null);
                fileRef.current?.click();
              }}
            />
          )}
          {modal === 'export' && (
            <>
              <p className="modal-description">{t('export.description')}</p>
              <label className="form-field">
                {t('export.format')}
                <select
                  aria-label={t('export.format')}
                  value={target}
                  disabled={busy}
                  onChange={(event) => {
                    setTarget(event.target.value as NativeTargetFormat);
                    setExportReport(null);
                  }}
                >
                  <option value="DXF">{t('export.dxf')}</option>
                  <option value="SVG">{t('export.svg')}</option>
                  <option value="THREEJSVIEW">{t('export.cadview')}</option>
                  <option value="PDF">PDF</option>
                  <option value="DWG">DWG · AutoCAD 2018–2027 (AC1032)</option>
                </select>
              </label>
              <div className="export-note">
                <Icon name="info" size={18} />
                <p>{target === 'DWG'
                  ? 'DWG xuất các chỉnh sửa hiện tại. Block được tách; không giữ layout gốc và dữ liệu CAD tùy biến. File mẫu đã mở được bằng Autodesk TrueView 2027; chưa xác minh AUDIT và toàn bộ độ chính xác hiển thị.'
                  : t('export.note')}</p>
              </div>
              <button
                className="button primary export-submit"
                disabled={busy}
                onClick={() => void exportDrawing()}
              >
                {busy ? <span className="spinner small" /> : <Icon name="download" />}
                {busy ? t('export.converting') : t('export.download')}
              </button>
              {busy && (
                <button className="text-link cancel-export" onClick={cancelOperation}>
                  {t('export.cancel')}
                </button>
              )}
            </>
          )}
          {error && (
            <div className="modal-error" role="alert">
              {error}
            </div>
          )}
          {currentReport && (
            <div className="report-content">
              <div className="report-summary">
                <span className="report-indicator" />
                <strong>{t('report.partial')}</strong>
                <span>
                  {currentReport.formatForm} → {currentReport.formatTo}
                </span>
              </div>
              <p className="muted">
                {t('report.unverified', { complete: String(currentReport.complete) })}
              </p>
              <div className="report-metrics">
                <div>
                  <strong>{currentReport.metrics.layers.length}</strong>
                  <span>{t('common.layers')}</span>
                </div>
                <div>
                  <strong>{currentReport.issues.length}</strong>
                  <span>{t('report.issues')}</span>
                </div>
                <div>
                  <strong>{currentReport.metrics.units.unit || '—'}</strong>
                  <span>{t('common.units')}</span>
                </div>
              </div>
              {currentReport.issues.length > 0 && (
                <ul className="issue-list">
                  {currentReport.issues.slice(0, 12).map((issue, index) => (
                    <li key={index}>{issueMessage(issue)}</li>
                  ))}
                  {currentReport.issues.length > 12 && (
                    <li>{t('report.moreIssues', { count: currentReport.issues.length - 12 })}</li>
                  )}
                </ul>
              )}
              <button
                className="button secondary"
                onClick={() => downloadReport(currentReport, document?.filename || 'drawing')}
              >
                <Icon name="file" size={16} />
                {t('report.download')}
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
