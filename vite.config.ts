import { defineConfig } from 'vite'

const previewHost = process.env.CODEX_PREVIEW_HOST

export default defineConfig({
  server: { allowedHosts: previewHost ? [previewHost] : [] },
  preview: { allowedHosts: previewHost ? [previewHost] : [] },
})
