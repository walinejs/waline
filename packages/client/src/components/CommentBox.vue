<script setup lang="ts">
//
import { useDebounceFn, useEventListener, watchImmediate } from '@vueuse/core';
import type { WalineComment, WalineCommentData, UserInfo } from '@waline/api';
import { addComment, login, solvePow, updateComment } from '@waline/api';
import { getCaptchaFields } from '@waline/api/captcha';
import autosize from 'autosize';
import type { DeepReadonly, CSSProperties, Ref } from 'vue';
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useId,
  useTemplateRef,
  watch,
} from 'vue';

import {
  commentsKey,
  useEditor,
  useEditorActions,
  useUserInfo,
  useUserMeta,
} from '../composables/index.js';
import { annotationKey, configKey } from '../config/index.js';
import { pageSignalKey, pluginKey } from '../plugin/context.js';
import { PluginSlot } from '../plugin/PluginSlot.js';
import type { WalineSearchResult } from '../typings/index.js';
import type { CommentOperation, CommentSubmitHandler } from '../utils/commentSubmission.js';
import type { WalineEmojiConfig } from '../utils/index.js';
import {
  getEmojisInfo,
  getImageFromDataTransfer,
  getWordNumber,
  isValidEmail,
  parseEmoji,
  parseMarkdown,
  sameId,
  userAgent,
} from '../utils/index.js';
import { getThreadMetadata } from '../utils/thread.js';
import {
  CloseIcon,
  EmojiIcon,
  GifIcon,
  ImageIcon,
  LoadingIcon,
  MarkdownIcon,
  PreviewIcon,
} from './Icons.js';
import ImageWall from './ImageWall.vue';

// oxlint-disable-next-line vue/define-props-destructuring
const props = defineProps<{
  /** Draft owned by the current editing session. */
  draft?: Ref<string> | null;
  /** Current comment to be edited */
  edit?: WalineComment | null;
  /** Root comment id */
  rootId?: string | number;
  /** Comment being replied to */
  reply?: WalineComment | null;
  onSubmitResult: CommentSubmitHandler;
}>();

const emit = defineEmits<(event: 'cancelEdit' | 'cancelReply') => void>();

// oxlint-disable-next-line typescript/no-non-null-assertion
const config = inject(configKey)!;

const panel = inject(annotationKey, null);
const plugins = inject(pluginKey, null);
const pageSignal = inject(pageSignalKey, null);
const comments = inject(commentsKey, null);
const idPrefix = panel ? `wl-annotation-${useId()}` : 'wl';
const captcha = useTemplateRef<HTMLElement>('captcha');
const editor = props.draft ?? useEditor(props.edit, Boolean(panel), config.value.site_id);
const submission = shallowRef<AbortController>();
const verification = shallowRef<AbortController>();

onBeforeUnmount(() => submission.value?.abort());

const userMeta = useUserMeta();
const userInfo = useUserInfo();

const inputRefs = ref<Record<string, HTMLInputElement>>({});
const textAreaRef = useTemplateRef<HTMLTextAreaElement>('textarea');
const imageUploaderRef = useTemplateRef<HTMLInputElement>('image-uploader');
const emojiButtonRef = useTemplateRef<HTMLDivElement>('emoji-button');
const emojiPopupRef = useTemplateRef<HTMLDivElement>('emoji-popup');
const gifButtonRef = useTemplateRef<HTMLDivElement>('gif-button');
const gifPopupRef = useTemplateRef<HTMLDivElement>('gif-popup');
const gifSearchRef = useTemplateRef<HTMLInputElement>('gif-search');

const emoji = ref<DeepReadonly<WalineEmojiConfig>>({ tabs: [], map: {} });
const emojiTabIndex = ref(0);
const showEmoji = ref(false);
const previewEmoji = ref('');
const previewStyle = ref<CSSProperties>({});
let leaveTimer: ReturnType<typeof setTimeout>;

const onEmojiHover = (event: MouseEvent, key: string): void => {
  clearTimeout(leaveTimer);
  previewEmoji.value = key;

  const target = event.currentTarget as HTMLElement | null;
  const popup = emojiPopupRef.value;

  if (target && popup) {
    const targetRect = target.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();

    previewStyle.value = {
      left: `${targetRect.left - popupRect.left + targetRect.width / 2}px`,
      top: `${targetRect.top - popupRect.top}px`,
      transform: 'translate(-50%, -100%)',
    };
  }
};

