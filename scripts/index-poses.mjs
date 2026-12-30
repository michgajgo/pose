import { access, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../public/', import.meta.url)
const index = JSON.parse(await readFile(new URL('./photo-landmarks.json', import.meta.url), 'utf8'))
const sources = JSON.parse(await readFile(new URL('./photo-sources.json', import.meta.url), 'utf8'))
if (index.length < 30 || sources.length !== index.length) throw new Error('Check the photo index.')
for (const [i, entry] of index.entries()) {
  if (!entry.page || !entry.credit || entry.landmarks.length !== 33 || sources[i].id !== entry.id) {
    throw new Error('Check photo metadata and landmarks for ' + entry.id)
  }
  await access(new URL(entry.src, output))
}
await writeFile(new URL('pose-index.json', output), JSON.stringify(index))
console.log('Indexed ' + index.length + ' Wikimedia Commons photographs.')
