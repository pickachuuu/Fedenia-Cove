import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import demoCheckout from './demo-checkout.mjs';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

const config = loadEnv(process.env.NODE_ENV || 'development', fileURLToPath(new URL('.', import.meta.url)), ['env', 'ENV', 'VERCEL_ENV']);
const bookingClosed = [config.env, config.ENV, config.VERCEL_ENV]
  .some(value => ['prod', 'production'].includes(value?.trim().toLowerCase()));

export default defineConfig({
  outDir: '../../dist',
  server: { port: 4321 },
  devToolbar: { enabled: false },
  integrations: [react()],
  vite: {
    // A build must not replace the running dev server's React JSX runtime.
    cacheDir: process.env.NODE_ENV === 'production' ? 'node_modules/.vite-build' : 'node_modules/.vite',
    define: { 'import.meta.env.BOOKING_CLOSED': JSON.stringify(bookingClosed) },
    plugins: [tailwindcss(), !bookingClosed && demoCheckout()],
    optimizeDeps: {
      include: ['clsx', 'gsap', 'gsap/ScrollTrigger', 'tailwind-merge'],
    },
  },
});