const onEmojiLeave = (): void => {
  leaveTimer = setTimeout(() => {
    previewEmoji.value = '';
  }, 50);
};

const showGif = ref(false);
const showPreview = ref(false);
const previewText = ref('');
const wordNumber = computed(() => getWordNumber(editor.value));

const searchResults = reactive({
  loading: true,
  list: [] as WalineSearchResult,
});

const wordLimit = computed(() => {
  const limit = config.value.wordLimit;

  return limit && (wordNumber.value < limit[0] ? limit[0] : limit[1]);
});
const withinLimit = (count: number): boolean => {
  const limit = config.value.wordLimit;

  return !limit || (count >= limit[0] && count <= limit[1]);
};
const uploads = ref(0);
const isSubmitting = computed(() => uploads.value > 0 || Boolean(submission.value));

const isImageListEnd = ref(false);

const locale = computed(() => config.value.locale);

const isLogin = computed(() => Boolean(userInfo.value.token));

const canUploadImage = computed(() => config.value.imageUploader != null);

const recipient = computed(() => (props.edit ?? props.reply)?.nick);
const operation = computed<CommentOperation>(() => {
  if (props.edit) return { type: 'edit', id: props.edit.id };

  return { type: props.reply && props.rootId != null ? 'reply' : 'post' };
});

const canSubmit = computed(() => {
  if (!props.edit) return config.value.login !== 'force' || isLogin.value;

  return (
    isLogin.value &&
    (userInfo.value.type === 'administrator' || sameId(userInfo.value.id, props.edit.user_id))
  );
});

const enabled = computed(() => canSubmit.value && !isSubmitting.value);
const { insert, editorActions, revision } = useEditorActions(editor, textAreaRef, enabled);
const editorSlot = computed(() => ({
  editor: editorActions,
  operation: operation.value.type,
  enabled: enabled.value,
}));

defineExpose({ focus: editorActions.focus });

const uploadImage = async (file: File): Promise<void> => {
  const uploadText = `![${config.value.locale.uploading} ${file.name}]()`;

  insert(uploadText);
  uploads.value += 1;

  try {
    // oxlint-disable-next-line typescript/no-non-null-assertion
    const url = await config.value.imageUploader!(file);

    editor.value = editor.value.replace(uploadText, `\r\n![${file.name}](${url})`);
  } catch (err) {
    alert((err as Error).message);
    editor.value = editor.value.replace(uploadText, '');
  } finally {
    uploads.value -= 1;
  }
};

const onEditorDrop = (event: DragEvent): void => {
  if (event.dataTransfer?.items) {
    const file = getImageFromDataTransfer(event.dataTransfer.items);

    if (file && canUploadImage.value) {
      void uploadImage(file);
      event.preventDefault();
    }
  }
};

const onEditorPaste = (event: ClipboardEvent): void => {
  if (event.clipboardData) {
    const file = getImageFromDataTransfer(event.clipboardData.items);

    if (file && canUploadImage.value) {
      void uploadImage(file);
    }
  }
};

const onImageChange = (): void => {
  // oxlint-disable-next-line typescript/no-non-null-assertion
  const inputElement = imageUploaderRef.value!;

  if (inputElement.files && canUploadImage.value) {
    void uploadImage(inputElement.files[0]).then(() => {
      // clear input so a same image can be uploaded later
      inputElement.value = '';
    });
  }
};

const syncUserMeta = ({ link, mail, nick }: Partial<WalineCommentData>): void => {
  userMeta.value = {
    nick: nick ?? '',
    mail: mail ?? '',
    link: link ?? '',
  };
};

const onLoginChange = (): void => {
  // Plugin and annotation hosts also watch for session changes in other tabs.
  if (!plugins && !config.value.annotation) void comments?.refresh();
};

const onLogout = (): void => {
  userInfo.value = {};
  onLoginChange();
};

const validateText = (text: string): boolean => {
  if (!text.trim()) {
    textAreaRef.value?.focus();

    return false;
  }

  const { wordLimit: limit } = config.value;
  const count = getWordNumber(text);
  if (limit && !withinLimit(count)) {
    alert(
      locale.value.wordHint
        .replace('$0', limit[0].toString())
        .replace('$1', limit[1].toString())
        .replace('$2', count.toString()),
    );

    return false;
  }

  return true;
};

