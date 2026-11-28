import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createApi } from './api';
import { App } from './App';
import { AppProvider, getVisitorId } from './context';
import './styles.css';

const api = createApi({ baseUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8080', visitorId: getVisitorId() });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider api={api}>
      <App />
    </AppProvider>
  </StrictMode>,
);
