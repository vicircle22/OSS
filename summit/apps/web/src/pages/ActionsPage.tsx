import { useEffect, useState } from 'react';
import type { ActionItem } from '../api';
import { ActionList } from '../components/ActionList';
import { useApp } from '../context';

type Filter = 'open' | 'done' | 'all';

export function ActionsPage() {
  const { api } = useApp();
  const [filter, setFilter] = useState<Filter>('open');
  const [items, setItems] = useState<ActionItem[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setItems(null);
    setError(false);
    api
      .listActions(filter === 'all' ? undefined : filter === 'done')
      .then((r) => setItems(r.items))
      .catch(() => setError(true));
  }, [api, filter]);

  return (
    <div>
      <h1>전체 Action Items</h1>
      <div className="row" role="group" aria-label="완료 여부 필터">
        {(
          [
            ['open', '미완료'],
            ['done', '완료'],
            ['all', '전체'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} className={filter === key ? 'primary' : ''} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {error && <p className="error">행동 목록을 불러오지 못했습니다.</p>}
        {!error && !items && <p className="muted">불러오는 중…</p>}
        {items && items.length === 0 && <p className="empty">표시할 행동이 없습니다.</p>}
      </div>
      {items && items.length > 0 && <ActionList items={items} showSource onChange={setItems} />}
    </div>
  );
}
