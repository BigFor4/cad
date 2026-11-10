import { i18n, useTranslation } from '../i18n';
import { Pagination } from './Pagination';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../lib/pagination';
import { useEffect, useState } from 'react';
import {
  ActionsMenu,
  BulkDeleteConfirmation,
  ManageVersions,
  DownloadDrawing,
  DeleteConfirmation,
} from './DrawingActions';
import { cadNativeClient } from '../lib/cadNativeClient';
import { jobEvents } from '../lib/jobEvents';
import { jobProgressMessage } from '../lib/jobProgress';
import type { NativeProgress, NativeJob } from '../types/converter';
import {
  accountRequest,
  navigate,
  postAccount,
  statusLabels,
  type StoredDrawing,
} from '../lib/accountClient';

export function FileLibrary({
  picker = false,
  onOpen,
  onUpload,
  transfers = [],
}: {
  transfers?: (NativeProgress & { filename: string; bytes: number })[];
  picker?: boolean;
  onOpen?: (drawing: StoredDrawing, version?: string) => void;
  onUpload: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('cad-native-view.libraryPageSize'));
      return (PAGE_SIZES as readonly number[]).includes(saved) ? saved : DEFAULT_PAGE_SIZE;
    } catch {
      return DEFAULT_PAGE_SIZE; // Storage can be unavailable in private sessions.
    }
  });
  // Rows ticked on the current page (cleared whenever the listing changes page or filter).
  const [selected, setSelected] = useState<Map<string, StoredDrawing>>(() => new Map());
  const [bulk, setBulk] = useState<{
    files: StoredDrawing[];
    done: number;
    pending: boolean;
    failed: StoredDrawing[];
  } | null>(null);
  const clearSelection = () => setSelected(new Map());
  const toggle = (file: StoredDrawing, on: boolean) =>
    setSelected((previous) => {
      const next = new Map(previous);
      if (on) next.set(file.id, file);
      else next.delete(file.id);
      return next;
    });
  const [data, setData] = useState<{
    items: StoredDrawing[];
    total: number;
    pageSize: number;
  } | null>(null);
  const [jobs, setJobs] = useState<Record<string, NativeJob>>({});
  const [jobErrors, setJobErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [revision, setRevision] = useState(0);
  const [versions, setVersions] = useState<StoredDrawing | null>(null);
  const [download, setDownload] = useState<StoredDrawing | null>(null);
  const [deleting, setDeleting] = useState<StoredDrawing | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const changed = () => setRevision((v) => v + 1);
  const open = (file: StoredDrawing, version?: string) =>
    onOpen
      ? onOpen(file, version)
      : navigate(`/viewer/${file.id}${version ? `?version=${encodeURIComponent(version)}` : ''}`);
  useEffect(() => {
    const controller = new AbortController();
    const connected = new Set<string>();
    // Event bursts (library.updated + job.updated) coalesce into one listing
    // request in flight plus at most one follow-up snapshot.
    let loading = false,
      again = false;
    const load = async () => {
      if (loading) {
        again = true;
        return;
      }
      loading = true;
      try {
        const result = await accountRequest<{
          items: StoredDrawing[];
          total: number;
          pageSize: number;
        }>(
          `/v1/drawings?q=${encodeURIComponent(query)}&status=${picker ? 'ready' : status}&page=${page}&pageSize=${pageSize}`,
          { signal: controller.signal },
        );
        setData(result);
        // Deleting the last rows of the last page must not leave an empty page behind.
        const last = Math.max(1, Math.ceil(result.total / result.pageSize));
        if (page > last) setPage(last);
        setError('');
        for (const file of result.items) {
          const version = file.sourceVersionId || file.id;
          if (
            picker ||
            !['uploaded', 'queued', 'converting'].includes(file.status) ||
            connected.has(version)
          )
            continue;
          connected.add(version);
          void cadNativeClient
            .ensureDrawingConversion(file, { signal: controller.signal })
            .then((job) => {
              setJobs((previous) => ({ ...previous, [version]: job }));
              return cadNativeClient.waitForJob(job.id, {
                signal: controller.signal,
                onProgress: (progress) => {
                  if (progress.job && !controller.signal.aborted)
                    setJobs((previous) => ({ ...previous, [version]: progress.job! }));
                },
              });
            })
            .then((job) => {
              if (!controller.signal.aborted) {
                setJobs((previous) => ({ ...previous, [version]: job }));
                void load();
              }
            })
            .catch((cause) => {
              if (!controller.signal.aborted)
                setJobErrors((previous) => ({
                  ...previous,
                  [version]: cause instanceof Error ? cause.message : t('account.genericError'),
                }));
            });
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : t('account.genericError'));
      } finally {
        loading = false;
        if (again && !controller.signal.aborted) {
          again = false;
          void load();
        }
      }
    };
    const debounce = setTimeout(() => void load(), 200);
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
      clearTimeout(debounce);
    };
  }, [query, status, page, pageSize, picker, revision, t]);
  async function action(file: StoredDrawing, kind: 'delete' | 'rebuild') {
    setPending(file.id);
    setError('');
    setDeleteError('');
    try {
      if (kind === 'delete') {
        await accountRequest(`/v1/drawings/${file.id}`, { method: 'DELETE' });
        setDeleting(null);
        toggle(file, false);
      } else {
        const job = await postAccount<NativeJob>(`/v1/drawings/${file.id}/rebuild`);
        changed();
        await cadNativeClient.waitForJob(job);
      }
      changed();
    } catch (cause) {
      (kind === 'delete' ? setDeleteError : setError)(
        cause instanceof Error ? cause.message : t('account.genericError'),
      );
    } finally {
      setPending('');
    }
  }
  // Delete one at a time: the server reconciles versions and storage per file, and a
  // failure leaves exactly the undeleted drawings selected for a retry.
  async function deleteSelected() {
    if (!bulk || bulk.pending) return;
    const files = bulk.files;
    const failed: StoredDrawing[] = [];
    setBulk({ files, done: 0, pending: true, failed: [] });
    for (const [index, file] of files.entries()) {
      try {
        await accountRequest(`/v1/drawings/${file.id}`, { method: 'DELETE' });
      } catch {
        failed.push(file);
      }
      setBulk({ files, done: index + 1, pending: true, failed: [...failed] });
    }
    changed();
    setSelected(new Map(failed.map((file) => [file.id, file])));
    setBulk(failed.length ? { files, done: files.length, pending: false, failed } : null);
  }
  const transferFor = (file: StoredDrawing) =>
    transfers.find(
      (transfer) =>
        transfer.drawingId && [file.id, file.sourceVersionId].includes(transfer.drawingId),
    );
  const progressFor = (file: StoredDrawing) => {
    const upload = transferFor(file),
      job = jobs[file.sourceVersionId || file.id];
    const current =
      upload ||
      (job && ['queued', 'running'].includes(job.status)
        ? {
            stage: job.status,
            message: job.progress ? jobProgressMessage(job.progress) : t(`progress.${job.status}`),
            job,
          }
        : undefined);
    const error = jobErrors[file.sourceVersionId || file.id];
    if (error)
      return (
        <small className="row-transfer-error" role="status">
          {error}
        </small>
      );
    if (!current) return null;
    const percent = current.stage === 'uploading' ? upload?.uploadPercent : undefined;
    return (
      <div className="row-transfer" role="status">
        <span>
          {current.stage === 'uploading'
            ? `${t('library.uploadingBytes', { defaultValue: 'Uploading' })}${percent === undefined ? '' : ` ${percent}%`}`
            : current.message}
        </span>
        <progress
          aria-label={current.message}
          {...(percent !== undefined ? { max: 100, value: percent } : {})}
        />
      </div>
    );
  };
  const visibleFiles =
    data?.items.map((file) =>
      jobs[file.sourceVersionId || file.id]?.status === 'succeeded'
        ? { ...file, status: 'ready' }
        : file,
    ) || [];
  const selectable = !picker;
  const pageSelected = visibleFiles.filter((file) => selected.has(file.id)).length;
  const pendingTransfers = transfers.filter(
    (transfer) =>
      !transfer.drawingId ||
      !visibleFiles.some((file) => [file.id, file.sourceVersionId].includes(transfer.drawingId!)),
  );
  return (
    <div className={`file-library ${picker ? 'file-picker' : ''}`}>
      <div className="library-tools">
        <input
          aria-label={t('account.search')}
          placeholder={t('account.search')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
            clearSelection();
          }}
        />
        {!picker && (
          <select
            aria-label={t('account.status')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
              clearSelection();
            }}
          >
            <option value="">{t('account.allStatuses')}</option>
            {Object.entries(statusLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        )}
        <button className="button primary" onClick={onUpload}>
          {t('account.upload')}
        </button>
      </div>
      {error && (
        <p className="portal-error" role="alert">
          {error}
        </p>
      )}
      {selectable && selected.size > 0 && (
        <div
          className="library-bulk-bar"
          role="region"
          aria-label={t('libraryBulk.deleteSelected')}
        >
          <span aria-live="polite">{t('libraryBulk.selected', { count: selected.size })}</span>
          <button className="button secondary" onClick={clearSelection}>
            {t('libraryBulk.clearSelection')}
          </button>
          <button
            className="button danger-button"
            disabled={!!pending}
            onClick={() =>
              setBulk({ files: [...selected.values()], done: 0, pending: false, failed: [] })
            }
          >
            {t('libraryBulk.deleteSelected')}
          </button>
        </div>
      )}
      {!data ? (
        <p role="status">{t('account.loading')}</p>
      ) : data.items.length === 0 && !transfers.length ? (
        <div className="library-empty">
          <strong>{t(picker ? 'account.emptyReady' : 'account.empty')}</strong>
          <p>{t('account.uploadHint')}</p>
        </div>
      ) : (
        <div className="library-table-wrap">
          <table className="library-table">
            <thead>
              <tr>
                {selectable && (
                  <th className="select-cell">
                    <input
                      type="checkbox"
                      aria-label={t('libraryBulk.selectAll')}
                      disabled={!visibleFiles.length}
                      checked={visibleFiles.length > 0 && pageSelected === visibleFiles.length}
                      ref={(element) => {
                        if (element)
                          element.indeterminate =
                            pageSelected > 0 && pageSelected < visibleFiles.length;
                      }}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? new Map(visibleFiles.map((file) => [file.id, file]))
                            : new Map(),
                        )
                      }
                    />
                  </th>
                )}
                <th>{t('account.filename')}</th>
                <th>{t('library.version')}</th>
                <th>{t('account.status')}</th>
                <th>{t('account.size')}</th>
                <th>{t('account.uploadedAt')}</th>
                <th>{t('library.updatedAt', { defaultValue: 'Updated' })}</th>
                <th>{t('account.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {pendingTransfers.map((transfer, index) => (
                <tr key={`${index}:${transfer.filename}`} className="uploading-row">
                  {selectable && <td className="select-cell" />}
                  <td>
                    <strong>{transfer.filename}</strong>
                    <div className="row-transfer" role="status">
                      <span>
                        {transfer.stage === 'uploading'
                          ? `${t('library.uploadingBytes', { defaultValue: 'Uploading' })} ${transfer.uploadPercent ?? 0}%`
                          : transfer.message}
                      </span>
                      <progress
                        aria-label={transfer.message}
                        {...(transfer.uploadPercent !== undefined
                          ? { max: 100, value: transfer.uploadPercent }
                          : {})}
                      />
                    </div>
                  </td>
                  <td>—</td>
                  <td>{t('account.uploading')}</td>
                  <td>{(transfer.bytes / 1024 / 1024).toFixed(2)} MB</td>
                  <td>—</td>
                  <td>—</td>
                  <td>—</td>
                </tr>
              ))}
              {visibleFiles.map((file) => (
                <tr key={file.id} className={selected.has(file.id) ? 'selected-row' : undefined}>
                  {selectable && (
                    <td className="select-cell">
                      <input
                        type="checkbox"
                        aria-label={t('libraryBulk.selectFile', { name: file.filename })}
                        checked={selected.has(file.id)}
                        onChange={(event) => toggle(file, event.target.checked)}
                      />
                    </td>
                  )}
                  <td>
                    <button
                      className="file-name-link"
                      disabled={file.status !== 'ready'}
                      onClick={() => open(file)}
                    >
                      {file.filename}
                    </button>
                    <small>{file.formatForm}</small>
                    {progressFor(file)}
                  </td>
                  <td>
                    <button className="text-link version-link" onClick={() => setVersions(file)}>
                      V{file.versionNumber || 1} / {file.versionCount || 1}
                    </button>
                  </td>
                  <td>
                    <span className={`file-status ${file.status}`}>
                      {t(statusLabels[file.status] || 'account.status')}
                    </span>
                  </td>
                  <td>{(file.bytes / 1024 / 1024).toFixed(2)} MB</td>
                  <td>
                    {new Date(file.createdAt).toLocaleString(
                      i18n.resolvedLanguage || i18n.language,
                    )}
                  </td>
                  <td>
                    {new Date(file.updatedAt || file.createdAt).toLocaleString(
                      i18n.resolvedLanguage || i18n.language,
                    )}
                  </td>
                  <td>
                    <ActionsMenu
                      label={t('library.fileActions', { name: file.filename })}
                      actions={[
                        {
                          label: t('account.open'),
                          icon: 'open',
                          disabled: file.status !== 'ready' || !!pending,
                          run: () => open(file),
                        },
                        {
                          label: t('library.manageVersions'),
                          icon: 'layers',
                          run: () => setVersions(file),
                        },
                        {
                          label: t('account.download'),
                          icon: 'download',
                          disabled: !!pending || ['uploading', 'verifying'].includes(file.status),
                          run: () => setDownload(file),
                        },
                        {
                          label: t('library.rebuildFile'),
                          icon: 'rotate',
                          disabled:
                            !!pending ||
                            ['uploading', 'verifying', 'queued', 'converting'].includes(
                              file.status,
                            ),
                          run: () => void action(file, 'rebuild'),
                        },
                        {
                          label: t('account.delete'),
                          icon: 'trash',
                          danger: true,
                          disabled: !!pending,
                          run: () => setDeleting(file),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <Pagination
          page={page}
          pageSize={data.pageSize}
          total={data.total}
          totalLabel={t('account.total', { count: data.total })}
          onChange={(nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize);
              try {
                localStorage.setItem('cad-native-view.libraryPageSize', String(nextSize));
              } catch {
                /* Remembering the size is a convenience only. */
              }
            }
            setPage(nextPage);
            clearSelection();
          }}
        />
      )}
      {versions && (
        <ManageVersions
          file={versions}
          onClose={() => setVersions(null)}
          onChanged={changed}
          onOpen={(version) => {
            setVersions(null);
            open(versions, version);
          }}
        />
      )}
      {download && <DownloadDrawing file={download} onClose={() => setDownload(null)} />}
      {bulk && (
        <BulkDeleteConfirmation
          files={bulk.files}
          done={bulk.done}
          pending={bulk.pending}
          failed={bulk.failed}
          onClose={() => setBulk(null)}
          onConfirm={() => void deleteSelected()}
        />
      )}
      {deleting && (
        <DeleteConfirmation
          file={deleting}
          pending={!!pending}
          error={deleteError}
          onClose={() => {
            setDeleting(null);
            setDeleteError('');
          }}
          onConfirm={() => void action(deleting, 'delete')}
        />
      )}
      {picker && (
        <button className="text-link" onClick={() => navigate('/files')}>
          {t('account.allFiles')}
        </button>
      )}
    </div>
  );
}
