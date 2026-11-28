import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Api, FlagEvaluation } from './api';

const VISITOR_KEY = 'ai-summit-visitor';

/** Anonymous, stable visitor ID used for sticky A/B assignment. */
export function getVisitorId(storage: Storage = localStorage): string {
  const existing = storage.getItem(VISITOR_KEY);
  if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  storage.setItem(VISITOR_KEY, id);
  return id;
}

interface AppContextValue {
  api: Api;
  flags: Record<string, FlagEvaluation>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ api, children }: { api: Api; children: ReactNode }) {
  const [flags, setFlags] = useState<Record<string, FlagEvaluation>>({});
  useEffect(() => {
    api
      .flags()
      .then((r) => setFlags(r.flags))
      .catch(() => setFlags({}));
  }, [api]);
  return <AppContext.Provider value={{ api, flags }}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useFlag(key: string): FlagEvaluation | undefined {
  return useApp().flags[key];
}

/** Minimal hash router: #/, #/new, #/actions, #/contents/:id */
export type Route = { name: 'list' } | { name: 'new' } | { name: 'actions' } | { name: 'detail'; id: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const detail = /^\/contents\/([0-9a-f-]{36})$/i.exec(path);
  if (detail) return { name: 'detail', id: detail[1]! };
  if (path === '/new') return { name: 'new' };
  if (path === '/actions') return { name: 'actions' };
  return { name: 'list' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(path: string): void {
  window.location.hash = path;
}
