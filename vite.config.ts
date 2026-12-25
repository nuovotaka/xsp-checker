import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    outDir: 'dist',
  },
  server: {
    port: 5173,
    // ブラウザからのCORSを回避するプロキシ（開発時のみ）
    proxy: {
      '/api/feargreed': {
        target: 'https://production.dataviz.cnn.io',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/feargreed/, '/index/fearandgreed/graphdata'),
        headers: {
          'Referer': 'https://edition.cnn.com/markets/fear-and-greed',
          'Origin': 'https://edition.cnn.com',
        },
      },
      '/api/vix': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/vix/, '/v8/finance/chart/%5EVIX?interval=1d&range=5d'),
      },
    },
  },
})
