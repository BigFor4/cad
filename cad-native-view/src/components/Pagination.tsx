import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from '../i18n';
import { PAGE_SIZES, paginationItems } from '../lib/pagination';

export function Pagination({
  page,
  pageSize,
  total,
  totalLabel,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  totalLabel: string;
  onChange: (page: number, pageSize: number) => void;
}) {
  const { t } = useTranslation();
  const [jump, setJump] = useState('');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const go = (target: number) => {
    const next = Math.min(pages, Math.max(1, Math.round(target)));
    if (next !== page) onChange(next, pageSize);
  };
  const submitJump = () => {
    const value = Number(jump);
    if (jump.trim() && Number.isFinite(value)) go(value);
    setJump('');
  };
  const onJumpKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') submitJump();
  };
  return (
    <nav className="library-pagination" aria-label={t('pagination.label')}>
      <span className="pagination-total">{totalLabel}</span>
      <button
        type="button"
        className="pagination-item pagination-arrow"
        disabled={page <= 1}
        aria-label={t('pagination.previous')}
        title={t('pagination.previous')}
        onClick={() => go(page - 1)}
      >
        ‹
      </button>
      {paginationItems(page, pages).map((item) =>
        typeof item === 'number' ? (
          <button
            key={item}
            type="button"
            className={`pagination-item${item === page ? ' active' : ''}`}
            aria-current={item === page ? 'page' : undefined}
            aria-label={t('pagination.page', { page: item })}
            onClick={() => go(item)}
          >
            {item}
          </button>
        ) : (
          <button
            key={item}
            type="button"
            className="pagination-item pagination-jump"
            data-direction={item === 'jump-previous' ? 'previous' : 'next'}
            aria-label={t(
              item === 'jump-previous' ? 'pagination.jumpPrevious' : 'pagination.jumpNext',
            )}
            title={t(item === 'jump-previous' ? 'pagination.jumpPrevious' : 'pagination.jumpNext')}
            onClick={() => go(item === 'jump-previous' ? page - 5 : page + 5)}
          >
            <span aria-hidden="true">•••</span>
          </button>
        ),
      )}
      <button
        type="button"
        className="pagination-item pagination-arrow"
        disabled={page >= pages}
        aria-label={t('pagination.next')}
        title={t('pagination.next')}
        onClick={() => go(page + 1)}
      >
        ›
      </button>
      <select
        className="pagination-size"
        aria-label={t('pagination.pageSize')}
        value={pageSize}
        onChange={(event) => {
          const size = Number(event.target.value);
          // Keep the first visible row on screen when the page size changes.
          onChange(Math.floor(((page - 1) * pageSize) / size) + 1, size);
        }}
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {t('pagination.perPage', { count: size })}
          </option>
        ))}
      </select>
      <label className="pagination-jumper">
        <span>{t('pagination.goTo')}</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={pages}
          value={jump}
          aria-label={t('pagination.goToPage')}
          onChange={(event) => setJump(event.target.value)}
          onKeyDown={onJumpKey}
          onBlur={submitJump}
        />
        <span>{t('pagination.pageSuffix')}</span>
      </label>
    </nav>
  );
}
