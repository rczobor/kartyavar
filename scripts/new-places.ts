// Prints the places still marked "new", one per line as id, name and address separated by
// tabs. The weekly refresh turns each line into a reminder issue.
import { readFile } from 'node:fs/promises'
import type { Place } from '../src/place.ts'

// Our own generated file, so its shape is trusted.
const places: Place[] = JSON.parse(await readFile(new URL('../src/data/places.json', import.meta.url), 'utf8'))
for (const { id, name, address, status } of places) {
  if (status === 'new') console.log([id, name, address ?? ''].join('\t'))
}
