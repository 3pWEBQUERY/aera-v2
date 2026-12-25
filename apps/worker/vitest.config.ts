import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Auf dem Mac braucht Sharp für die mitgelieferte Schrift einen eigenen Fontconfig-Pfad.
    env:
      process.platform === 'darwin' && !process.env.FONTCONFIG_FILE
        ? { FONTCONFIG_FILE: fileURLToPath(new URL('./test/fonts.conf', import.meta.url)) }
        : {},
  },
});