const setAuthor = (comment: WalineCommentData): boolean => {
  const { requiredMeta } = config.value;
  if (userInfo.value.token) {
    // https://github.com/walinejs/waline/issues/2163
    comment.nick = userInfo.value.display_name;
    comment.mail = userInfo.value.email;
    comment.link = userInfo.value.url ?? '';
  } else {
    if (requiredMeta.includes('nick') && !comment.nick) {
      inputRefs.value.nick.focus();
      alert(locale.value.nickError);

      return false;
    }

    if (
      (requiredMeta.includes('mail') && !comment.mail) ||
      (comment.mail && !isValidEmail(comment.mail))
    ) {
      inputRefs.value.mail.focus();
      alert(locale.value.mailError);

      return false;
    }

    comment.nick ||= locale.value.anonymous;
  }

  syncUserMeta(comment);

  return true;
};

// oxlint-disable-next-line complexity, max-statements
const submitComment = async (): Promise<void> => {
  const page = pageSignal?.value;
  if (isSubmitting.value || page?.aborted) return;

  const { edit, reply, rootId, onSubmitResult } = props;
  const submitted = operation.value;
  const submittedRevision = revision.value;
  const { token } = userInfo.value;
  const settings = config.value;
  const { serverURL, site_id, lang, pow, identifier, annotation } = settings;
  const anchor = submitted.type === 'post' ? panel?.anchor.value : undefined;
  const markdown = panel?.markdown.value;
  const comment: WalineCommentData = {
    comment: editor.value,
    nick: userMeta.value.nick,
    mail: userMeta.value.mail,
    link: userMeta.value.link,
    identifier,
    ua: '',
  };

  const controller = new AbortController();
  const { signal } = controller;
  let sent = false;
  const finish = (): void => {
    if (submission.value === controller) {
      submission.value = undefined;
      verification.value = undefined;
    }
  };
  const cancel = (): void => {
    controller.abort();
    finish();
  };

  submission.value = controller;
  page?.addEventListener('abort', cancel, { signal });

  try {
    if (plugins) {
      comment.comment = await plugins.beforeSubmit({
        text: comment.comment,
        operation: submitted.type,
        signal,
      });
    }
    if (signal.aborted || !validateText(comment.comment) || !canSubmit.value) return;

    if (submitted.type !== 'edit') {
      if (!setAuthor(comment)) return;
      comment.thread = getThreadMetadata(settings.page);
    }

    comment.comment = parseEmoji(comment.comment, emoji.value.map);
    if (annotation && anchor) {
      if (markdown) {
        comment.comment = annotation.encodeQuote(anchor, comment.comment);
      } else {
        comment.anchor = anchor;
      }
    }
    if (annotation && edit && 'anchor' in edit && edit.anchor && annotation.isMarkdownQuote(edit)) {
      comment.comment = annotation.encodeQuote(edit.anchor, comment.comment);
    }
    if (submitted.type === 'reply') {
      comment.pid = reply?.id;
      comment.rid = rootId;
    }

    comment.ua = await userAgent();
    if (signal.aborted) return;

    if (submitted.type !== 'edit' && !token) {
      verification.value = controller;
      Object.assign(comment, await getCaptchaFields(settings, captcha.value, 'social', signal));
      if (pow) comment.pow = await solvePow(serverURL, signal);
      signal.throwIfAborted();
      verification.value = undefined;
    }

    if (token !== userInfo.value.token || !canSubmit.value) return;
    const options = { serverURL, site_id, lang, token, comment };
    sent = true;
    const response = await (submitted.type === 'edit'
      ? updateComment({ id: submitted.id, ...options })
      : addComment(options));

    if (page?.aborted) return;

    if (response.errno === 401 && token && token === userInfo.value.token) {
      onLogout();
      alert(locale.value.sessionExpired ?? locale.value.login);

      return;
    }

    if (response.errmsg) {
      alert(response.errmsg);

      return;
    }

    // The editor can unmount while saving, so apply the result via the captured callback.
    onSubmitResult({
      operation: submitted,
      // oxlint-disable-next-line typescript/no-non-null-assertion
      comment: response.data!,
      identifier,
      serverURL,
      site_id,
      ...(anchor ? { anchor } : {}),
    });

    // Even an edit back to the submitted text represents a newer draft.
    if (signal.aborted || revision.value !== submittedRevision) return;

    editor.value = '';
    previewText.value = '';

    // Ensure changes are applied to the DOM before cancelling the editor. See #2371.
    await nextTick();

    if (signal.aborted) return;

    if (submitted.type === 'reply') emit('cancelReply');
    if (submitted.type === 'edit') emit('cancelEdit');
  } catch (err: unknown) {
    if (page?.aborted || (!sent && signal.aborted)) return;

    alert(err instanceof Error ? err.message : String(err));
  } finally {
    page?.removeEventListener('abort', cancel);
    finish();
  }
};

