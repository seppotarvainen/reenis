import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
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
await cp(new URL('index.html', output), new URL('404.html', output));
