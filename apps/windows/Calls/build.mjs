import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const env = { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '1' };
const cache = join(homedir(), 'Library/Caches/Ovateo/build-2.1');
function install(file, url, checksum, folder, expected) {
  const archive = join(cache, file);
  const target = join(cache, folder);
  if (
    existsSync(join(target, expected)) &&
    existsSync(archive + '.ok') &&
    readFileSync(archive + '.ok', 'utf8') === checksum
  )
    return;
  mkdirSync(target, { recursive: true });
  if (!existsSync(archive)) {
    execFileSync('curl', ['--proto', '=https', '-fsSL', '--retry', '3', url, '-o', archive + '.part'], {
      stdio: 'inherit',
    });
    renameSync(archive + '.part', archive);
  }
  const bytes = readFileSync(archive);
  if (createHash('sha256').update(bytes).digest('hex') !== checksum)
    throw Error('Prüfsumme ungültig für ' + archive);
  if (file.endsWith('.zst'))
    execFileSync('tar', ['-xf', '-', '-C', target], { input: zstdDecompressSync(bytes) });
  else execFileSync('tar', ['-xf', archive, '-C', target, '--strip-components=1']);
  writeFileSync(archive + '.ok', checksum);
}

if (process.platform === 'darwin' && process.arch === 'arm64' && !env.CC) {
  install(
    'go.tgz',
    'https://go.dev/dl/go1.27.5.darwin-arm64.tar.gz',
    'fc3e42ad253316ca380b8c79650e5949a2070035240bcba14020400eef19d2b0',
    'go',
    'bin/go',
  );
  install(
    'llvm.tar.xz',
    'https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-macos-universal.tar.xz',
    'b4351e7d29b9b0a706802a29e9006b0c617e06608d8d781d521d463c783bf46c',
    'llvm',
    'bin/x86_64-w64-mingw32-gcc',
  );
  const msys = 'https://repo.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-';
  install(
    'opus.zst',
    msys + 'opus-1.6.1-2-any.pkg.tar.zst',
    'bb114bcf26225f50f874497ebfd6b8224fff2a20bda3f8ee45cd07ce5f02657b',
    '.',
    'ucrt64/lib/libopus.a',
  );
  install(
    'vpx.zst',
    msys + 'libvpx-1.17.0-1-any.pkg.tar.zst',
    '8ff6919dbb88ea26ce28d22fd81d6f0d6e200cf56a4dd81ffc2d33124fe98024',
    '.',
    'ucrt64/lib/libvpx.a',
  );
  env.PATH = [join(cache, 'go/bin'), join(cache, 'llvm/bin'), env.PATH].join(':');
  env.GOPATH = join(cache, 'gopath');
  env.CC = 'x86_64-w64-mingw32-gcc';
  env.CXX = 'x86_64-w64-mingw32-g++';
  const prefix = join(cache, 'ucrt64');
  env.CGO_CFLAGS = '"-I' + prefix + '/include"';
  env.CGO_LDFLAGS = '"-L' + prefix + '/lib" -static';
  // These are the only two codec packages used by cgo. The cross build
  // must never resolve the matching host .pc files from Homebrew.
  env.PKG_CONFIG = join(cache, 'codec-flags');
  writeFileSync(
    env.PKG_CONFIG,
    [
      '#!/bin/sh',
      'case "$1" in',
      '  --cflags) exit 0;;',
      '  --libs) echo "-lvpx -lopus -lm";;',
      '  *) exit 1;;',
      'esac',
    ].join('\n') + '\n',
    { mode: 0o755 },
  );
}
mkdirSync('../App/obj', { recursive: true });
const target = resolve('../App/obj/CallEngine.exe');
execFileSync(
  'go',
  [
    'build',
    '-mod=readonly',
    '-buildvcs=false',
    '-trimpath',
    '-ldflags',
    '-s -w -extldflags "-static -lwinpthread"',
    '-o',
    target,
    '.',
  ],
  { env, stdio: 'inherit' },
);
const bytes = readFileSync(target);
if (bytes.readUInt16LE(bytes.readUInt32LE(60) + 4) !== 0x8664)
  throw Error('Gesprächskomponente muss Windows x64 verwenden.');
