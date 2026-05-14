import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      }
    }
  },

  build: {
    outDir: 'dist',
    emptyOutDir: true,

    // ── Chunk splitting (function form required by Vite 8) ───────
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor';
          }
          if (id.includes('node_modules/react-router')) {
            return 'router';
          }
        },
      },
    },

    // ── Minification (default — works with all Vite 8.x) ─────────
    minify: true,
    cssMinify: true,
    sourcemap: false,

    chunkSizeWarningLimit: 600,
    assetsInlineLimit: 4096,
  },
})
