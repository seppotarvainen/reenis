import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

const root = new URL('../', import.meta.url);
const source = new URL('dist/', root);
const output = new URL('site-build/', root);

let local = {};
try {
  local = parseEnv(await readFile(new URL('.env.local', root), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const setting = name => (process.env[name] ?? local[name] ?? '').trim();
const googleConfig = {
  clientId: setting('REENIS_GOOGLE_CLIENT_ID'),
  apiKey: setting('REENIS_GOOGLE_PICKER_API_KEY'),
  projectNumber: setting('REENIS_GOOGLE_PROJECT_NUMBER')
};

await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
await writeFile(new URL('config.mjs', output), 'export const googleConfig = ' + JSON.stringify(googleConfig) + ';\n');

// Give the entire module graph one revision so a browser cannot mix cached
// modules from different builds when it loads a new copy of the HTML.
const files = (await readdir(source)).filter(name => /\.(?:mjs|css)$/.test(name)).sort();
const assets = (await readdir(source)).filter(name => /\.(?:webmanifest|png)$/.test(name)).sort();
const contents = await Promise.all(files.map(name => readFile(new URL(name, output), 'utf8')));
const [template, worker] = await Promise.all(['index.html', 'sw.js'].map(name => readFile(new URL(name, source), 'utf8')));
const hash = createHash('sha256').update(template).update(worker);
for (const asset of assets) hash.update(asset).update(await readFile(new URL(asset, source)));
for (const [index, name] of files.entries()) hash.update(name + '\0' + contents[index] + '\0');
const revision = '?v=' + hash.digest('hex').slice(0, 16);
await Promise.all(files.map((name, index) => {
  if (!name.endsWith('.mjs') || name === 'config.mjs') return;
  const code = contents[index].replace(/(\bfrom ['"]\.\/[^'"\r\n]+\.mjs)(['"])/g, '$1' + revision + '$2');
  return writeFile(new URL(name, output), code);
}));
const html = template
  .replace(/(\b(?:href|src)="\.\/(?:style\.css|app\.mjs))"/g, '$1' + revision + '"');
await Promise.all(['index.html', '404.html'].map(name => writeFile(new URL(name, output), html)));

const manifest = { version: revision, files: [...files.map(name => name + revision), ...assets] };
await writeFile(new URL('sw.js', output), worker.replace('/* build */ null', JSON.stringify(manifest)));
