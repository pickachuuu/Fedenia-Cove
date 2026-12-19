import demoCheckout from './demo-checkout.mjs';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  outDir: '../../dist',
  server: { port: 4321 },
  devToolbar: { enabled: false },
  integrations: [react()],
  vite: {
    // A build must not replace the running dev server's React JSX runtime.
    cacheDir: process.env.NODE_ENV === 'production' ? 'node_modules/.vite-build' : 'node_modules/.vite',
    plugins: [tailwindcss(), demoCheckout()],
    optimizeDeps: {
      include: ['clsx', 'gsap', 'gsap/ScrollTrigger', 'tailwind-merge'],
    },
  },
});
