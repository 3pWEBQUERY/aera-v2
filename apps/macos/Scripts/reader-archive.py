"""Package the project's existing FM adapter without browser APIs or WebAssembly."""
import ast
import re
import sys
import zipfile
from pathlib import Path

stdlib, output = map(Path, sys.argv[1:])
reader = Path('../web/public/fm-reader')
builds = Path('../../packages/core/src/fm.ts').read_text().split('export const builds = [', 1)[1].split(']', 1)[0]
supported = re.findall(r"'([0-9.+]+)'", builds)
assert supported
adapter, worker, _ = (reader / 'read.py').read_text().partition('with fmsave.open("/input/save.fm"')
assert worker and '/input/save.fm' not in adapter
# The native entry point supplies one save. The web adapter may add optional worker settings.
extract, = [n for n in ast.parse(adapter).body if isinstance(n, ast.FunctionDef) and n.name == 'extract']
args = extract.args
assert args.args[0].arg == 'save' and len(args.args) - len(args.defaults) == 1
assert not args.posonlyargs and None not in args.kw_defaults
adapter += '''
import sys
import os
supported = %r
update = lambda _: None
def run():
    global wanted
    path, wanted = sys.argv[1:]
    try:
        if not 0 < os.stat(path).st_size <= 512 * 1024 * 1024:
            result = {"error":"size"}
        else:
            with fmsave.open(path, strict=True) as stream:
                result = extract(stream)
        text = json.dumps(result, allow_nan=False, ensure_ascii=False, separators=(',',':')).encode()
        if len(text) > 24000000:
            text = b'{"error":"size"}'
    except Exception:
        text = b'{"error":"file"}'
    sys.stdout.buffer.write(text)
''' % ','.join(supported)
with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=7) as archive:
    for file in sorted(stdlib.rglob('*.py')):
        parts = file.relative_to(stdlib).parts
        if set(parts) & {'test', 'tests', 'idlelib', 'tkinter', 'site-packages', 'venv', 'ensurepip', 'turtledemo', 'unittest', 'pydoc_data'}:
            continue
        archive.write(file, file.relative_to(stdlib))
    with zipfile.ZipFile(reader / 'runtime/fmsave.zip') as bundled:
        for info in bundled.infolist():
            if info.filename.startswith('fmsave/') and not info.is_dir():
                archive.writestr(info.filename, bundled.read(info))
    archive.writestr('ovateo_reader.py', adapter)
