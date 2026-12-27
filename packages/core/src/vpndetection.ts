export interface VpnService {
  /** Whether comments from this address should wait for a review. Rejects when the lookup fails. */
  check(ip: string): Promise<boolean>;
}

const flags: Record<string, string> = { vpn: 'is_vpn', tor: 'is_tor' };
const local =
  /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd]|fe80:)/iu;

export const createVpnDetection = ({
  VPNDETECTION_KEY,
  VPNDETECTION_REVIEW,
}: {
  VPNDETECTION_KEY?: string;
  VPNDETECTION_REVIEW?: string;
}): VpnService | undefined => {
  const key = VPNDETECTION_KEY?.trim();
  if (!key) return undefined;
  const kinds = (VPNDETECTION_REVIEW?.trim() ? VPNDETECTION_REVIEW : 'vpn,tor')
    .split(',')
    .map((kind) => kind.trim().toLowerCase());
  if (kinds.some((kind) => !Object.hasOwn(flags, kind))) {
    throw new Error('VPNDETECTION_REVIEW must be vpn, tor or both');
  }

  return {
    async check(ip) {
      const address = ip.replace(/^::ffff:(?=\d+\.)/iu, '');
      if (!/^[\d.:a-f]+$/iu.test(address) || local.test(address)) return false;

      const response = await fetch(`https://api.vpndetection.io/${address}`, {
        headers: { authorization: `Bearer ${key}`, 'user-agent': 'waline-vpndetection' },
        redirect: 'manual',
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new Error(`VPNDetection answered ${response.status}`);
      const answer = (await response.json()) as Record<string, unknown>;

      // A flag that isn't in the answer is unknown, so it never holds a comment.
      return kinds.some((kind) => answer[flags[kind]] === true);
    },
  };
};
