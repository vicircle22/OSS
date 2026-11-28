import { useEffect } from 'react';
import { useApp, useRoute } from './context';
import { ActionsPage } from './pages/ActionsPage';
import { DetailPage } from './pages/DetailPage';
import { ListPage } from './pages/ListPage';
import { NewPage } from './pages/NewPage';

export function App() {
  const route = useRoute();
  const { api } = useApp();

  useEffect(() => {
    void api.track('page_view');
  }, [api, route.name]);

  return (
    <>
      <a className="skip" href="#main">
        본문으로 건너뛰기
      </a>
      <header className="topbar">
        <a href="#/" className="brand">
          AI SUMMIT
        </a>
        <nav aria-label="주요 메뉴">
          <a href="#/" aria-current={route.name === 'list' ? 'page' : undefined}>
            내 콘텐츠
          </a>
          <a href="#/new" aria-current={route.name === 'new' ? 'page' : undefined}>
            저장
          </a>
          <a href="#/actions" aria-current={route.name === 'actions' ? 'page' : undefined}>
            행동
          </a>
        </nav>
      </header>
      <main id="main" className="container">
        {route.name === 'list' && <ListPage />}
        {route.name === 'new' && <NewPage />}
        {route.name === 'actions' && <ActionsPage />}
        {route.name === 'detail' && <DetailPage key={route.id} id={route.id} />}
      </main>
    </>
  );
}