const onEditorKeyDown = ({ key, ctrlKey, metaKey }: KeyboardEvent): void => {
  // submit comment when pressing cmd|ctrl + enter
  if ((ctrlKey || metaKey) && key === 'Enter') {
    void submitComment();
  }
};

const onLogin = (event: Event): void => {
  event.preventDefault();
  const { lang, serverURL } = config.value;

  const page = pageSignal?.value;
  void login({
    serverURL,
    lang,
  }).then((data) => {
    if (page?.aborted) return;
    userInfo.value = data;
    syncUserMeta({ nick: data.display_name, mail: data.email, link: data.url });
    onLoginChange();
  });
};

const onProfile = (event: Event): void => {
  event.preventDefault();

  const { lang, serverURL } = config.value;

  const width = 1200;
  const height = 720;
  const left = (window.innerWidth - width) / 2;
  const top = (window.innerHeight - height) / 2;
  const query = new URLSearchParams({
    lng: lang,
    token: userInfo.value.token,
  });
  const handler = window.open(
    `${serverURL}/ui/profile?${query.toString()}`,
    '_blank',
    `width=${width},height=${height},left=${left},top=${top},scrollbars=no,resizable=no,status=no,location=no,toolbar=no,menubar=no`,
  );

  handler?.postMessage({ type: 'TOKEN', data: userInfo.value.token }, '*');
};

const popupHandler = (event: MouseEvent): void => {
  if (
    !emojiButtonRef.value?.contains(event.target as Node) &&
    !emojiPopupRef.value?.contains(event.target as Node)
  ) {
    showEmoji.value = false;
  }

  if (
    !gifButtonRef.value?.contains(event.target as Node) &&
    !gifPopupRef.value?.contains(event.target as Node)
  ) {
    showGif.value = false;
  }
};

const onImageWallScroll = async (event: Event): Promise<void> => {
  const { scrollTop, clientHeight, scrollHeight } = event.target as HTMLDivElement;
  const percent = (clientHeight + scrollTop) / scrollHeight;
  // oxlint-disable-next-line typescript/no-non-null-assertion
  const searchOptions = config.value.search!;
  const keyword = gifSearchRef.value?.value ?? '';

  if (percent < 0.9 || searchResults.loading || isImageListEnd.value) {
    return;
  }

  searchResults.loading = true;

  try {
    const nextPage =
      searchOptions.more && searchResults.list.length > 0
        ? await searchOptions.more(keyword, searchResults.list.length)
        : await searchOptions.search(keyword);

    if (nextPage.length > 0) {
      searchResults.list = [...searchResults.list, ...nextPage];
    } else {
      isImageListEnd.value = true;
    }
  } catch {
    // Keep the current results and retry on the next scroll.
  } finally {
    searchResults.loading = false;
  }

  setTimeout(() => {
    (event.target as HTMLDivElement).scrollTop = scrollTop;
  }, 50);
};

const onGifSearch = useDebounceFn((event: Event) => {
  searchResults.list = [];
  isImageListEnd.value = false;
  void onImageWallScroll(event);
}, 300);

useEventListener('click', popupHandler);
useEventListener('message', ({ data }: { data: { type: 'profile'; data: UserInfo } }) => {
  if (data?.type !== 'profile') {
    return;
  }

  userInfo.value = { ...userInfo.value, ...data.data };
  syncUserMeta({
    nick: userInfo.value.display_name,
    mail: userInfo.value.email,
    link: userInfo.value.url,
  });
});

// watch gif
watch(showGif, async (value) => {
  if (!value) {
    return;
  }

  // oxlint-disable-next-line typescript/no-non-null-assertion
  const searchOptions = config.value.search!;

  // clear input
  if (gifSearchRef.value) {
    gifSearchRef.value.value = '';
  }

  // set loading state
  searchResults.loading = true;

  // display default results
  searchResults.list = await (searchOptions.default?.() ?? searchOptions.search(''));

  // clear loading state
  searchResults.loading = false;
});

// An edit can contain another author's raw Markdown. Only preview edits
// when the signed-in user owns the comment.
const canPreview = computed(() => !props.edit || sameId(props.edit.user_id, userInfo.value.id));

