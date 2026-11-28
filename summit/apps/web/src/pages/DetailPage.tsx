import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, CATEGORIES, ERROR_LABEL, type ActionItem, type ContentDetail } from '../api';
import { ActionList } from '../components/ActionList';
import { formatDate, ProgressBar, StatusBadge } from '../components/common';
import { navigate, useApp, useFlag } from '../context';

const POLL_MS = 2000;

function SummarySection({ content }: { content: ContentDetail }) {
  const s = content.summary!;
  return (
    <section className="panel" aria-labelledby="summary-title">
      <h2 id="summary-title">
        AI 요약 <span className="muted small">AI가 생성한 요약입니다 · {s.provider === 'mock' ? '오프라인 모의 분석' : s.model}</span>
      </h2>
      {content.analysisStale && <p className="notice">본문이 수정되었습니다. 아래 요약은 이전 본문 기준이며, 다시 분석하면 갱신됩니다.</p>}
      <p className="headline">{s.headline}</p>
      <h3>핵심 내용</h3>
      <ul>
        {s.keyPoints.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <h3>중요한 이유 (AI 해석)</h3>
      <p>{s.importance}</p>
      {s.technologies.length > 0 && (
        <p>
          <strong>관련 기술</strong> {s.technologies.join(', ')}
        </p>
      )}
      {s.keywords.length > 0 && (
        <p>
          <strong>키워드</strong> {s.keywords.join(', ')}
        </p>
      )}
    </section>
  );
}

function ActionSection({ content, onChange }: { content: ContentDetail; onChange: (items: ActionItem[]) => void }) {
  return (
    <section className="panel" aria-labelledby="actions-title">
      <h2 id="actions-title">
        Action Items <ProgressBar progress={content.progress} />
      </h2>
      {content.actionItems.length === 0 ? (
        <p className="muted">{content.summary?.noActionReason ?? '행동 없음'}</p>
      ) : (
        <ActionList items={content.actionItems} onChange={onChange} />
      )}
    </section>
  );
}

function EditForm({ content, onSaved, onCancel }: { content: ContentDetail; onSaved: (c: ContentDetail) => void; onCancel: () => void }) {
  const { api } = useApp();
  const [form, setForm] = useState({
    title: content.title,
    category: content.category,
    sourceUrl: content.sourceUrl ?? '',
    body: content.body ?? '',
    tags: content.tags
      .filter((t) => t.origin === 'USER')
      .map((t) => t.name)
      .join(', '),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    try {
      const updated = await api.updateContent(content.id, {
        title: form.title,
        category: form.category,
        sourceUrl: form.sourceUrl.trim(),
        ...(form.body.trim() !== (content.body ?? '') ? { body: form.body } : {}),
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onSaved(updated);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.body.fieldErrors);
        setMessage(err.body.code === 'VALIDATION_FAILED' ? null : err.body.message);
      } else setMessage('저장하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  return (
    <form className="stack panel" onSubmit={onSubmit} noValidate>
      <h2>편집</h2>
      <label>
        제목
        <input value={form.title} onChange={set('title')} />
        {errors.title && <span className="field-error">{errors.title}</span>}
      </label>
      <label>
        카테고리
        <select value={form.category} onChange={set('category')}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        링크 URL
        <input value={form.sourceUrl} onChange={set('sourceUrl')} />
        {errors.sourceUrl && <span className="field-error">{errors.sourceUrl}</span>}
      </label>
      <label>
        태그 (쉼표로 구분)
        <input value={form.tags} onChange={set('tags')} />
      </label>
      <label>
        본문 <span className="muted small">본문을 바꾸면 기존 요약은 ‘이전 본문 기준’으로 표시됩니다.</span>
        <textarea rows={8} value={form.body} onChange={set('body')} />
        {errors.body && <span className="field-error">{errors.body}</span>}
      </label>
      <p role="alert" className="error">
        {message}
      </p>
      <div className="row">
        <button type="submit" className="primary">
          저장
        </button>
        <button type="button" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}

export function DetailPage({ id }: { id: string }) {
  const { api } = useApp();
  const layout = useFlag('summary_layout');
  const [content, setContent] = useState<ContentDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const viewed = useRef(false);

  const load = useCallback(async () => {
    try {
      setContent(await api.getContent(id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else setMessage('자료를 불러오지 못했습니다.');
    }
  }, [api, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const inProgress = content?.status === 'QUEUED' || content?.status === 'ANALYZING';
  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [inProgress, load]);

  useEffect(() => {
    if (content?.summary && !viewed.current) {
      viewed.current = true;
      void api.track('summary_viewed', content.id);
    }
  }, [api, content]);

  if (notFound) {
    return (
      <div className="empty">
        <p>자료를 찾을 수 없습니다. 삭제되었을 수 있습니다.</p>
        <a href="#/">목록으로</a>
      </div>
    );
  }
  if (!content) return <p className="muted">{message ?? '불러오는 중…'}</p>;

  const analyze = async () => {
    if (content.summary && !window.confirm('다시 분석하면 완료하지 않은 행동(수정한 행동 포함)은 새 제안으로 바뀝니다. 완료한 행동은 유지됩니다. 계속할까요?')) return;
    setMessage(null);
    try {
      await api.analyze(content.id);
      void api.track('analysis_requested', content.id);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.body.message : '분석을 시작하지 못했습니다.');
    }
  };

  const remove = async () => {
    if (!window.confirm('이 자료를 삭제하면 요약, 태그 연결, 행동도 함께 삭제됩니다. 삭제할까요?')) return;
    try {
      await api.deleteContent(content.id);
      navigate('/');
    } catch {
      setMessage('삭제하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  const onActionsChange = (items: ActionItem[]) => {
    const completed = items.filter((i) => i.isCompleted).length;
    setContent({
      ...content,
      actionItems: items,
      progress:
        items.length === 0
          ? { completed: 0, total: 0, percent: 0, label: '행동 없음' }
          : { completed, total: items.length, percent: Math.round((completed / items.length) * 100), label: `${completed}/${items.length}` },
    });
  };

  const actionFirst = layout?.enabled && layout.variant === 'action_first';
  const summary = content.summary ? <SummarySection key="s" content={content} /> : null;
  const actions = content.summary ? <ActionSection key="a" content={content} onChange={onActionsChange} /> : null;

  return (
    <article data-layout={actionFirst ? 'action_first' : 'classic'}>
      <a href="#/" className="small">
        ← 목록
      </a>
      <h1>{content.title}</h1>
      <div className="meta">
        {content.sourceUrl ? (
          <a href={content.sourceUrl} target="_blank" rel="noreferrer noopener">
            {content.source} 원문 열기
          </a>
        ) : (
          <span>직접 입력</span>
        )}
        <span>{content.category}</span>
        <span>{formatDate(content.createdAt)}</span>
        <StatusBadge status={content.status} stale={content.analysisStale} />
      </div>
      {content.tags.length > 0 && (
        <div className="tags">
          {content.tags.map((t) => (
            <span key={t.name} className={`tag ${t.origin === 'AI' ? 'ai' : ''}`} title={t.origin === 'AI' ? 'AI 추천 태그' : '내 태그'}>
              #{t.name}
            </span>
          ))}
        </div>
      )}

      <div className="row toolbar">
        {content.body && !inProgress && (
          <button type="button" className="primary" onClick={analyze}>
            {content.summary ? '다시 분석' : content.status === 'FAILED' ? '분석 재시도' : 'AI 분석'}
          </button>
        )}
        <button type="button" onClick={() => setEditing(true)}>
          편집
        </button>
        <button type="button" className="danger" onClick={remove}>
          삭제
        </button>
      </div>

      <div aria-live="polite">
        {message && <p className="error">{message}</p>}
        {inProgress && <p className="notice">{content.status === 'QUEUED' ? 'AI 분석 대기 중입니다…' : 'AI가 요약과 행동을 만드는 중입니다…'}</p>}
        {content.status === 'FAILED' && content.errorCode && (
          <p className="error">
            {ERROR_LABEL[content.errorCode] ?? '분석에 실패했습니다.'} 저장한 내용은 그대로 남아 있습니다.
          </p>
        )}
        {content.status === 'NEEDS_TEXT' && <p className="notice">본문이 없어 분석할 수 없습니다. 편집에서 본문을 붙여넣어 주세요.</p>}
      </div>

      {editing && (
        <EditForm
          content={content}
          onCancel={() => setEditing(false)}
          onSaved={(c) => {
            setContent(c);
            setEditing(false);
          }}
        />
      )}

      {actionFirst ? [actions, summary] : [summary, actions]}

      {content.body && (
        <details className="panel">
          <summary>원문 보기</summary>
          <p className="body-text">{content.body}</p>
        </details>
      )}
    </article>
  );
}
