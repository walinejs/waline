import type { WalineProps } from '@waline/client';
import { Waline } from '@waline/client/component';
import { createApp, h, shallowReactive } from 'vue';

export function init({ el, ...options }: WalineProps & { el: string }) {
  const props = shallowReactive(options);
  const app = createApp(() => h(Waline, props));
  app.mount(el);

  return {
    update(patch: Partial<Omit<WalineProps, 'plugins'>>) {
      Object.assign(props, patch);
    },
  };
}
