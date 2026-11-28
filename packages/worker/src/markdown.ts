import { fullEmoji } from '@mdit/plugin-emoji';
import { katex } from '@mdit/plugin-katex';
import type { MarkdownItKatexOptions } from '@mdit/plugin-katex';
import { spoiler } from '@mdit/plugin-spoiler';
import { sub } from '@mdit/plugin-sub';
import { sup } from '@mdit/plugin-sup';
import MarkdownIt from 'markdown-it/browser';
import type { MarkdownItOptions } from 'markdown-it/browser';

import prism from './prism.js';
/* oxlint-disable import/no-unassigned-import -- Prism components register their grammars by side effect. */
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-c.js';
import 'prismjs/components/prism-cpp.js';
import 'prismjs/components/prism-java.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-python.js';
import 'prismjs/components/prism-sql.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-yaml.js';

/* oxlint-enable import/no-unassigned-import */
import type { WalineWorkerBindings } from './types.js';

const enabled = (value?: string): boolean => !['false', '0'].includes(value?.toLowerCase() ?? '');

const highlight = (code: string, language: string): string => {
  if (!Object.hasOwn(prism.languages, language)) return '';
  const grammar = prism.languages[language];

  return typeof grammar === 'object' ? prism.highlight(code, grammar, language) : '';
};

interface MarkdownService {
  render: (value: string) => string;
}

const parsers = new WeakMap<WalineWorkerBindings, MarkdownService>();

export const createMarkdownService = (bindings: WalineWorkerBindings): MarkdownService => {
  const cached = parsers.get(bindings);
  if (cached) return cached;

  const options = bindings.MARKDOWN_CONFIG
    ? (JSON.parse(bindings.MARKDOWN_CONFIG) as MarkdownItOptions)
    : {};
  const parser = new MarkdownIt({
    breaks: true,
    linkify: true,
    typographer: true,
    ...options,
    html: false,
    highlight: enabled(bindings.MARKDOWN_HIGHLIGHT) ? highlight : undefined,
  });

  if (enabled(bindings.MARKDOWN_EMOJI)) parser.use(fullEmoji);
  if (enabled(bindings.MARKDOWN_SUB)) parser.use(sub);
  if (enabled(bindings.MARKDOWN_SUP)) parser.use(sup);
  parser.use(spoiler);
  if (enabled(bindings.MARKDOWN_TEX)) {
    const katexOptions = bindings.MARKDOWN_KATEX
      ? (JSON.parse(bindings.MARKDOWN_KATEX) as MarkdownItKatexOptions)
      : {};

    parser.use(katex, { output: 'mathml', ...katexOptions, trust: false });
  }

  const service: MarkdownService = { render: (value) => parser.render(value ?? '') };
  parsers.set(bindings, service);

  return service;
};
