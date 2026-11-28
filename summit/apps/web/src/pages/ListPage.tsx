import { useEffect, useState, type FormEvent } from 'react';
import { CATEGORIES, STATUS_LABEL, type ContentListItem, type ContentStatus } from '../api';
import { formatDate, ProgressBar, StatusBadge } from '../components/common';
import { useApp, useFlag } from '../context';

const PAGE_SIZE = 20;

interface Filters {
  q: string;
  category: string;
  status: string;
  tag: string;
  page: number;
}

const EMPTY: Filters = { q: '', category: '', status: '', tag: '', page: 1 };

function InsightsPanel({ items, total }: { items: ContentListItem[]; total: number }) {
  const ready = items.filter((i) => i.status === 'READY').length;
  const actions = items.reduce((acc, i) => ({ done: acc.done + i.progress.completed, all: acc.all + i.progress.total }), { done: 0, all: 0 });
  return (
    <section className="insights" aria-label="학습 현황 (베타)">
      <h2>
        학습 현황 <span className="beta">베타</span>
      </h2>
      <dl>
        <div>
          <dt>저장한 자료</dt>
          <dd>{total}</dd>
        </div>
        <div>
          <dt>이 페이지 분석 완료</dt>
          <dd>{ready}</dd>
        </div>
        <div>
          <dt>이 페이지 행동 완료</dt>
          <dd>{actions.all === 0 ? '—' : `${actions.done}/${actions.all}`}</dd>
        </div>
      </dl>
    </section>
  );
}

export function ListPage() {
  const { api } = useApp();
  const insights = useFlag('insights_panel');
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [query, setQuery] = useState('');
  const [data, setData] = useState<{ items: ContentListItem[]; total: number } | null>(null);
  const [tags, setTags] = useState<{ name: string; count: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .listContents({ ...filters, size: PAGE_SIZE })
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setError('목록을 불러오지 못했습니다.'));
    return () => {
      cancelled = true;
    };
  }, [api, filters]);

  useEffect(() => {
    api
      .listTags()
      .then((r) => setTags(r.items))
      .catch(() => setTags([]));
  }, [api]);

  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    update({ q: query.trim() });
  };
  const filtered = filters.q !== '' || filters.category !== '' || filters.status !== '' || filters.tag !== '';
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <div className="page-head">
        <h1>내 콘텐츠</h1>
        <a className="button primary" href="#/new">
          새 콘텐츠 저장
        </a>
      </div>

      {insights?.enabled && data && <InsightsPanel items={data.items} total={data.total} />}

      <form className="filters" role="search" onSubmit={onSearch}>
        <label>
          <span className="sr-only">검색어</span>
          <input type="search" placeholder="제목·본문·요약·태그 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit">검색</button>
        <label>
          <span className="sr-only">카테고리</span>
          <select value={filters.category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">전체 카테고리</option>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">분석 상태</span>
          <select value={filters.status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">전체 상태</option>
            {(Object.keys(STATUS_LABEL) as ContentStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">태그</span>
          <select value={filters.tag} onChange={(e) => update({ tag: e.target.value })}>
            <option value="">전체 태그</option>
            {tags.map((t) => (
              <option key={t.name} value={t.name}>
                #{t.name} ({t.count})
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilters(EMPTY);
            }}
          >
            초기화
          </button>
        )}
      </form>

      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {!error && !data && <p className="muted">불러오는 중…</p>}
        {data && data.total === 0 && !filtered && (
          <div className="empty">
            <p>아직 저장한 자료가 없습니다.</p>
            <a className="button primary" href="#/new">
              첫 자료 저장하기
            </a>
          </div>
        )}
        {data && data.total === 0 && filtered && <p className="empty">조건에 맞는 자료가 없습니다. 필터를 바꾸거나 초기화해 보세요.</p>}
      </div>

      {data && data.items.length > 0 && (
        <ul className="cards">
          {data.items.map((item) => (
            <li key={item.id} className="card">
              <a href={`#/contents/${item.id}`} className="card-title">
                {item.title}
              </a>
              <div className="meta">
                <span>{item.source ?? '직접 입력'}</span>
                <span>{item.category}</span>
                <span>{formatDate(item.createdAt)}</span>
              </div>
              <div className="meta">
                <StatusBadge status={item.status} stale={item.analysisStale} />
                <ProgressBar progress={item.progress} />
              </div>
              {item.tags.length > 0 && (
                <div className="tags">
                  {item.tags.map((t) => (
                    <button key={t.name} type="button" className="tag" onClick={() => update({ tag: t.name })}>
                      #{t.name}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {data && pages > 1 && (
        <nav className="pager" aria-label="페이지">
          <button type="button" disabled={filters.page <= 1} onClick={() => update({ page: filters.page - 1 })}>
            이전
          </button>
          <span>
            {filters.page} / {pages}
          </span>
          <button type="button" disabled={filters.page >= pages} onClick={() => update({ page: filters.page + 1 })}>
            다음
          </button>
        </nav>
      )}
    </div>
  );
}
