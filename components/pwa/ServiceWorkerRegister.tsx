'use client';

import { useEffect } from 'react';

/**
 * Registers the PWA service worker in production builds only.
 *
 * Dev keeps the normal hot-reload behaviour and never serves a
 * cached page from a stale worker.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.error('service_worker_registration_failed', error);
      });
    };

    if (document.readyState === 'complete') {
      register();
      return;
    }
    window.addEventListener('load', register);
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
