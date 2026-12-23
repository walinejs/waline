// @vitest-environment jsdom
import type { WalineCommentAnchor } from '@waline/api';
import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { captureText, indexArticle, resolveAnchor } from '../src/annotation/anchor.js';
import { createAnnotationDOM } from '../src/annotation/dom.js';
import { annotationLabel } from '../src/utils/annotationLabel.js';

const box = new DOMRect(20, 10, 100, 15);

interface Fixture {
  root: HTMLElement;
  dom: ReturnType<typeof createAnnotationDOM>;
  onSelect: Mock<(anchor: WalineCommentAnchor | null, rect?: DOMRect) => void>;
  onActivate: Mock<(ids: string[]) => void>;
  onLayout: Mock<() => void>;
}

const mount = (html: string, images = false): Fixture => {
  // jsdom supports real text ranges and selections but does not perform layout.
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => [box] },
    getBoundingClientRect: { configurable: true, value: () => box },
  });
  const root = document.createElement('article');
  root.innerHTML = html;
  document.body.append(root);
  const onSelect = vi.fn<(anchor: WalineCommentAnchor | null, rect?: DOMRect) => void>();
  const onActivate = vi.fn<(ids: string[]) => void>();
  const onLayout = vi.fn<() => void>();
  const dom = createAnnotationDOM(root, {
    images,
    exclude: ['.ignore', '[data-private]'],
    onSelect,
    onActivate,
    onLayout,
  });
  onTestFinished(() => {
    dom.destroy();
    root.remove();
    document.getSelection()?.removeAllRanges();
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
    vi.unstubAllGlobals();
  });

  return { root, dom, onSelect, onActivate, onLayout };
};

const select = (node: Node): void => {
  const selection = document.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
};

const quote = (prefix: string, exact: string, suffix: string): WalineCommentAnchor => ({
  version: 1,
  position: { start: prefix.length, end: prefix.length + exact.length },
  quote: { prefix, exact, suffix },
});

const resolveText = (text: string, anchor: WalineCommentAnchor): Range | null => {
  const root = document.createElement('article');
  root.textContent = text;

  return resolveAnchor(indexArticle(root, '[hidden]', false), anchor) as Range | null;
};

