export interface PowChallenge {
  salt: string;
  challenge: string;
  max: number;
  expires: number;
  signature: string;
}

export interface PowService {
  issue(): Promise<PowChallenge>;
  consume(proof: unknown): Promise<boolean>;
}

// Core instances are request-scoped. Keep consumed salts across requests in this isolate.
const used = new Map<string, number>();
const capacity = 10_000;
const encoder = new TextEncoder();
const now = (): number => Date.now() / 1000;
const encode = (bytes: Uint8Array): string =>
  btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/[=]+$/u, '');

// Sample enough bits to cover the range, retrying values outside it.
const randomAnswer = (max: number): number => {
  const mask = 2 ** Math.ceil(Math.log2(max)) - 1;
  const sample = new Uint16Array(1);
  let answer: number;
  do {
    // oxlint-disable-next-line no-bitwise -- Keep only the uniformly distributed low bits.
    answer = crypto.getRandomValues(sample)[0] & mask;
  } while (answer >= max);
  return answer;
};

const message = (salt: string, answer: number, expires: number): Uint8Array<ArrayBuffer> =>
  encoder.encode(`v1:${salt}:${answer}:${expires}`);

export const createPow = ({
  POW_SECRET,
  POW_MAX,
  POW_TTL,
}: {
  POW_SECRET?: string;
  POW_MAX?: string;
  POW_TTL?: string;
}): PowService | undefined => {
  if (!POW_SECRET?.trim()) return undefined;
  const max = POW_MAX?.trim() ? Number(POW_MAX) : 256;
  const ttl = POW_TTL?.trim() ? Number(POW_TTL) : 120;
  if (!Number.isInteger(max) || max < 1 || max > 4096) {
    throw new Error('POW_MAX must be an integer from 1 to 4096');
  }
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 86400) {
    throw new Error('POW_TTL must be an integer from 1 to 86400');
  }

  // Round the deadline up to a whole Unix second to preserve the full TTL.
  const deadline = (): number => Math.ceil(now()) + ttl;
  const key = (): Promise<CryptoKey> =>
    crypto.subtle.importKey(
      'raw',
      encoder.encode(POW_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );

  return {
    async issue() {
      const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
      const answer = randomAnswer(max);
      const expires = deadline();
      const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${salt}:${answer}`));
      const signature = await crypto.subtle.sign(
        'HMAC',
        await key(),
        message(salt, answer, expires),
      );
      return {
        salt,
        challenge: encode(new Uint8Array(digest)),
        max,
        expires,
        signature: encode(new Uint8Array(signature)),
      };
    },
    async consume(proof) {
      if (!proof || typeof proof !== 'object') return false;
      const { salt, answer, expires, signature } = proof as Record<string, unknown>;
      if (
        typeof salt !== 'string' ||
        !/^[\w-]{22}$/u.test(salt) ||
        typeof answer !== 'number' ||
        !Number.isInteger(answer) ||
        answer < 0 ||
        answer >= max ||
        typeof expires !== 'number' ||
        !Number.isSafeInteger(expires) ||
        expires > deadline() ||
        typeof signature !== 'string' ||
        !/^[\w-]{43}$/u.test(signature)
      ) {
        return false;
      }

      const bytes = Uint8Array.from(
        atob(signature.replaceAll('-', '+').replaceAll('_', '/')),
        (char) => char.codePointAt(0) ?? 0,
      );
      if (
        !(await crypto.subtle.verify('HMAC', await key(), bytes, message(salt, answer, expires)))
      ) {
        return false;
      }

      // Check and consume atomically after the last await. Never evict a live proof.
      const time = now();
      if (expires <= time) return false;
      for (const [id, expiry] of used) {
        if (expiry <= time) used.delete(id);
        else if (used.size < capacity) break;
      }
      if (used.has(salt) || used.size >= capacity) return false;
      used.set(salt, expires);
      return true;
    },
  };
};
