import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': apiTarget,
      '/hook': apiTarget,
      '/swagger': apiTarget,
      '/swagger-ui.html': apiTarget,
      '/swagger-ui.css': apiTarget,
      '/swagger-ui-bundle.js': apiTarget,
      '/swagger-ui-standalone-preset.js': apiTarget,
      '/swagger-ui-init.js': apiTarget,
      '/favicon-16x16.png': apiTarget,
      '/favicon-32x32.png': apiTarget,
      '/socket.io': {
        target: apiTarget,
        ws: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    restoreMocks: true,
  },
});
