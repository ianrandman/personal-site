import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE_PATH || (mode === 'development' ? '/v2/' : '/');
  return {
    base,
    publicDir: '../public',
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      hmr: {
        clientPort: 3000,
      },
    },
  };
});
