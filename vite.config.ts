import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig({
  plugins: [react(), cloudflare({ viteEnvironment: { name: 'worker' } })],
  server: {
    allowedHosts: ['5173-infy7eimdndkw5nbd3ej9-79c7f2d5.us5.manus.computer'],
  },
});
