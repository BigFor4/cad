import { i18n } from '../i18n';
import type { NativeJobProgress } from '../types/converter';

export function jobProgressMessage(progress: NativeJobProgress) {
  const phase = i18n.t(`jobs.phase.${progress.phase}`);
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });
  const completed = number.format(progress.completed);
  return progress.total
    ? i18n.t('jobs.progressKnown', {
        phase,
        completed,
        total: number.format(progress.total),
        percent: number.format(progress.percent ?? 0),
      })
    : i18n.t('jobs.progressUnknown', { phase, completed });
}
