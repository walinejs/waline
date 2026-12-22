import type { WalineCommentAnchor } from '@waline/api';

import { captureText, indexArticle, resolveAnchor } from './anchor.js';
import type { RegionAnchor } from './imageRegion.js';
import { locateRegion } from './imageRegion.js';

interface DOMOptions {
  exclude: string[];
  images: boolean;
  imageRegions?: () => boolean;
  onSelect: (anchor: WalineCommentAnchor | null, rect?: DOMRect, image?: HTMLImageElement) => void;
  onActivate: (ids: string[]) => void;
  onLayout: () => void;
}

interface Item {
  id: string;
  anchor: WalineCommentAnchor;
}

interface AnnotationDOM {
  draw: (items: Item[], active: string | null) => void;
  group: (id: string) => string[];
  groupFor: (anchor: WalineCommentAnchor) => string[];
  rect: (id: string) => DOMRect | null;
  badgeRect: (id: string) => DOMRect | null;
  destroy: () => void;
}

interface RegionTarget {
  image: HTMLImageElement;
  getClientRects: () => DOMRect[];
  getBoundingClientRect: () => DOMRect | null;
}

type Target = Range | HTMLImageElement | RegionTarget;

interface Painter {
  layout: () => void;
  paint: (targets: Map<string, Target>, active: string | null) => void;
  destroy: () => void;
}

const excluded = [
  '[data-waline]',
  'script, style, template, noscript',
  'form, button, input, textarea, select',
  '[hidden], [aria-hidden="true"], [contenteditable]:not([contenteditable="false"])',
];

let instance = 0;

// Never wrap or split the article's text nodes, including on browsers without Custom Highlight.
const createPainter = (document: Document): Painter => {
  const registry = typeof Highlight === 'undefined' ? null : globalThis.CSS?.highlights;
  instance += 1;
  const name = `waline-annotation-${instance}`;
  const activeName = `${name}-active`;
  const style = document.createElement('style');
  style.textContent = `
    ::highlight(${name}) {
      text-decoration: underline var(--waline-theme-color, #27ae60);
    }

    ::highlight(${activeName}) {
      background-color: rgb(39 174 96 / 22%);
    }
  `;
  if (registry) document.head.append(style);

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = `
    position: fixed;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  `;
  const overlays = new Map<Target, boolean>();
  const layout = (): void => {
    if (!overlays.size) {
      layer.remove();

      return;
    }
    const fragment = document.createDocumentFragment();
    for (const [target, active] of overlays) {
      for (const rect of target.getClientRects()) {
        if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
        const mark = document.createElement('div');
        mark.style.cssText = `
          position: absolute;
          left: ${rect.left}px;
          top: ${rect.top}px;
          width: ${rect.width}px;
          height: ${rect.height}px;
          box-sizing: border-box;
          border-color: var(--waline-theme-color, #27ae60);
          border-style: solid;
          border-width: ${target instanceof Range ? '0 0 1px' : '2px'};
          background: ${active ? 'rgb(39 174 96 / 22%)' : 'transparent'};
        `;
        fragment.append(mark);
      }
    }
    layer.replaceChildren(fragment);
    if (!layer.isConnected) document.body.append(layer);
  };

  return {
    layout,
    paint(targets: Map<string, Target>, active: string | null): void {
      const highlights = registry ? new Highlight() : null;
      const selected = registry ? new Highlight() : null;
      overlays.clear();
      for (const [id, target] of targets) {
        if (highlights && selected && target instanceof Range) {
          highlights.add(target);
          if (id === active) selected.add(target);
        } else {
          overlays.set(target, id === active || Boolean(overlays.get(target)));
        }
      }
      if (registry && highlights && selected) {
        registry.set(name, highlights);
        registry.set(activeName, selected);
      }
      layout();
    },
    destroy(): void {
      registry?.delete(name);
      registry?.delete(activeName);
      overlays.clear();
      style.remove();
      layer.remove();
    },
  };
};

