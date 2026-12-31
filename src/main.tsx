import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyThemeToDocument, loadSettings } from './services/settingsStore';
import './index.css';

// Apply saved theme immediately before first paint to prevent flash
applyThemeToDocument(loadSettings().theme);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
