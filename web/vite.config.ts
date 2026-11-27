import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // changeOrigin stays false so the API sees the browser's Host (localhost:5173),
      // which matches the Origin header its CSRF check compares against.
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
});
