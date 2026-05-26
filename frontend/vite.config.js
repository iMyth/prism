import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      // RegExp 避免 /api 前缀匹配到前端路由 /apis
      '/api/': 'http://localhost:3000',
      '/v1/': 'http://localhost:3000',
    },
  },
});
