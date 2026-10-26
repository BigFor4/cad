import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {
    '/cad-api': {
      target: env.CAD_CONVERTER_TARGET || 'http://127.0.0.1:8099',
      changeOrigin: true,
      ws: true,
      rewrite: (path: string) => path.replace(/^\/cad-api(?=\/|$)/, ''),
      ...(env.CAD_CONVERTER_TOKEN
        ? { headers: { Authorization: `Bearer ${env.CAD_CONVERTER_TOKEN}` } }
        : {}),
      timeout: 120_000,
      proxyTimeout: 120_000,
    },
  };
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
  };
});
