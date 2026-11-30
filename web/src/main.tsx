import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { wakeServer } from './lib/wake';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import './styles/raahgir.css';
import './styles/saas.css';
import './styles/lookc.css';

// Start waking the API the moment the page opens, while the family is still reading.
void wakeServer();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
