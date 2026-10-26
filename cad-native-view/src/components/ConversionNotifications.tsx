import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n';
import { jobEvents } from '../lib/jobEvents';
import { accountRequest } from '../lib/accountClient';
import type { NativeJob } from '../types/converter';
import { Icon } from './Icon';

type Notice = { key: string; status: 'succeeded' | 'failed' };
type Pending = Record<string, number>;
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Session memory still deduplicates. */
  }
}

/** Account-scoped terminal notices survive route changes and recover tracked jobs on reconnect. */
export function ConversionNotifications({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    const pendingKey = `cad.jobs.pending.${userId}`,
      seenKey = `cad.jobs.seen.${userId}`;
    const raw = read<unknown>(pendingKey, {}),
      previous = read<unknown>(seenKey, []);
    const pending: Pending = Object.fromEntries(
      Object.entries(raw && typeof raw === 'object' ? raw : {})
        .filter(
          ([id, generation]) =>
            /^[a-f0-9]{32}$/.test(id) &&
            Number.isSafeInteger(generation) &&
            Number(generation) >= 0,
        )
        .slice(-100),
    );
    const seen = Array.isArray(previous)
      ? previous.filter((key): key is string => typeof key === 'string').slice(-200)
      : [];
    const generations: Pending = { ...pending };
    const revisions: Pending = {};
    for (const key of seen) {
      const match = /^([a-f0-9]{32}):(\d+):(succeeded|failed)$/.exec(key);
      if (match) generations[match[1]] = Math.max(generations[match[1]] ?? 0, Number(match[2]));
    }
    const controller = new AbortController();
    const accept = (id: string, generation: number, revision?: number) => {
      const previous=generations[id] ?? 0;
      if(generation<previous || generation===previous && revision!==undefined && revision<(revisions[id] ?? 0))return false;
      if(generation>previous)revisions[id]=0;
      generations[id] = generation;
      if(revision!==undefined)revisions[id]=Math.max(revisions[id] ?? 0,revision);
      return true;
    };
    const terminal = (id: string, generation: number, status: 'succeeded' | 'failed', revision?: number) => {
      if(!accept(id,generation,revision))return;
      const key = `${id}:${generation}:${status}`;
      delete pending[id];
      save(pendingKey, pending);
      if (seen.includes(key)) return;
      seen.push(key);
      if (seen.length > 200) seen.splice(0, seen.length - 200);
      save(seenKey, seen);
      if (!controller.signal.aborted) setNotices((list) => [...list, { key, status }].slice(-3));
    };
    const unsubscribe = jobEvents().subscribe((event) => {
      if (event.type === 'job.updated' && event.jobId) {
        if(!accept(event.jobId,event.generation ?? 0,event.revision))return;
        if (event.status === 'queued' || event.status === 'running') {
          pending[event.jobId] = Math.max(pending[event.jobId] ?? 0, event.generation ?? 0);
          if (Object.keys(pending).length > 100) delete pending[Object.keys(pending)[0]];
          save(pendingKey, pending);
        } else if (event.status === 'succeeded' || event.status === 'failed') {
          terminal(event.jobId, event.generation ?? 0, event.status,event.revision);
        }
      }
      if (event.type === 'ready')
        for (const id of Object.keys(pending)) {
          if (!/^[a-f0-9]{32}$/.test(id)) {
            delete pending[id];
            continue;
          }
          void accountRequest<NativeJob>('/v1/jobs/' + id, { signal: controller.signal })
            .then((job) => {
              if (job.status === 'succeeded' || job.status === 'failed')
                terminal(id, job.generation ?? 0, job.status,job.revision);
            })
            .catch(() => {});
        }
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [userId]);
  return (
    <div className="conversion-notices" aria-live="polite">
      {notices.map((notice) => (
        <div
          key={notice.key}
          className={`conversion-notice ${notice.status}`}
          role={notice.status === 'failed' ? 'alert' : 'status'}
        >
          <span>{t(`jobs.${notice.status}`)}</span>
          <button
            className="icon-button"
            aria-label={t('jobs.dismiss')}
            onClick={() => setNotices((items) => items.filter((item) => item.key !== notice.key))}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
