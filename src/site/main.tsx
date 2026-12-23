import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { keep, recall } from './kept.ts';
import { begin, keepUp } from './session.ts';
import { Caught } from './ui/Caught.tsx';
import './styles.css';

// A page open since before the site last changed asks for parts it no longer has. Loaded again it
// has the new ones, and if not, it says so.
addEventListener('vite:preloadError', (event) => {
  if (Date.now() - (recall<number>('reloaded') ?? 0) < 60_000) return;
  keep('reloaded', Date.now());
  event.preventDefault();
  location.reload();
});

begin();
keepUp();
// What isn't loaded yet is waited for without a `Suspense`, which would keep the page blank for
// 300 ms, however soon it came.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Caught>
      <App />
    </Caught>
  </StrictMode>,
);
