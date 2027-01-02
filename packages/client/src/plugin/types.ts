import type { WalineComment, WalineRootComment } from '@waline/api';
import type { Component, DeepReadonly, VNodeChild, computed, h, ref } from 'vue';

export type WalinePluginOperation = 'post' | 'reply' | 'edit';

export interface WalinePluginPage {
  readonly identifier: string;
  readonly site_id?: string;
  readonly serverURL: string;
  /** The requested tag, including languages not bundled with Waline. */
  readonly lang: string;
  /** Replaced on navigation and identity changes. */
  readonly signal: AbortSignal;
}

export interface WalinePluginViewer {
  readonly signedIn: boolean;
  readonly canPost: boolean;
  readonly canModerate: boolean;
}

export interface WalinePluginEditor {
  focus: () => void;
  insertText: (text: string) => void;
  wrapSelection: (before: string, after: string) => void;
}

export interface WalinePluginEditorHost {
  open: (options: { target: HTMLElement; draftKey: string }) => {
    focus: () => void;
    close: () => void;
  };
}

export interface WalinePluginSummary {
  readonly count: number;
  readonly currentPage: number;
  readonly totalPages: number;
}

type CommentList = DeepReadonly<WalineRootComment[]>;

export interface WalinePluginContext {
  readonly runtime: {
    // oxlint-disable-next-line id-length
    h: typeof h;
    ref: typeof ref;
    computed: typeof computed;
  };
  readonly page: WalinePluginPage;
  readonly viewer: WalinePluginViewer;
  readonly comments: {
    readonly list: CommentList;
    refresh: () => Promise<void>;
  };
  readonly editor: WalinePluginEditorHost;
  readonly components: {
    readonly CommentList: Component<{ comments: CommentList }>;
  };
  // oxlint-disable-next-line id-length
  t: (key: string) => string;
  onDispose: (cleanup: () => void) => void;
}

interface RootSlot {
  readonly page: WalinePluginPage;
  readonly summary: WalinePluginSummary;
}

interface EditorSlot {
  readonly editor: WalinePluginEditor;
  readonly operation: WalinePluginOperation;
  readonly enabled: boolean;
}

interface CommentSlot {
  readonly comment: DeepReadonly<WalineComment>;
  readonly rootId: WalineComment['id'];
}

export interface WalinePluginSlotProps {
  'root.before': RootSlot;
  'root.after': RootSlot;
  'root.overlay': { readonly mount: HTMLElement; readonly editor: WalinePluginEditorHost };
  'editor.beforeInput': EditorSlot;
  'editor.afterInput': EditorSlot;
  'editor.toolbar': EditorSlot;
  'comment.beforeContent': CommentSlot;
  'comment.afterContent': CommentSlot;
  'comment.actions': CommentSlot & {
    readonly actions: Readonly<Record<'reply' | 'like' | 'edit' | 'delete', boolean>>;
  };
}

export type WalinePluginSlots = {
  [Slot in keyof WalinePluginSlotProps]?: (props: WalinePluginSlotProps[Slot]) => VNodeChild;
};

type MaybePromise<T> = T | Promise<T>;

export interface WalinePluginSubmission {
  readonly text: string;
  readonly operation: WalinePluginOperation;
  readonly signal: AbortSignal;
}

export interface WalinePluginHooks {
  beforeSubmit?: (
    input: WalinePluginSubmission,
  ) => MaybePromise<{ text: string } | { cancel: true; message: string } | void>;
  onMounted?: () => MaybePromise<void>;
  onPageChange?: (page: WalinePluginPage) => MaybePromise<void>;
  onSessionChange?: (viewer: WalinePluginViewer) => MaybePromise<void>;
  afterFetch?: (summary: WalinePluginSummary) => MaybePromise<void>;
  afterSubmit?: (result: {
    readonly operation: WalinePluginOperation;
    readonly comment: DeepReadonly<WalineComment>;
  }) => MaybePromise<void>;
  afterDelete?: (comment: DeepReadonly<WalineComment>) => MaybePromise<void>;
}

/** Experimental. Each mounted comment section calls setup synchronously, once. */
export interface WalinePlugin {
  readonly name: string;
  readonly apiVersion: 1;
  readonly locales?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  setup: (ctx: WalinePluginContext) => {
    slots?: WalinePluginSlots;
    hooks?: WalinePluginHooks;
  } | void;
}
