import React from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import App from './App';
import { openStore, StoreBlocked } from './storage';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró el elemento raíz de Órbita');

const view = createRoot(root);
openStore().then(
  store => view.render(<React.StrictMode><App store={store}/></React.StrictMode>),
  error => view.render(<main className="telefono"><section className="foco"><div className="premio">
    <div className="pregunta">{error instanceof StoreBlocked ? 'Órbita ya está abierta' : 'No se han podido abrir tus datos'}</div>
    <p className="muted">{error instanceof StoreBlocked ? 'Solo puede usar los datos una pestaña a la vez. Cierra la otra y vuelve a intentarlo. No se ha perdido nada.' : String(error?.message || error)}</p>
    <button className="btn" onClick={() => location.reload()}>Volver a intentarlo</button>
  </div></section></main>),
);

if (Capacitor.isNativePlatform()) {
  // Capacitor already ships the complete app locally. A stale service worker can
  // otherwise keep serving an older index.html after Android Studio reinstalls it.
  void navigator.serviceWorker?.getRegistrations().then(registrations =>
    Promise.all(registrations.map(registration => registration.unregister())),
  );
  void caches?.keys().then(keys =>
    Promise.all(keys.filter(key => /^(orbita|perdura)-shell-/.test(key)).map(key => caches.delete(key))),
  );
} else if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('/service-worker.js').catch(() => undefined);
}
