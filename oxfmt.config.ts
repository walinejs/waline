import { defineHopeConfig } from 'oxc-config-hope/oxfmt';

export default defineHopeConfig({
  singleQuote: true,
  // Keep gh-aw generated workflows reproducible.
  ignorePatterns: ['.github/workflows/*.lock.yml'],
});
