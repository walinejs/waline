import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import vue from '@vitejs/plugin-vue';
import type ts from 'typescript-native-bridge';
import { defineConfig } from 'vite';
import { registerTS } from 'vue/compiler-sfc';

import pkg from './package.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const tsBridge = require('typescript-native-bridge') as typeof ts;

registerTS(() => tsBridge);

export default defineConfig({
  // config options
  root: path.resolve(import.meta.dirname, 'template'),
  define: {
    VERSION: JSON.stringify(pkg.version),
  },
  plugins: [
    vue({
      script: {
        fs: {
          fileExists: (file: string): boolean => existsSync(file),
          readFile: (file: string): string => readFileSync(file, 'utf-8'),
        },
      },
    }),
  ],
  envDir: import.meta.dirname,
  envPrefix: ['VITE_', 'SERVERURL'],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:9090',
        changeOrigin: true,
      },
    },
  },
});
