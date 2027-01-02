import type { VNodeChild } from 'vue';
import { defineComponent, h, inject, onErrorCaptured, ref } from 'vue';

import { pluginKey } from './context.js';
import { reportPluginError } from './registry.js';
import type { WalinePluginSlotProps } from './types.js';

type SlotProps = Omit<WalinePluginSlotProps, 'root.overlay'> & {
  'root.overlay': Pick<WalinePluginSlotProps['root.overlay'], 'mount'>;
};

const Boundary = defineComponent(
  (props: { name: string }, { slots }) => {
    const failed = ref(false);

    onErrorCaptured((reason) => {
      failed.value = true;
      reportPluginError(props.name, reason);

      return false;
    });

    return function render(): VNodeChild {
      return failed.value ? null : slots.default?.();
    };
  },
  { props: ['name'] },
);

export const PluginSlot = defineComponent(
  <Slot extends keyof SlotProps>(props: { name: Slot; data: SlotProps[Slot] }) => {
    const registry = inject(pluginKey, null);

    return (): VNodeChild =>
      registry?.entries.flatMap(({ name, editor, slots }) => {
        const render = slots?.[props.name];
        if (!render) return [];

        return h(Boundary, { key: name, name }, () => {
          const data = props.name === 'root.overlay' ? { ...props.data, editor } : props.data;

          // The render callback itself must be a child of the error boundary.
          return h(render, data as WalinePluginSlotProps[Slot]);
        });
      });
  },
  { props: ['name', 'data'] },
);
