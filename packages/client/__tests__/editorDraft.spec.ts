// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { nextTick } from 'vue';

import { useEditor } from '../src/composables/inputs.js';

describe('comment editor drafts', () => {
  it('keeps edit text out of the saved comment draft', async () => {
    const first = useEditor({ orig: 'First comment' });
    const second = useEditor({ orig: 'Second comment' });

    expect(localStorage).toHaveLength(0);

    const main = useEditor();

    main.value = 'My draft';
    await nextTick();

    expect(first.value).toBe('First comment');
    expect(second.value).toBe('Second comment');

    first.value = 'Edited first comment';
    await nextTick();

    expect(second.value).toBe('Second comment');
    expect(main.value).toBe('My draft');
    expect(useEditor().value).toBe('My draft');

    first.value = '';
    await nextTick();

    expect(useEditor().value).toBe('My draft');
  });
});
