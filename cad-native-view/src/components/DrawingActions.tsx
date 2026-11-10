import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { i18n, useTranslation } from '../i18n';
import { accountRequest, postAccount, type StoredDrawing } from '../lib/accountClient';
import { cadNativeClient } from '../lib/cadNativeClient';
import { jobEvents } from '../lib/jobEvents';
import type { NativeArtifactName, NativeCapabilities, NativeJob } from '../types/converter';
import { Modal } from './Modal';
import { Icon, type IconName } from './Icon';

export interface MenuAction {
  label: string;
  icon: IconName;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
}
export function ActionsMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        className="icon-button file-menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
        popoverTarget={id}
        onClick={(event) => {
          const r = event.currentTarget.getBoundingClientRect();
          if (menu.current) {
            menu.current.style.left = `${Math.max(8, Math.min(r.right - 234, window.innerWidth - 242))}px`;
            menu.current.style.top = `${Math.max(8, Math.min(r.bottom + 5, window.innerHeight - actions.length * 44 - 24))}px`;
          }
        }}
      >
        ⋮
      </button>
      <div
        id={id}
        ref={menu}
        className="file-action-menu"
        popover="auto"
        role="menu"
        aria-label={label}
      >
        {actions.map((action) => (
          <button
            key={action.label}
            role="menuitem"
            disabled={action.disabled}
            className={action.danger ? 'danger' : ''}
            onClick={() => {
              menu.current?.hidePopover();
              action.run();
            }}
          >
            <Icon name={action.icon} size={15} />
            {action.label}
          </button>
        ))}
      </div>
    </>
  );
}

