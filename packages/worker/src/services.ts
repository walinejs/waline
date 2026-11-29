/* oxlint-disable unicorn/max-nested-calls, import/no-named-as-default-member, eslint/no-bitwise, eslint/no-plusplus, eslint/curly, typescript/explicit-function-return-type, typescript/no-non-null-assertion, typescript/no-misused-spread, typescript/require-await, typescript/no-unsafe-return */
import { WalineError } from '@waline/core';
import type { WalineServices } from '@waline/core';
import bcrypt from 'bcryptjs';
import md5 from 'md5';
import { UAParser } from 'ua-parser-js';

import { createMailService } from './mail.js';
import { createMarkdownService } from './markdown.js';
import { oauthBaseUrl } from './oauth.js';
import { createOutboundServices } from './outbound.js';
import { createRegionService } from './region.js';
import type { NotificationTemplateRenderer, WalineWorkerBindings } from './types.js';

const encoder = new TextEncoder();
const asBuffer = (value: Uint8Array): ArrayBuffer =>
  value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
const base64Url = (value: Uint8Array): string => {
  let binary = '';
  for (const byte of value) binary += String.fromCodePoint(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const decodeBase64Url = (value: string): Uint8Array => {
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (character) => character.codePointAt(0) ?? 0);
};
const timingSafeEqual = (left: Uint8Array, right: Uint8Array): boolean => {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) result |= left[index] ^ right[index];
  return result === 0;
};
const phpassAlphabet = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const phpassEncode = (input: number[]): string => {
  let output = '';
  let index = 0;
  while (index < 16) {
    let value = input[index++];
    output += phpassAlphabet[value & 63];
    if (index < 16) value |= input[index] << 8;
    output += phpassAlphabet[(value >> 6) & 63];
    if (index++ >= 16) break;
    if (index < 16) value |= input[index] << 16;
    output += phpassAlphabet[(value >> 12) & 63];
    if (index++ >= 16) break;
    output += phpassAlphabet[(value >> 18) & 63];
  }
  return output;
};
const verifyPhpass = (password: string, encoded: string): boolean => {
  if (!/^\$[PH]\$[./0-9A-Za-z]{31}$/u.test(encoded)) return false;
  const countLog2 = phpassAlphabet.indexOf(encoded[3]);
  if (countLog2 < 7 || countLog2 > 20) return false;
  const salt = encoded.slice(4, 12);
  if (salt.length !== 8) return false;
  const passwordBytes = [...encoder.encode(password)];
  let digest = md5([...encoder.encode(salt), ...passwordBytes], { asBytes: true });
  for (let count = 1 << countLog2; count > 0; count -= 1) {
    digest = md5([...digest, ...passwordBytes], { asBytes: true });
  }
  const calculated = `${encoded.slice(0, 12)}${phpassEncode(digest)}`;

  return timingSafeEqual(encoder.encode(encoded), encoder.encode(calculated));
};
const hmac = async (secret: string, value: string, hash: 'SHA-1' | 'SHA-256' = 'SHA-256') => {
  const key = await crypto.subtle.importKey(
    'raw',
    asBuffer(encoder.encode(secret)),
    { name: 'HMAC', hash },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
};

const tokenService = (secret?: string): NonNullable<WalineServices['token']> => ({
  async sign(subject) {
    if (!secret) throw new Error('JWT_TOKEN is required for authentication');
    const header = base64Url(encoder.encode(JSON.stringify({ alg: 'HS256' })));
    const payload = base64Url(encoder.encode(subject));
    return `${header}.${payload}.${base64Url(await hmac(secret, `${header}.${payload}`))}`;
  },
  async verify(token) {
    if (!secret) throw new Error('JWT_TOKEN is required for authentication');
    const [header, payload, signature, extra] = token.split('.');
    if (
      !header ||
      !payload ||
      !signature ||
      extra !== undefined ||
      !timingSafeEqual(await hmac(secret, `${header}.${payload}`), decodeBase64Url(signature))
    )
      throw new Error('Invalid token');
    const decoder = new TextDecoder();
    const metadata = JSON.parse(decoder.decode(decodeBase64Url(header))) as {
      alg?: string;
      typ?: string;
    };
    if (metadata.alg !== 'HS256') throw new Error('Invalid token algorithm');
    const contents = decoder.decode(decodeBase64Url(payload));
    if (metadata.typ === undefined) return contents;

    const { sub, exp, nbf } = JSON.parse(contents) as {
      sub?: string;
      exp?: number;
      nbf?: number;
    };
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof sub !== 'string' ||
      (exp !== undefined && (typeof exp !== 'number' || now >= exp)) ||
      (nbf !== undefined && (typeof nbf !== 'number' || now < nbf))
    ) {
      throw new Error('Invalid token claims');
    }

    return sub;
  },
});

