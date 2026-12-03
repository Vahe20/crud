import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { defineConfig } from 'vite';

const proxy = { '/api': process.env.CRUD_API_TARGET ?? 'http://127.0.0.1:3000' };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
});
