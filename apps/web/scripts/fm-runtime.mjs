import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Self-host all code. No external requests while a reader has a file open.
const dir = fileURLToPath(new URL('../public/fm-reader/runtime/', import.meta.url));
await mkdir(dir, { recursive: true });
await copyFile(
  new URL('../../../packages/core/src/fm-stadiums.json', import.meta.url),
  join(dir, 'fm-stadiums.json'),
);
for (const name of [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'pyodide-lock.json',
  'python_stdlib.zip',
]) {
  await copyFile(new URL('../node_modules/pyodide/' + name, import.meta.url), join(dir, name));
}
const url =
  'https://files.pythonhosted.org/packages/76/fe/cb65d30020612453408b13987c7a8df52bf2b54f6987c2dfbf2b3f8d87d9/fmsave-0.25.0-py3-none-any.whl';
const hash = '06ef083a3e6ffef252d0da80ea730db837c6c2a452a9d22dffcaf71b629c3457';
const ok = (bytes) => createHash('sha256').update(bytes).digest('hex') === hash;
const wheel = join(dir, 'fmsave.zip');
if (!(await readFile(wheel).then(ok, () => false))) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok || !ok(bytes)) throw Error('fmsave integrity');
  await writeFile(wheel, bytes);
}