const passwordService: NonNullable<WalineServices['password']> = {
  async hash(value) {
    if (encoder.encode(value).length > 72) {
      throw new RangeError('bcrypt passwords must not exceed 72 UTF-8 bytes');
    }

    return bcrypt.hash(value, 10);
  },
  async upgrade(value, encoded) {
    return encoder.encode(value).length <= 72 && /^\$(?:[PH]|waline)\$/u.test(encoded)
      ? bcrypt.hash(value, 10)
      : undefined;
  },
  async verify(value, encoded) {
    if (encoder.encode(value).length > 4096) return false;
    if (encoded.startsWith('$P$') || encoded.startsWith('$H$')) return verifyPhpass(value, encoded);
    if (/^\$2[aby]\$/u.test(encoded)) {
      const cost = Number(encoded.slice(4, 6));

      return (
        /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/u.test(encoded) &&
        cost >= 4 &&
        cost <= 16 &&
        bcrypt.compare(value, encoded)
      );
    }
    const legacy =
      /^\$waline\$(?<rounds>[1-9]\d{0,6})\$(?<salt>[\w-]{2,128})\$(?<digest>[\w-]{43})$/u.exec(
        encoded,
      );
    if (!legacy?.groups) return false;
    const { rounds, salt, digest: expected } = legacy.groups;
    const iterations = Number(rounds);
    if (iterations > 1_000_000 || salt.length % 4 === 1) return false;
    const key = await crypto.subtle.importKey(
      'raw',
      asBuffer(encoder.encode(value)),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const digest = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: asBuffer(decodeBase64Url(salt)),
          iterations,
        },
        key,
        256,
      ),
    );
    return timingSafeEqual(digest, decodeBase64Url(expected));
  },
};

const base32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const decodeBase32 = (value: string): Uint8Array => {
  const bits = [...value.replaceAll('=', '').toUpperCase()]
    .map((char) => base32.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  return Uint8Array.from(bits.match(/.{8}/gu) ?? [], (byte) => Number.parseInt(byte, 2));
};
const encodeBase32 = (value: Uint8Array): string => {
  const bits = [...value].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/gu) ?? [])
    .map((part) => base32[Number.parseInt(part.padEnd(5, '0'), 2)])
    .join('');
};
const otp = async (secret: string, counter: number): Promise<string> => {
  const buffer = new Uint8Array(8);
  new DataView(buffer.buffer).setBigUint64(0, BigInt(counter));
  const key = await crypto.subtle.importKey(
    'raw',
    asBuffer(decodeBase32(secret)),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, buffer));
  const offset = digest.at(-1)! & 15;
  const number =
    (((digest[offset] & 127) << 24) |
      (digest[offset + 1] << 16) |
      (digest[offset + 2] << 8) |
      digest[offset + 3]) %
    1_000_000;
  return String(number).padStart(6, '0');
};

export const createDefaultServices = (
  bindings: WalineWorkerBindings,
  renderNotificationTemplate?: NotificationTemplateRenderer,
): WalineServices => ({
  token: tokenService(typeof bindings.JWT_TOKEN === 'string' ? bindings.JWT_TOKEN : undefined),
  password: passwordService,
  twoFactor: {
    async create(email) {
      const secret = encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
      return {
        secret,
        otpauth_url: `otpauth://totp/waline_${encodeURIComponent(email ?? 'user')}?secret=${secret}`,
      };
    },
    async verify(secret, code) {
      const current = Math.floor(Date.now() / 30_000);
      return (
        await Promise.all([-2, -1, 0, 1, 2].map((offset) => otp(secret, current + offset)))
      ).includes(code);
    },
  },
  markdown: createMarkdownService(bindings),
  notification: createMailService(bindings, renderNotificationTemplate),
  ...createOutboundServices(bindings),
  avatar: {
    stringify(value) {
      if (typeof value.avatar === 'string' && value.avatar) return value.avatar;
      const nick = 'nick' in value ? value.nick : value.display_name;
      const mail = 'mail' in value ? value.mail : value.email;
      if (typeof nick === 'string' && /^\d+$/u.test(nick))
        return `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(nick)}&s=100`;
      if (typeof mail === 'string' && /^\d+@qq\.com$/iu.test(mail))
        return `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(mail.replace(/@qq\.com$/iu, ''))}&s=100`;
      return typeof mail === 'string'
        ? `https://seccdn.libravatar.org/avatar/${md5(mail.trim().toLowerCase())}`
        : '';
    },
  },
  userAgent: { parse: (value) => new UAParser(value).getResult() },
  region: createRegionService(bindings),
  captcha: {
    async verify(input, context) {
      const data = input as { turnstile?: string; recaptchaV3?: string } | undefined;
      const turnstile = Boolean(bindings.TURNSTILE_SECRET?.trim());
      const secret = bindings[turnstile ? 'TURNSTILE_SECRET' : 'RECAPTCHA_V3_SECRET']?.trim();
      if (!secret) return true;
      const response = data?.[turnstile ? 'turnstile' : 'recaptchaV3'];
      if (!response) return false;
      const body = new URLSearchParams({ secret, response, remoteip: context.ip ?? '' });
      const endpoint = turnstile
        ? 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
        : 'https://recaptcha.net/recaptcha/api/siteverify';
      const verification = await fetch(endpoint, {
        method: 'POST',
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      if (!verification.ok) return false;

      const result = (await verification.json()) as { success?: boolean };
      return result.success === true;
    },
  },
  oauth: {
    async authorize(input) {
      const endpoint = new URL(`${oauthBaseUrl(bindings)}/${input.type}`);
      endpoint.searchParams.set('code', input.code);
      if (input.state) endpoint.searchParams.set('state', input.state);
      const response = await fetch(endpoint, {
        redirect: 'manual',
        headers: { 'user-agent': '@waline/worker' },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new WalineError('OAUTH_FAILED', 502);

      return response.json();
    },
  },
  fetch,
});
