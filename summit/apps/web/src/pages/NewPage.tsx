import { useState, type FormEvent } from 'react';
import { ApiError, CATEGORIES, type ApiErrorBody } from '../api';
import { navigate, useApp } from '../context';

export function NewPage() {
  const { api } = useApp();
  const [form, setForm] = useState({ sourceUrl: '', body: '', title: '', category: '미분류', tags: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.createContent({
        ...(form.sourceUrl.trim() ? { sourceUrl: form.sourceUrl.trim() } : {}),
        ...(form.body.trim() ? { body: form.body } : {}),
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
        category: form.category,
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      void api.track('content_saved', res.id);
      navigate(`/contents/${res.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.body : { code: 'NETWORK', message: '서버에 연결하지 못했습니다. 다시 시도해 주세요.', fieldErrors: {} });
    } finally {
      setSaving(false);
    }
  };

  const fe = error?.fieldErrors ?? {};
  return (
    <div>
      <h1>새 콘텐츠 저장</h1>
      <p className="notice">입력한 본문은 요약 생성을 위해 외부 AI 서비스(OpenAI)로 전달됩니다. 개인정보나 민감한 내용은 넣지 마세요.</p>
      <form className="stack" onSubmit={onSubmit} noValidate>
        <label>
          링크 URL
          <input type="url" value={form.sourceUrl} onChange={set('sourceUrl')} placeholder="https://" aria-invalid={!!fe.sourceUrl} aria-describedby="err-url" />
          {fe.sourceUrl && (
            <span id="err-url" className="field-error">
              {fe.sourceUrl}
            </span>
          )}
        </label>
        <label>
          본문
          <textarea
            rows={8}
            value={form.body}
            onChange={set('body')}
            placeholder="SNS 게시물 등 로그인이 필요한 자료는 본문을 붙여넣어 주세요. (30자 이상)"
            aria-invalid={!!fe.body}
            aria-describedby="err-body"
          />
          {fe.body && (
            <span id="err-body" className="field-error">
              {fe.body}
            </span>
          )}
        </label>
        <label>
          제목 (선택)
          <input value={form.title} onChange={set('title')} aria-invalid={!!fe.title} />
          {fe.title && <span className="field-error">{fe.title}</span>}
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
          태그 (쉼표로 구분)
          <input value={form.tags} onChange={set('tags')} placeholder="rag, agent" aria-invalid={!!fe.tags} />
          {fe.tags && <span className="field-error">{fe.tags}</span>}
        </label>
        <div role="alert">
          {error?.code === 'DUPLICATE_URL' && (
            <p className="error">
              이미 저장된 링크입니다: <a href={`#/contents/${error.existingContentId}`}>{error.existingTitle}</a>
            </p>
          )}
          {error && error.code !== 'DUPLICATE_URL' && error.code !== 'VALIDATION_FAILED' && <p className="error">{error.message}</p>}
        </div>
        <div className="row">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? '저장 중…' : '저장'}
          </button>
          <a className="button" href="#/">
            취소
          </a>
        </div>
      </form>
    </div>
  );
}
