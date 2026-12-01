import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installBookPaperImage } from './book/bookPaper';
import { installTheme } from './ui/theme/installTheme';
import { installGroundFog } from './world/installGroundFog';
import './ui/kit/haunted.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element not found');

installTheme();
installBookPaperImage();
// Before the first material is compiled: the ground mist lives in the fog of every material.
installGroundFog();

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
