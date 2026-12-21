import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { applyIOSTouchGuards } from './game/iosSupport';
import './index.css';

applyIOSTouchGuards();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Ignore SW registration errors inside restricted preview sandboxes
      },
    });
  } catch {
    // ignore
  }
}

createRoot(document.getElementById('root')!).render(<App />);
