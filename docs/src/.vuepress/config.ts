/* oxlint-disable unicorn/prefer-module, import/no-nodejs-modules */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import { viteBundler } from '@vuepress/bundler-vite';
import { defineUserConfig } from 'vuepress';
import { path } from 'vuepress/utils';

import theme from './theme.js';

const configRequire = createRequire(path.resolve(__dirname, 'config.ts'));
const bundlerRequire = createRequire(configRequire.resolve('@vuepress/bundler-vite'));

export default defineUserConfig({
  head: [['link', { rel: 'manifest', href: '/manifest.webmanifest' }]],

  locales: {
    '/': {
      lang: 'zh-CN',
      title: 'Waline',
      description: '一款简洁、安全的评论系统。',
    },
    '/en/': {
      lang: 'en-US',
      title: 'Waline',
      description: 'A Simple, Safe Comment System.',
    },
    '/de/': {
      lang: 'de-DE',
      title: 'Waline',
      description: 'Ein einfaches, sicheres Kommentarsystem.',
    },
    '/es/': {
      lang: 'es-ES',
      title: 'Waline',
      description: 'Un sistema de comentarios simple y seguro.',
    },
    '/jp/': {
      lang: 'ja-JP',
      title: 'Waline',
      description: 'シンプルで安全なコメントシステム。',
    },
    '/fr/': {
      lang: 'fr-FR',
      title: 'Waline',
      description: 'Un système de commentaires simple et sûr.',
    },
    '/it/': {
      lang: 'it',
      title: 'Waline',
      description: 'Un sistema di commenti semplice e sicuro.',
    },
    '/pt-BR/': {
      lang: 'pt-BR',
      title: 'Waline',
      description: 'Um sistema de comentários simples e seguro.',
    },
    '/ru/': {
      lang: 'ru-RU',
      title: 'Waline',
      description: 'Простая и безопасная система комментариев.',
    },
    '/vi-VN/': {
      lang: 'vi-VN',
      title: 'Waline',
      description: 'Một hệ thống bình luận đơn giản và an toàn.',
    },
    '/id/': {
      lang: 'id-ID',
      title: 'Waline',
      description: 'Sistem komentar yang sederhana dan aman.',
    },
    '/zh-TW/': {
      lang: 'zh-TW',
      title: 'Waline',
      description: '一款簡潔、安全的評論系統。',
    },
    '/ko-KR/': {
      lang: 'ko-KR',
      title: 'Waline',
      description: '간단하고 안전한 댓글 시스템.',
    },
  },

  bundler: viteBundler({
    viteOptions: {
      plugins: [
        {
          name: 'waline:reuse-vue-in-docs-ssr',
          enforce: 'pre',
          resolveId(source, _importer, { ssr }): { id: string; external: true } | null {
            // Render with the same external Vue runtime as VuePress's Node renderer.
            if (ssr && (source === 'vue' || source === 'vue/server-renderer')) {
              return { id: pathToFileURL(bundlerRequire.resolve(source)).href, external: true };
            }

            return null;
          },
        },
      ],
      ssr: {
        noExternal: ['@fancyapps/ui'],
      },
    },
  }),

  markdown: {
    importCode: {
      handleImportPath: (str) =>
        str === '@waline/api/types'
          ? path.resolve(__dirname, '../../../packages/api/dist/index.d.ts')
          : str,
    },
  },

  theme,

  alias: (app) => {
    // The bundler entry and all plugins must share VuePress's client injection keys,
    // even if pnpm installs separate copies for different peer dependency sets.
    const clientRequire = createRequire(app.dir.client('package.json'));

    return {
      '@vuepress/client': clientRequire.resolve('@vuepress/client'),
      '@vuepress/client/app': clientRequire.resolve('@vuepress/client/app'),
      '@MigrationTool': path.resolve(__dirname, './components/MigrationTool.vue'),
    };
  },
});
