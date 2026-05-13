import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// Removed vite-plugin-singlefile so xlsx/jspdf/recharts can code-split.
// Dist now emits index.html + assets/*.js + assets/*.css, which lets the
// browser fetch a tiny HTML first and defer heavy export libs until the
// user actually clicks "Excel" or "PDF". See Phase 0.6c in the plan.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: { outDir: 'dist', target: 'esnext' },
})
