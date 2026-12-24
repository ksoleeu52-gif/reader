import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App.tsx';
import { loadSettings } from './lib/settings.ts';
import { registerServiceWorker } from './lib/sw.ts';
import { toast } from './ui/kit.tsx';

const root = createRoot(document.getElementById('root')!);
loadSettings()
  .then(() => root.render(<App />))
  .catch((e) => {
    document.getElementById('root')!.textContent = 'Reader needs browser storage, which is blocked here. Turn off private browsing and reload. (' + e + ')';
  });
registerServiceWorker((apply) => toast({ text: 'A new version is ready.', action: { label: 'Update', run: apply }, sticky: true })).catch(() => {});
