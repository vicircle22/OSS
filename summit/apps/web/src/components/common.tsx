import { STATUS_LABEL, type ContentStatus, type Progress } from '../api';

export function StatusBadge({ status, stale }: { status: ContentStatus; stale?: boolean }) {
  return (
    <span className={`badge badge-${status.toLowerCase()}`}>
      {STATUS_LABEL[status]}
      {stale ? ' · 이전 본문 기준' : ''}
    </span>
  );
}

export function ProgressBar({ progress }: { progress: Progress }) {
  if (progress.total === 0) return <span className="muted">행동 없음</span>;
  return (
    <span className="progress" aria-label={`행동 ${progress.completed}개 완료, 전체 ${progress.total}개`}>
      <span className="progress-track" aria-hidden="true">
        <span className="progress-fill" style={{ width: `${progress.percent}%` }} />
      </span>
      <span>{progress.label}</span>
    </span>
  );
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
