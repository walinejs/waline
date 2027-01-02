import { build } from 'vite';

for (const [entry, name] of Object.entries({
  formatting: 'WalineFormatting',
  panel: 'WalinePanel',
})) {
  await build({
    build: {
      emptyOutDir: entry === 'formatting',
      lib: {
        entry: `${entry}.mts`,
        name,
        formats: ['es', 'umd'],
        fileName: (format) => (format === 'es' ? `${entry}.js` : `${entry}.umd.js`),
        cssFileName: entry,
      },
    },
  });
}