export function BulkDeleteConfirmation({
  files,
  done,
  pending,
  failed,
  onConfirm,
  onClose,
}: {
  files: StoredDrawing[];
  done: number;
  pending: boolean;
  failed: StoredDrawing[];
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const shown = files.slice(0, 8);
  return (
    <Modal
      title={t('libraryBulk.deleteTitle', { count: files.length })}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <p className="modal-description">{t('libraryBulk.deleteConfirm')}</p>
      <ul className="bulk-delete-list">
        {shown.map((file) => (
          <li key={file.id} className={failed.some((f) => f.id === file.id) ? 'failed' : ''}>
            {file.filename}
          </li>
        ))}
        {files.length > shown.length && (
          <li className="more">{t('libraryBulk.more', { count: files.length - shown.length })}</li>
        )}
      </ul>
      {pending && (
        <p role="status" className="bulk-delete-progress">
          {t('libraryBulk.progress', { done, count: files.length })}
          <progress max={files.length} value={done} />
        </p>
      )}
      {failed.length > 0 && !pending && (
        <p role="alert" className="portal-error">
          {t('libraryBulk.failed', { count: failed.length })}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button secondary" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="button danger-button" disabled={pending} onClick={onConfirm}>
          {t(pending ? 'account.processing' : 'account.delete')}
        </button>
      </div>
    </Modal>
  );
}

export function DeleteConfirmation({
  file,
  version,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  file: StoredDrawing;
  version?: StoredDrawing;
  pending: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      title={t(version ? 'library.deleteVersion' : 'account.delete')}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <p className="modal-description">
        {t(version ? 'library.confirmVersion' : 'library.confirmFile', {
          name: file.filename,
          version: version?.versionNumber,
        })}
      </p>
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button secondary" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="button danger-button" disabled={pending} onClick={onConfirm}>
          {t(pending ? 'account.processing' : 'account.delete')}
        </button>
      </div>
    </Modal>
  );
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DownloadDrawing({
  file,
  version,
  onClose,
}: {
  file: StoredDrawing;
  version?: StoredDrawing;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [format, setFormat] = useState(version?.formatForm || file.formatForm);
  const [writers, setWriters] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const operation = useRef<AbortController | null>(null);
  const original = version?.formatForm || file.formatForm;
  useEffect(() => {
    const controller = new AbortController();
    void accountRequest<NativeCapabilities>('/v1/capabilities', { signal: controller.signal })
      .then((c) => setWriters(c.sourceReaders.includes(original) ? c.targetWriters : []))
      .catch(() => {});
    return () => {
      controller.abort();
      operation.current?.abort();
    };
  }, [original]);
  async function download() {
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError('');
    try {
      const result = await accountRequest<{
        url?: string;
        filename: string;
        job?: NativeJob;
        artifact?: NativeArtifactName;
      }>(`/v1/drawings/${file.id}/downloads`, {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ format, ...(version ? { version: version.id } : {}) }),
      });
      let blob: Blob;
      if (result.url) {
        const response = await fetch(result.url, {
          signal: controller.signal,
          credentials: 'omit',
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(t('account.downloadError'));
        blob = await response.blob();
      } else if (result.job && result.artifact) {
        const job = await cadNativeClient.waitForJob(result.job, {
          signal: controller.signal,
          onProgress: (p) => setMessage(p.message),
        });
        blob = await cadNativeClient.downloadArtifact(job, result.artifact, controller.signal);
      } else throw new Error(t('account.downloadError'));
      if (!controller.signal.aborted) {
        save(blob, result.filename);
        onClose();
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : t('account.downloadError'));
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal title={t('library.downloadTitle')} onClose={onClose}>
      <p className="modal-description">
        {version ? `V${version.versionNumber} · ` : ''}
        {version?.filename || file.filename}
      </p>
      <div className="download-formats">
        {['DWG', 'DXF', 'PDF', 'SVG', 'THREEJSVIEW', 'DWF', 'DWFx'].map((value) => {
          const available = value === original || writers.includes(value);
          return (
            <label key={value} className={!available ? 'unavailable' : ''}>
              <input
                type="radio"
                name="download-format"
                value={value}
                checked={format === value}
                disabled={!available || pending}
                onChange={() => setFormat(value as typeof format)}
              />
              <strong>{value === 'THREEJSVIEW' ? 'CADVIEW' : value}</strong>
              <span>
                {t(
                  value === original
                    ? 'library.original'
                    : available
                      ? 'library.converted'
                      : 'library.unsupported',
                )}
              </span>
            </label>
          );
        })}
      </div>
      {format !== original && <p className="modal-description">{t('library.exportNotice')}</p>}
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      {pending && <p role="status">{message || t('account.processing')}</p>}
      <div className="dialog-actions">
        <button className="button secondary" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="button primary" disabled={pending} onClick={() => void download()}>
          {t('account.download')}
        </button>
      </div>
    </Modal>
  );
}

export function ManageVersions({
  file,
  onClose,
  onChanged,
  onOpen,
}: {
  file: StoredDrawing;
  onClose: () => void;
  onChanged: () => void;
  onOpen: (version: string) => void;
}) {
  const { t } = useTranslation();
  const [data, setData] = useState<{ items: StoredDrawing[]; activeVersionId: string } | null>(
    null,
  );
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [download, setDownload] = useState<StoredDrawing | null>(null);
  const [deleting, setDeleting] = useState<StoredDrawing | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [revision, setRevision] = useState(0);
  const uploadRef = useRef<HTMLInputElement>(null);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        setData(
          await accountRequest(`/v1/drawings/${file.id}/versions`, { signal: controller.signal }),
        );
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : t('account.genericError'));
      }
    };
    void load();
    let refresh: ReturnType<typeof setTimeout>;
    const unsubscribe = jobEvents().subscribe((event) => {
      if (event.type === 'job.updated' && event.progress && event.status === 'running') return;
      clearTimeout(refresh);
      refresh = setTimeout(() => void load(), 150);
    });
    return () => {
      controller.abort();
      unsubscribe();
      clearTimeout(refresh);
    };
  }, [file.id, revision, t]);
  useEffect(() => () => operation.current?.abort(), []);
  const changed = () => {
    setRevision((v) => v + 1);
    onChanged();
  };
  async function action(version: StoredDrawing, kind: 'active' | 'rebuild' | 'delete') {
    setPending(true);
    setError('');
    setDeleteError('');
    try {
      const path = `/v1/drawings/${file.id}/versions/${version.id}`;
      if (kind === 'delete') {
        await accountRequest(path, { method: 'DELETE' });
        setDeleting(null);
        changed();
        if (data?.items.length === 1) onClose();
      } else if (kind === 'active') {
        await postAccount(`${path}/active`);
        changed();
      } else {
        const job = await postAccount<NativeJob>(`${path}/rebuild`);
        changed();
        await cadNativeClient.waitForJob(job);
        changed();
      }
    } catch (cause) {
      (kind === 'delete' ? setDeleteError : setError)(
        cause instanceof Error ? cause.message : t('account.genericError'),
      );
    } finally {
      setPending(false);
    }
  }
  async function upload(fileToUpload: File) {
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError('');
    try {
      const source = await cadNativeClient.uploadDrawing(
        fileToUpload,
        { signal: controller.signal },
        file.id,
      );
      changed();
      // Queue the viewer build and wait for it; the report/packet are fetched
      // only when the version is opened.
      const job = await cadNativeClient.ensureDrawingConversion(
        { id: source.sourceVersionId },
        { signal: controller.signal },
      );
      await cadNativeClient.waitForJob(job, { signal: controller.signal });
      changed();
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : t('account.uploadError'));
    } finally {
      setPending(false);
    }
  }
  let nested: ReactNode = null;
  if (download)
    nested = <DownloadDrawing file={file} version={download} onClose={() => setDownload(null)} />;
  if (deleting)
    nested = (
      <DeleteConfirmation
        file={file}
        version={deleting}
        pending={pending}
        error={deleteError}
        onConfirm={() => void action(deleting, 'delete')}
        onClose={() => setDeleting(null)}
      />
    );
  return (
    <>
      <Modal title={t('library.manageVersions')} onClose={onClose}>
        <p className="modal-description">{file.filename}</p>
        {error && (
          <p className="portal-error" role="alert">
            {error}
          </p>
        )}
        {!data ? (
          <p role="status">{t('account.loading')}</p>
        ) : (
          <div className="version-list">
            {data.items.map((version) => {
              const active = version.id === data.activeVersionId;
              const busy = ['uploading', 'verifying', 'queued', 'converting'].includes(
                version.status,
              );
              return (
                <div key={version.id} className="version-row">
                  <span className={`version-badge ${active ? 'active' : ''}`}>
                    V{version.versionNumber}
                  </span>
                  <div className="version-info">
                    <strong>{version.filename}</strong>
                    <small>
                      {new Date(version.createdAt).toLocaleString(
                        i18n.resolvedLanguage || i18n.language,
                      )}
                      {version.uploadedBy ? ` · ${version.uploadedBy}` : ''}
                    </small>
                    <span>
                      {active ? `${t('library.active')} · ` : ''}
                      {t(`account.${version.status}`)}
                    </span>
                  </div>
                  <ActionsMenu
                    label={t('library.versionActions', { version: version.versionNumber })}
                    actions={[
                      {
                        label: t('library.openVersion'),
                        icon: 'open',
                        disabled: pending || version.status !== 'ready',
                        run: () => onOpen(version.id),
                      },
                      {
                        label: t('library.makeActive'),
                        icon: 'check',
                        disabled: pending || active || version.status !== 'ready',
                        run: () => void action(version, 'active'),
                      },
                      {
                        label: t('account.download'),
                        icon: 'download',
                        disabled: pending || ['uploading', 'verifying'].includes(version.status),
                        run: () => setDownload(version),
                      },
                      {
                        label: t('library.rebuildVersion'),
                        icon: 'rotate',
                        disabled: pending || busy,
                        run: () => void action(version, 'rebuild'),
                      },
                      {
                        label: t('library.deleteVersion'),
                        icon: 'trash',
                        disabled: pending,
                        danger: true,
                        run: () => setDeleting(version),
                      },
                    ]}
                  />
                </div>
              );
            })}
          </div>
        )}
        {pending && <p role="status">{t('account.processing')}</p>}
        <input
          hidden
          ref={uploadRef}
          type="file"
          accept=".dwg,.dxf,.cadview,.json,.svg,.pdf,.dwf,.dwfx"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected) void upload(selected);
          }}
        />
        <div className="dialog-actions">
          <button
            className="button secondary"
            disabled={pending}
            onClick={() => uploadRef.current?.click()}
          >
            <Icon name="upload" size={15} />
            {t('library.uploadVersion')}
          </button>
          <button className="button primary" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </Modal>
      {nested}
    </>
  );
}
