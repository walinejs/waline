import { defineConfig } from 'vitest/config';

import clientConfig from './packages/client/vite.config.js';

export default defineConfig({
  plugins: clientConfig.plugins,
  test: {
    setupFiles: './scripts/thinkjs-mock.js',
  },
});
