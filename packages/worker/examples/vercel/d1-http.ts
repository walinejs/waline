import type { D1Database, D1PreparedStatement, D1Result } from '@waline/worker';

interface D1HttpOptions {
  accountId: string;
  databaseId: string;
  token: string;
}

export const createD1HttpDatabase = ({
  accountId,
  databaseId,
  token,
}: D1HttpOptions): Pick<D1Database, 'prepare'> => {
  const endpoint = new URL(
    `/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`,
    'https://api.cloudflare.com',
  );

  const prepare = (sql: string, params: unknown[] = []): D1PreparedStatement => {
    const execute = async <T>(): Promise<D1Result<T>> => {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sql,
          params: params.map((value) => {
            if (value === null || typeof value === 'string') return value;
            if (typeof value === 'number') return String(value);

            throw new TypeError('Unsupported D1 HTTP parameter type');
          }),
        }),
      });

      if (!response.ok) throw new Error(`D1 API request failed with HTTP ${response.status}`);

      const { success, result } = (await response.json()) as {
        success: boolean;
        result: D1Result<T>[];
      };

      if (!success || result.length !== 1 || !result[0].success) {
        throw new Error('D1 API did not return a successful query result');
      }

      return result[0];
    };

    return {
      bind: (...values) => prepare(sql, values),
      all: execute,
      run: execute,
      async first<T>(column?: string): Promise<T | null> {
        const row = (await execute<Record<string, unknown>>()).results?.[0];

        return ((column ? row?.[column] : row) ?? null) as T | null;
      },
    };
  };

  return { prepare };
};
