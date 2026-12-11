import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      const isOAuthInProgress =
        window.location.search.includes('code=') ||
        window.location.search.includes('drive_oauth=callback') ||
        window.location.hash.includes('access_token=');
      if (isOAuthInProgress) return;
      reloading = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        // Cek update tiap kali user kembali membuka aplikasi di HP
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void registration.update();
          }
        });
        // Cek berkala tiap 10 menit saat tab dibiarkan terbuka
        window.setInterval(() => {
          void registration.update();
        }, 10 * 60 * 1000);
      })
      .catch(() => {
        // Abaikan jika browser memblokir Service Worker (mis. mode private/iframe)
      });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
