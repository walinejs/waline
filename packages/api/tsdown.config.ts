import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: ['./src/index.ts', './src/captcha.ts'],
    minify: true,
    fixedExtension: false,
    target: ['node22', 'baseline-widely-available'],
    publint: true,
  },
]);
