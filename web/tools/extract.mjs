// Regenerates web/world.js and web/posters from the app's world bundle. Run: node web/tools/extract.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../', import.meta.url);
const web = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('world/bundle.ts', root), 'utf8');
const body = bundle.slice(bundle.indexOf('export default ') + 15).trim().replace(/;$/, '');
writeFileSync(new URL('world.js', web), '// Generated from world/bundle.ts by web/tools/extract.mjs. Do not edit.\n' + JSON.parse(body));
const posters = readFileSync(new URL('world/posters.ts', root), 'utf8');
mkdirSync(new URL('posters/', web), { recursive: true });
for (const [, name, b64] of posters.matchAll(/export const (\w+) = "data:image\/jpeg;base64,([^"]+)"/g))
  writeFileSync(new URL(`posters/${name}.jpg`, web), Buffer.from(b64, 'base64'));
