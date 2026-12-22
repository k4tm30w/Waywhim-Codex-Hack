import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';

const result = await build({
  entryPoints:['main.js'],
  bundle:true,
  format:'iife',
  minify:true,
  target:['safari15','chrome90'],
  write:false,
  legalComments:'inline',
});
const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
await writeFile('bundle.ts','// Generated with npm run build in world/.\nexport default '+JSON.stringify(script)+';\n');
