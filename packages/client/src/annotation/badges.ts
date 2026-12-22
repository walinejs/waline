import type { WalineAnchorItem } from '@waline/api';

import { annotationLabel } from '../utils/annotationLabel.js';
import type { createAnnotationDOM } from './dom.js';

const badgeHeight = 16;
export interface Badge {
  id: string;
  top: number;
  left: number;
  width: number;
  count: number;
  label: string;
}

// Keep badges on the same line when adjacent selections end close together.
const separateBadges = (badges: Badge[]): void => {
  badges.sort((a, b) => a.top - b.top || a.left - b.left);
  for (const [i, badge] of badges.entries()) {
    const neighbors: Badge[] = [];
    for (let j = i - 1; j >= 0; j--) {
      if (badge.top - badges[j].top >= badgeHeight) break;
      neighbors.push(badges[j]);
    }

    const gap = badge.width + 2;
    let { left } = badge;
    neighbors.sort((a, b) => a.left - b.left);
    for (const other of neighbors) {
      if (left + gap <= other.left) break;
      left = Math.max(left, other.left + other.width + 2);
    }
    if (left + badge.width > window.innerWidth) {
      ({ left } = badge);
      for (const other of neighbors.reverse()) {
        if (left >= other.left + other.width + 2) break;
        left = Math.min(left, other.left - gap);
      }
    }
    badge.left = Math.max(0, left);
  }
};

export const collectBadges = (
  index: ReadonlyMap<string, WalineAnchorItem>,
  dom: Pick<ReturnType<typeof createAnnotationDOM>, 'group' | 'badgeRect'>,
): Badge[] => {
  const positions = [];
  for (const [id, item] of index) {
    const group = dom.group(id);
    if (group[0] !== id) continue;
    const line = dom.badgeRect(id);
    if (
      !line ||
      line.top < 0 ||
      line.top >= window.innerHeight ||
      line.right <= 0 ||
      line.right > window.innerWidth
    ) {
      continue;
    }
    const count = group.reduce((sum, key) => sum + 1 + (index.get(key)?.replyCount ?? 0), 0);
    const width = badgeHeight + (String(count).length - 1) * 7;
    positions.push({
      id,
      top: Math.max(0, line.top - badgeHeight + 3),
      left: Math.max(0, Math.min(line.right - width / 2, window.innerWidth - width)),
      width,
      count,
      label: annotationLabel(item.anchor),
    });
  }

  separateBadges(positions);
  return positions;
};
