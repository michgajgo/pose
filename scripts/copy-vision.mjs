import { cp, mkdir } from 'node:fs/promises'

const wasm = new URL('../public/vision/', import.meta.url)
await mkdir(wasm, { recursive: true })
await cp(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), wasm, { recursive: true })
