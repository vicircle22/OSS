import { useState } from 'react';
import type { ActionItem } from '../api';
import { useApp } from '../context';

interface Props {
  items: ActionItem[];
  showSource?: boolean;
  onChange: (items: ActionItem[]) => void;
}

/** Shared by detail and action board so completion state is identical everywhere (PRD F-04). */
export function ActionList({ items, showSource, onChange }: Props) {
  const { api } = useApp();
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; description: string } | null>(null);

  const replace = (updated: ActionItem) => onChange(items.map((i) => (i.id === updated.id ? updated : i)));

  const toggle = async (item: ActionItem) => {
    const next = !item.isCompleted;
    setMessage(null);
    replace({ ...item, isCompleted: next });
    try {
      replace(await api.updateAction(item.id, { isCompleted: next }));
      void api.track(next ? 'action_completed' : 'action_uncompleted', item.contentId);
    } catch {
      replace(item);
      setMessage('완료 상태를 저장하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      replace(await api.updateAction(editing.id, { title: editing.title, description: editing.description }));
      setEditing(null);
    } catch {
      setMessage('행동을 수정하지 못했습니다. 제목과 설명을 확인해 주세요.');
    }
  };

  const remove = async (item: ActionItem) => {
    if (!window.confirm(`'${item.title}' 행동을 삭제할까요?`)) return;
    try {
      await api.deleteAction(item.id);
      onChange(items.filter((i) => i.id !== item.id));
    } catch {
      setMessage('행동을 삭제하지 못했습니다.');
    }
  };

  return (
    <div>
      <p aria-live="polite" className="error">
        {message}
      </p>
      <ul className="actions">
        {items.map((item) =>
          editing?.id === item.id ? (
            <li key={item.id} className="action editing">
              <label>
                행동 제목
                <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              </label>
              <label>
                설명
                <textarea rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </label>
              <div className="row">
                <button type="button" className="primary" onClick={saveEdit}>
                  저장
                </button>
                <button type="button" onClick={() => setEditing(null)}>
                  취소
                </button>
              </div>
            </li>
          ) : (
            <li key={item.id} className={`action${item.isCompleted ? ' done' : ''}`}>
              <label className="check">
                <input type="checkbox" checked={item.isCompleted} onChange={() => toggle(item)} />
                <span>
                  <strong>{item.title}</strong>
                  <span className="muted">{item.description}</span>
                </span>
              </label>
              {showSource && item.contentTitle && (
                <a className="muted small" href={`#/contents/${item.contentId}`}>
                  출처: {item.contentTitle}
                </a>
              )}
              {item.referenceUrl && (
                <a className="small" href={item.referenceUrl} target="_blank" rel="noreferrer noopener">
                  참고 링크
                </a>
              )}
              <div className="row small">
                <button type="button" className="link" onClick={() => setEditing({ id: item.id, title: item.title, description: item.description })}>
                  수정
                </button>
                <button type="button" className="link danger" onClick={() => remove(item)}>
                  삭제
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