describe('article text anchors', () => {
  it('round-trips partial text endpoints across nested inline elements', () => {
    const { root } = mount('intro <i>text</i><b> selected</b> end');
    const index = indexArticle(root, '[hidden]', false);
    const range = document.createRange();
    range.setStart(root.querySelector('i')!.firstChild!, 2);
    range.setEnd(root.querySelector('b')!.firstChild!, 4);
    const anchor = captureText(index, range)!;
    const restored = resolveAnchor(index, anchor) as Range;

    expect(anchor).toStrictEqual(quote('intro te', 'xt sel', 'ected end'));
    expect(restored.startContainer).toBe(range.startContainer);
    expect(restored.endContainer).toBe(range.endContainer);
    expect(restored.toString()).toBe(range.toString());
  });

  it('preserves inline markup, whitespace in code, and UTF-16 offsets', () => {
    const { root, onSelect } = mount('前😀<pre><code>a <b>+ b</b>\n  = c</code></pre>后');
    select(root.querySelector('code')!);

    expect(onSelect).toHaveBeenCalledWith(quote('前😀', 'a + b\n  = c', '后'), box);
  });

  it('shows selected images in quotes without changing the text locator', () => {
    const { root } = mount('前<span>😀<img src="/a.png"><img alt="B" src="/b.png">中</span>后');
    const index = indexArticle(root, '[hidden]', false);
    const range = document.createRange();
    range.selectNodeContents(root.querySelector('span')!);
    const anchor = captureText(index, range)!;

    expect(anchor.quote).toStrictEqual({
      exact: '😀中',
      prefix: '前',
      suffix: '后',
      images: [2, 2],
    });
    expect(annotationLabel(anchor)).toBe('😀[图片][图片]中');
    expect((resolveAnchor(index, anchor) as Range)?.toString()).toBe('😀中');
    expect((resolveAnchor(index, quote('前', '😀中', '后')) as Range)?.toString()).toBe('😀中');
    expect(index.images.size).toBe(0);

    range.selectNodeContents(root.querySelector('span')!.firstChild!);

    expect(annotationLabel(captureText(index, range)!)).toBe('😀');
  });

  it('bounds both sides of context without breaking a surrogate pair', () => {
    const side = 'x'.repeat(31);
    const { root, onSelect } = mount(`😀${side}<span>文</span>${side}😀`);
    select(root.querySelector('span')!);

    expect(onSelect.mock.lastCall?.[0]).toMatchObject({
      position: { start: 33, end: 34 },
      quote: { prefix: side, suffix: side },
    });
  });

  it('omits private nodes from context and rejects ranges crossing them', () => {
    const { root, onSelect } = mount(
      '<form>private</form>前<span>正文</span><div data-waline>draft</div><b class="ignore">no</b>后',
    );
    select(root.querySelector('span')!);

    expect(onSelect).toHaveBeenCalledWith(quote('前', '正文', '后'), box);

    select(root);

    expect(onSelect).toHaveBeenLastCalledWith(null);

    select(root.querySelector('b')!);

    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it.each([' ', 'a'.repeat(1001)])('rejects blank and overlong ranges', (text) => {
    const root = document.createElement('article');
    root.textContent = text;
    const range = new Range();
    range.selectNodeContents(root);

    expect(captureText(indexArticle(root, '[hidden]', false), range)).toBeNull();
  });

  it('relocates repeated words using context, even if the old offset still matches', () => {
    const anchor = quote('original ', 'word', ' follows');
    const inserted = 'differentword here. ';
    const range = resolveText(`${inserted}original word follows`, anchor);

    expect(range?.startOffset).toBe(inserted.length + 'original '.length);
    expect(range?.toString()).toBe('word');
  });

  it('does not move a deleted phrase to an unrelated paragraph or choose between ties', () => {
    const anchor = quote('original ', 'word', ' follows');

    expect(resolveText('another word here', anchor)).toBeNull();
    expect(resolveText('insert original word follows, original word follows', anchor)).toBeNull();
    expect(resolveText('original follows', anchor)).toBeNull();
  });

  it.each(['abcdef!hijkl', 'abcdef!ghijkl', 'abcdefhijkl'])(
    'allows one edit in a long, uniquely bracketed quote (%s)',
    (edited) => {
      const anchor = quote('original ', 'abcdefghijkl', ' follows');
      const text = `original ${edited} follows`;

      expect(resolveText(text, anchor)?.toString()).toBe(edited);
      expect(resolveText(`${text} ${text}`, anchor)).toBeNull();
      expect(resolveText(`different ${edited} follows`, anchor)).toBeNull();
    },
  );

  it('rejects short or extensively edited quotes', () => {
    expect(resolveText('original w0rd follows', quote('original ', 'word', ' follows'))).toBeNull();

    const long = quote('original ', 'abcdefghijkl', ' follows');

    expect(resolveText('original abcdef!!ijkl follows', long)).toBeNull();
  });
});

describe('annotation lifecycle', () => {
  it('groups by resolved range even when identical words occur elsewhere', () => {
    const { dom } = mount('Before rain, then rain.');
    dom.draw(
      [
        { id: 'first', anchor: quote('Before ', 'rain', ', then rain.') },
        { id: 'moved', anchor: quote('', 'rain', ', then rain.') },
        { id: 'second', anchor: quote('Before rain, then ', 'rain', '.') },
      ],
      null,
    );

    expect(dom.group('first')).toStrictEqual(['first', 'moved']);
    expect(dom.group('first')).toBe(dom.group('moved'));
    expect(dom.group('second')).toStrictEqual(['second']);
  });

  it('draws overlapping ranges without rewriting the article or intercepting links', () => {
    const html = 'a<b>word</b><a href="#link">link</a>';
    const { root, dom, onActivate, onLayout } = mount(html);
    dom.draw(
      [
        { id: 'a', anchor: quote('a', 'word', 'link') },
        { id: 'b', anchor: quote('aw', 'or', 'dlink') },
      ],
      'a',
    );

    expect(root.innerHTML).toBe(html);
    expect(onLayout).not.toHaveBeenCalled();
    expect(dom.rect('b')).toBe(box);

    const click = (): MouseEvent =>
      new MouseEvent('click', { bubbles: true, clientX: 30, clientY: 15 });
    root.querySelector('a')!.dispatchEvent(click());

    expect(onActivate).not.toHaveBeenCalled();

    root.querySelector('b')!.dispatchEvent(click());

    expect(onActivate).toHaveBeenCalledWith(['a', 'b']);

    dom.destroy();
    root.querySelector('b')!.dispatchEvent(click());

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(document.body.children).toHaveLength(1);
    expect(dom.rect('b')).toBeNull();
  });

  it('uses separate native highlights per instance and unregisters only its own', () => {
    const highlights = new Map<string, Set<Range>>();
    vi.stubGlobal('CSS', { highlights });
    vi.stubGlobal('Highlight', Set);
    const first = mount('article');
    const second = mount('article');
    const items = [{ id: 'a', anchor: quote('', 'article', '') }];
    first.dom.draw(items, 'a');
    second.dom.draw(items, null);

    expect(highlights.size).toBe(4);
    expect([...highlights.values()].map((set) => set.size)).toStrictEqual([1, 1, 1, 0]);

    first.dom.destroy();

    expect(highlights.size).toBe(2);

    second.dom.destroy();

    expect(highlights.size).toBe(0);
  });

  it('offers annotation only for enabled, unambiguous HTTP images', () => {
    const { root, dom, onSelect, onActivate } = mount(
      '<img src="/photo.png" alt="photo"><img src="data:,bad"><img src="/a"><img src="/a">',
      true,
    );
    const images = root.querySelectorAll('img');
    images[1].click();
    images[2].click();

    expect(onSelect).not.toHaveBeenCalled();

    images[0].click();

    expect(onSelect.mock.lastCall?.[0]).toStrictEqual({
      version: 1,
      image: { src: images[0].src, alt: 'photo' },
    });

    dom.draw(
      [{ id: 'p', anchor: { version: 1, image: { src: '/photo.png', alt: 'photo' } } }],
      null,
    );
    images[0].click();

    expect(onActivate).toHaveBeenCalledWith(['p']);
    expect(onSelect.mock.lastCall?.[0]).toMatchObject({ image: { src: images[0].src } });

    const disabled = mount('<img src="/photo.png">');
    disabled.root.querySelector('img')!.click();

    expect(disabled.onSelect).not.toHaveBeenCalled();
  });

  it('updates on scrolling, resize and article edits and disconnects on destroy', async () => {
    const { root, dom, onLayout } = mount('article');
    dom.draw([{ id: 'text', anchor: quote('', 'article', '') }], null);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() => expect(onLayout).toHaveBeenCalledTimes(1));
    root.textContent = 'other';
    await vi.waitFor(() => expect(dom.rect('text')).toBeNull());
    dom.destroy();
    window.dispatchEvent(new Event('scroll'));
    root.textContent = 'article';
    await new Promise<number>((resolve) => {
      requestAnimationFrame(resolve);
    });

    expect(onLayout).toHaveBeenCalledTimes(2);
  });

  it('removes a highlight when its text becomes excluded', async () => {
    const { root, dom } = mount('<span>article</span>');
    dom.draw([{ id: 'text', anchor: quote('', 'article', '') }], null);

    expect(dom.rect('text')).toBe(box);

    root.querySelector('span')!.dataset.private = '';
    await vi.waitFor(() => expect(dom.rect('text')).toBeNull());
  });
});
