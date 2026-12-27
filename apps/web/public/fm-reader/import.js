// A disposable dedicated worker per file. It never posts an exception, a path or file bytes.
self.onmessage = async ({ data: { file, builds, wanted, seasonDetails = [] } }) => {
  const stage = (progress) => self.postMessage({ progress });
  let phase = 'file';
  try {
    if (!file.size || file.size > 512 * 1024 * 1024) throw Error();
    stage(5);
    if (file.name.toLowerCase().endsWith('.json')) {
      if (file.size > 4 * 1024 * 1024) throw Error();
      const packet = JSON.parse(await file.text());
      if (typeof packet?.build === 'string' && !builds.includes(packet.build)) {
        self.postMessage({ error: 'build' });
        return;
      }
      self.postMessage({ packet });
      return;
    }
    if (!file.name.toLowerCase().endsWith('.fm')) throw Error();
    phase = 'runtime';
    const root = new URL('./runtime/', self.location.href).href;
    const { loadPyodide } = await import(root + 'pyodide.mjs');
    const [py, source, archive] = await Promise.all([
      loadPyodide({ indexURL: root, stdout: () => {}, stderr: () => {} }),
      fetch('/fm-reader/read.py').then((r) => r.text()),
      fetch(root + 'fmsave.zip').then((r) => r.arrayBuffer()),
    ]);
    stage(24);
    py.unpackArchive(archive, 'zip', { extractDir: '/home/pyodide' });
    py.globals.set('supported', builds.join(','));
    py.globals.set('season_fields', seasonDetails.join(','));
    py.globals.set('update', stage);
    py.globals.set('wanted', wanted || '');
    py.runPython('import fmsave');
    phase = 'file';
    py.FS.mkdir('/input');
    py.FS.mount(py.FS.filesystems.WORKERFS, { blobs: [{ name: 'save.fm', data: file }] }, '/input');
    const output = JSON.parse(py.runPython(source));
    if (output.error) self.postMessage({ error: output.error });
    else self.postMessage(output);
  } catch {
    self.postMessage({ error: phase });
  }
};