const updatePreview = (value: string): void => {
  if (!canPreview.value) {
    previewText.value = '';

    return;
  }

  const { highlighter, texRenderer } = config.value;

  previewText.value = parseMarkdown(value, {
    emojiMap: emoji.value.map,
    highlighter,
    texRenderer,
  });
};

const updatePreviewDebounced = useDebounceFn(() => updatePreview(editor.value), 150);

onMounted(() => {
  // watch editor
  watchImmediate(
    () => editor.value,
    (value) => {
      if (showPreview.value) updatePreviewDebounced();

      // oxlint-disable-next-line typescript/no-non-null-assertion
      if (value) autosize(textAreaRef.value!);
      // oxlint-disable-next-line typescript/no-non-null-assertion
      else autosize.destroy(textAreaRef.value!);
    },
  );

  watch(showPreview, (visible) => {
    if (visible) updatePreview(editor.value);
  });

  // watch emoji value change
  watchImmediate(
    () => config.value.emoji,
    async (emojiConfig) => {
      emoji.value = await getEmojisInfo(emojiConfig);
    },
  );
});
</script>

<template>
  <div :key="userInfo.token" class="wl-comment">
    <div v-if="config.login !== 'disable' && isLogin && !edit" class="wl-login-info">
      <div class="wl-avatar">
        <button type="submit" class="wl-logout-btn" :title="locale.logout" @click="onLogout">
          <CloseIcon :size="14" />
        </button>

        <a
          href="#"
          class="wl-login-nick"
          aria-label="Profile"
          :title="locale.profile"
          @click="onProfile"
        >
          <img :src="userInfo.avatar" alt="avatar" />
        </a>
      </div>

      <a
        href="#"
        class="wl-login-nick"
        aria-label="Profile"
        :title="locale.profile"
        @click="onProfile"
        v-text="userInfo.display_name"
      />
    </div>

    <div class="wl-panel">
      <div
        v-if="config.login !== 'force' && config.meta.length && !isLogin"
        class="wl-header"
        :class="`item${config.meta.length}`"
      >
        <div v-for="kind in config.meta" :key="kind" class="wl-header-item">
          <label
            :for="`${idPrefix}-${kind}`"
            v-text="
              locale[kind] +
              (config.requiredMeta.includes(kind) || !config.requiredMeta.length
                ? ''
                : `(${locale.optional})`)
            "
          />

          <input
            :id="`${idPrefix}-${kind}`"
            :ref="
              (element) => {
                if (element) inputRefs[kind] = element as HTMLInputElement;
              }
            "
            v-model="userMeta[kind]"
            class="wl-input"
            :class="`wl-${kind}`"
            :name="kind"
            :type="kind === 'mail' ? 'email' : 'text'"
          />
        </div>
      </div>

      <PluginSlot
        v-if="plugins?.hasSlot('editor.beforeInput')"
        name="editor.beforeInput"
        :data="editorSlot"
      />

      <textarea
        :id="`${idPrefix}-edit`"
        ref="textarea"
        v-model="editor"
        class="wl-editor"
        :aria-label="locale.placeholder"
        :placeholder="recipient ? `@${recipient}` : locale.placeholder"
        @keydown="onEditorKeyDown"
        @drop="onEditorDrop"
        @paste="onEditorPaste"
      />

      <PluginSlot
        v-if="plugins?.hasSlot('editor.afterInput')"
        name="editor.afterInput"
        :data="editorSlot"
      />

      <div v-if="canPreview" v-show="showPreview" class="wl-preview">
        <hr />

        <h4>{{ locale.preview }}:</h4>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="wl-content" v-html="previewText" />
      </div>

      <div ref="captcha" class="wl-captcha-container" />

      <div class="wl-footer">
        <div class="wl-actions">
          <a
            href="https://guides.github.com/features/mastering-markdown/"
            title="Markdown Guide"
            aria-label="Markdown is supported"
            class="wl-action"
            target="_blank"
            rel="noopener noreferrer"
          >
            <MarkdownIcon />
          </a>

          <button
            v-show="emoji.tabs.length"
            ref="emoji-button"
            type="button"
            class="wl-action"
            :class="{ active: showEmoji }"
            :title="locale.emoji"
            @click="showEmoji = !showEmoji"
          >
            <EmojiIcon />
          </button>

          <button
            v-if="config.search"
            ref="gif-button"
            type="button"
            class="wl-action"
            :class="{ active: showGif }"
            :title="locale.gif"
            @click="showGif = !showGif"
          >
            <GifIcon />
          </button>

          <input
            :id="`${idPrefix}-image-upload`"
            ref="image-uploader"
            class="upload"
            aria-hidden="true"
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.bmp,.gif"
            @change="onImageChange"
          />

          <label
            v-if="canUploadImage"
            :for="`${idPrefix}-image-upload`"
            class="wl-action"
            :title="locale.uploadImage"
            :aria-label="locale.uploadImage"
          >
            <ImageIcon />
          </label>

          <button
            v-if="canPreview"
            type="button"
            class="wl-action"
            :class="{ active: showPreview }"
            :title="locale.preview"
            @click="showPreview = !showPreview"
          >
            <PreviewIcon />
          </button>

          <PluginSlot
            v-if="plugins?.hasSlot('editor.toolbar')"
            name="editor.toolbar"
            :data="editorSlot"
          />
        </div>

        <div class="wl-info">
          <div class="wl-text-number">
            {{ wordNumber }}

            <span v-if="config.wordLimit">
              &nbsp;/&nbsp;
              <span :class="{ illegal: !withinLimit(wordNumber) }" v-text="wordLimit" />
            </span>

            &nbsp;{{ locale.word }}
          </div>

          <button
            v-if="config.login !== 'disable' && !isLogin"
            type="button"
            class="wl-btn"
            @click="onLogin"
            v-text="locale.login"
          />

          <button
            v-if="verification && (config.captcha || config.turnstileKey || config.recaptchaV3Key)"
            type="button"
            class="wl-btn wl-captcha-cancel"
            @click="verification.abort()"
            v-text="locale.annotationClose ?? 'Close'"
          />
          <button
            v-else-if="config.login !== 'force' || isLogin"
            type="submit"
            class="primary wl-btn"
            title="Cmd|Ctrl + Enter"
            :disabled="isSubmitting"
            @click="submitComment"
          >
            <LoadingIcon v-if="isSubmitting" :size="16" />

            <template v-else>
              {{ locale.submit }}
            </template>
          </button>
        </div>

        <div ref="gif-popup" class="wl-gif-popup" :class="{ display: showGif }">
          <input
            ref="gif-search"
            type="text"
            :placeholder="locale.gifSearchPlaceholder"
            @input="onGifSearch"
          />

          <ImageWall
            v-if="searchResults.list.length"
            :items="searchResults.list"
            :column-width="200"
            :gap="6"
            @insert="insert($event)"
            @scroll="onImageWallScroll"
          />

          <div v-if="searchResults.loading" class="wl-loading">
            <LoadingIcon :size="30" />
          </div>
        </div>

        <div ref="emoji-popup" class="wl-emoji-popup" :class="{ display: showEmoji }">
          <template v-for="(emojiItem, index) in emoji.tabs" :key="emojiItem.name">
            <div v-if="index === emojiTabIndex" class="wl-tab-wrapper" @scroll="onEmojiLeave">
              <button
                v-for="key in emojiItem.items"
                :key="key"
                type="button"
                :title="key"
                @click="insert(`:${key}:`)"
                @mouseenter="onEmojiHover($event, key)"
                @mouseleave="onEmojiLeave"
              >
                <img
                  v-if="showEmoji"
                  class="wl-emoji"
                  :src="emoji.map[key]"
                  :alt="key"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </button>
            </div>
          </template>

          <div>
            <img
              v-if="previewEmoji"
              class="wl-emoji-preview"
              :src="emoji.map[previewEmoji]"
              alt="preview"
              loading="lazy"
              referrerPolicy="no-referrer"
              :style="previewStyle"
            />
          </div>

          <div v-if="emoji.tabs.length > 1" class="wl-tabs">
            <button
              v-for="(emojiItem, index) in emoji.tabs"
              :key="emojiItem.name"
              type="button"
              class="wl-tab"
              :class="{ active: emojiTabIndex === index }"
              @click="emojiTabIndex = index"
            >
              <img
                class="wl-emoji"
                :src="emojiItem.icon"
                :alt="emojiItem.name"
                :title="emojiItem.name"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </button>
          </div>
        </div>
      </div>
    </div>

    <button
      v-if="reply || edit"
      type="button"
      class="wl-close"
      :title="locale.cancelReply"
      @click="reply ? emit('cancelReply') : emit('cancelEdit')"
    >
      <CloseIcon :size="24" />
    </button>
  </div>
</template>
