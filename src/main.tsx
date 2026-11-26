import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installPaper } from './ui/page/paperTexture';
import { installTheme } from './ui/theme/installTheme';
import './ui/kit/haunted.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element not found');

installTheme();
installPaper();

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
