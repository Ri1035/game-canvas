import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**']
    }
  },
  build: {
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('/node_modules/zustand/')
          ) {
            return 'react-vendor';
          }
          if (
            id.includes('/node_modules/@xyflow/') ||
            id.includes('/node_modules/@dagrejs/') ||
            id.includes('/node_modules/d3-')
          ) {
            return 'graph-vendor';
          }
          if (id.includes('/node_modules/prosemirror-')) {
            return 'prosemirror-vendor';
          }
          if (
            id.includes('/node_modules/@tiptap/') ||
            id.includes('/node_modules/@floating-ui/') ||
            id.includes('/node_modules/marked/')
          ) {
            return 'tiptap-vendor';
          }
          if (id.includes('/node_modules/lucide-react/')) {
            return 'icons-vendor';
          }
        }
      }
    }
  }
});
