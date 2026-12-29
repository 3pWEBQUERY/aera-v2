import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const windows = process.platform === 'win32';
const nsis = join(process.env['ProgramFiles(x86)'] ?? '', 'NSIS', 'makensis.exe');
const compiler = process.env.MAKENSIS || (windows && existsSync(nsis) ? nsis : 'makensis');
const run = (tool, args) => execFileSync(tool, args, { stdio: 'inherit' });

run('dotnet', ['build', 'Tests', '-c', 'Release', '--nologo']);
run(process.execPath, ['--import', 'tsx', 'Tests/Interop.mts']);
run(process.execPath, ['Calls/build.mjs']);
run('dotnet', ['build', 'App', '-c', 'Release', '--nologo']);
mkdirSync('dist', { recursive: true });
copyFileSync('App/bin/Release/net48/Ovateo.exe', 'dist/Ovateo.exe');
const flag = windows ? '/' : '-';
run(compiler, [flag + 'WX', flag + 'V2', 'Installer.nsi']);

const checksums = ['Ovateo.exe', 'Ovateo-Setup.exe'].map((name) => {
  const bytes = readFileSync(join('dist', name));
  if (bytes.toString('ascii', 0, 2) !== 'MZ' || bytes.readUInt32LE(bytes.readUInt32LE(60)) !== 0x4550)
    throw Error(`Keine Windows-Anwendung: ${name}`);
  return createHash('sha256').update(bytes).digest('hex') + '  ' + name;
});
writeFileSync('dist/SHA256SUMS', checksums.join('\n') + '\n');
console.log(checksums.join('\n'));
