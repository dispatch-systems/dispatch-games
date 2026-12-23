import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { begin, keepUp } from './session.ts';
import { Caught } from './ui/Caught.tsx';
import './styles.css';

begin(import.meta.url);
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