const hit = (target: Target, event: MouseEvent): boolean => {
  if (target instanceof HTMLImageElement) return target === event.target;
  if ('image' in target && target.image !== event.target) return false;
  const { clientX: x, clientY: y } = event;

  return [...target.getClientRects()].some(
    ({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom,
  );
};

const listen = (
  root: HTMLElement,
  options: DOMOptions,
  targets: Map<string, Target>,
  getIndex: () => ReturnType<typeof indexArticle>,
): { layout: () => void; destroy: () => void } => {
  const document = root.ownerDocument;
  let selected: Range | HTMLImageElement | null = null;
  const clear = (): void => {
    if (selected) options.onSelect(null);
    selected = null;
  };
  const layout = (): void => {
    if (!selected) return;
    const index = getIndex();
    const anchor =
      selected instanceof Range ? captureText(index, selected) : index.images.get(selected);
    if (!anchor) clear();
    else if (selected instanceof HTMLImageElement) {
      options.onSelect(anchor, selected.getBoundingClientRect(), selected);
    } else options.onSelect(anchor, selected.getBoundingClientRect());
  };
  const select = (): void => {
    const selection = document.getSelection();
    const range = selection?.rangeCount === 1 ? selection.getRangeAt(0) : null;
    if (range && !range.collapsed && root.contains(range.commonAncestorContainer)) {
      selected = range;
      layout();
    } else if (selected instanceof Range) clear();
  };

  const click = (event: MouseEvent): void => {
    const { target } = event;
    if (target instanceof Element && target.closest('[data-waline]')) return;
    if (selected instanceof HTMLImageElement) clear();
    if (
      !(target instanceof Element) ||
      !root.contains(target) ||
      target.closest(`a, [role="button"], ${getIndex().exclude}`) ||
      event.defaultPrevented ||
      document.getSelection()?.isCollapsed === false
    ) {
      return;
    }

    const ids: string[] = [];
    for (const [id, mark] of targets) {
      if (hit(mark, event)) ids.push(id);
    }
    if (ids.length) {
      options.onActivate(ids);
    }
    if ((!ids.length || options.imageRegions?.()) && target instanceof HTMLImageElement) {
      const index = getIndex();
      const anchor = index.images.get(target);
      if (anchor && resolveAnchor(index, anchor) === target) {
        selected = target;
        layout();
      }
    }
  };

  document.addEventListener('selectionchange', select);
  document.addEventListener('click', click);

  return {
    layout,
    destroy(): void {
      document.removeEventListener('selectionchange', select);
      document.removeEventListener('click', click);
    },
  };
};

const badgeRect = (target: Target | undefined): DOMRect | null => {
  if (!target) return null;
  if (target instanceof HTMLImageElement || 'image' in target) {
    return target.getBoundingClientRect();
  }

  // A range may span several inline elements and wrap onto additional lines.
  let firstLine: DOMRect | null = null;
  for (const rect of target.getClientRects()) {
    if (!rect.width || !rect.height) continue;
    if (firstLine && rect.top >= firstLine.bottom) break;
    if (!firstLine || rect.right > firstLine.right) firstLine = rect;
  }

  return firstLine;
};

const regionTarget = (
  regions: Map<HTMLImageElement, Map<string, RegionTarget>>,
  image: HTMLImageElement,
  anchor: RegionAnchor,
): RegionTarget => {
  const { width, height, rect } = anchor.image;
  // Identical rectangles from different source compositions must not share a target.
  const key = JSON.stringify([width / height, rect.x, rect.y, rect.width, rect.height]);
  const entries = regions.get(image) ?? new Map<string, RegionTarget>();
  const existing = entries.get(key);
  if (existing) return existing;

  const getBoundingClientRect = (): DOMRect | null => locateRegion(image, anchor);
  const region = {
    image,
    getBoundingClientRect,
    getClientRects: (): DOMRect[] => {
      const bounds = getBoundingClientRect();

      return bounds ? [bounds] : [];
    },
  };
  entries.set(key, region);
  regions.set(image, entries);

  return region;
};

const onlyPrivateChanges = (records: MutationRecord[], exclude: string): boolean =>
  records.every(({ target, type, attributeName }) => {
    const element = target instanceof Element ? target : target.parentElement;
    // An attribute change can make a previously indexed element private.
    if (type === 'attributes') {
      return attributeName !== 'data-waline' && element?.closest('[data-waline]') != null;
    }

    return element?.closest(exclude) != null;
  });

export const createAnnotationDOM = (root: HTMLElement, options: DOMOptions): AnnotationDOM => {
  const exclude = [...excluded, ...options.exclude].join(',');
  const targets = new Map<string, Target>();
  const groups = new Map<Target, string[]>();
  const ranges = new Map<string, Range>();
  const regions = new Map<HTMLImageElement, Map<string, RegionTarget>>();
  let index = indexArticle(root, exclude, options.images);
  const resolve = (anchor: WalineCommentAnchor): Target | null => {
    const target = resolveAnchor(index, anchor, ranges);

    return anchor.version === 2 && target instanceof HTMLImageElement
      ? regionTarget(regions, target, anchor)
      : target;
  };
  const painter = createPainter(root.ownerDocument);
  const events = listen(root, options, targets, () => index);
  let items: Item[] = [];
  let active: string | null = null;

  const draw = (next: Item[], current: string | null): void => {
    items = next;
    active = current;
    targets.clear();
    groups.clear();
    ranges.clear();
    regions.clear();
    for (const { id, anchor } of items) {
      const target = resolve(anchor);
      if (!target) continue;
      targets.set(id, target);
      const group = groups.get(target);
      if (group) group.push(id);
      else groups.set(target, [id]);
    }
    painter.paint(targets, active);
  };

  let frame = 0;
  let dirty = false;
  const schedule = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (dirty) {
        dirty = false;
        index = indexArticle(root, exclude, options.images);
        draw(items, active);
      } else {
        painter.layout();
      }
      events.layout();
      options.onLayout();
    });
  };
  const mutation = new MutationObserver((records) => {
    if (onlyPrivateChanges(records, exclude)) {
      return;
    }

    dirty = true;
    schedule();
  });
  mutation.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
  resize?.observe(root);
  root.addEventListener('load', schedule, true);
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  return {
    draw,
    group: (id): string[] => {
      const target = targets.get(id);

      return (target && groups.get(target)) ?? [id];
    },
    groupFor: (anchor): string[] => {
      // Resolve against the same ranges as the highlights, including relocated quotes.
      const target = resolve(anchor);

      return (target && groups.get(target)) ?? [];
    },
    rect: (id) => targets.get(id)?.getBoundingClientRect() ?? null,
    badgeRect: (id) => badgeRect(targets.get(id)),
    destroy(): void {
      mutation.disconnect();
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      root.removeEventListener('load', schedule, true);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      events.destroy();
      painter.destroy();
      targets.clear();
      groups.clear();
      ranges.clear();
    },
  };
};
