import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'AttendAI — HR & Attendance',
    short_name: 'AttendAI',
    description:
      'Local-first HR and attendance for Saudi SMEs: shifts, leave, payroll, contracts and Humain.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f7f6',
    theme_color: '#f6f7f6',
    dir: 'auto',
    lang: 'en',
    categories: ['business', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Dashboard',
        short_name: 'Dashboard',
        url: '/en/dashboard',
      },
      {
        name: 'Check in',
        short_name: 'Check in',
        url: '/en/home',
      },
    ],
  };
}
