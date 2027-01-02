<script setup lang="ts">
import { useStyleTag } from '@vueuse/core';
import type { WalineComment, WalineRootComment } from '@waline/api';
import { getCommentRssUrl } from '@waline/api';
import type { DeepReadonly } from 'vue';
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  readonly,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';

import {
  commentsKey,
  editorSessionsKey,
  useComments,
  useEditorSessions,
  useUserInfo,
} from '../composables/index.js';
import { configKey, sortingMethods } from '../config/index.js';
import type { PluginRegistry, WalinePluginPage, WalinePluginViewer } from '../plugin/index.js';
import { createPluginRegistry, pageSignalKey, pluginKey, PluginSlot } from '../plugin/index.js';
import type { WalineProps } from '../typings/index.js';
import { getConfig, getDarkStyle, isRecordId } from '../utils/index.js';
import { version } from '../version.js';
import AnnotationLayer from './AnnotationLayer.vue';
import ArticleReaction from './ArticleReaction.vue';
import CommentBox from './CommentBox.vue';
import CommentCard from './CommentCard.vue';
import CommentList from './CommentList.vue';
import { LoadingIcon, RssIcon } from './Icons.js';

// oxlint-disable-next-line vue/define-props-destructuring
const props = defineProps<WalineProps>();
const config = computed(() => getConfig(props as WalineProps));
const userInfo = useUserInfo();
const mount = useTemplateRef<HTMLElement>('mount');
const layer = useTemplateRef<InstanceType<typeof AnnotationLayer>>('annotations');
const external = useTemplateRef<InstanceType<typeof CommentBox>>('external');
const i18n = computed(() => config.value.locale);
const dir = computed(() => (/^ar(?:-|$)/iu.test(config.value.lang) ? 'rtl' : undefined));
const darkmodeStyle = computed(() => getDarkStyle(config.value.dark));
useStyleTag(darkmodeStyle, { id: 'waline-darkmode' });

const scope = shallowRef(new AbortController());
const signal = computed(() => scope.value.signal);
const page: WalinePluginPage = Object.freeze({
  get serverURL() {
    return config.value.serverURL;
  },
  get site_id() {
    return config.value.site_id;
  },
  get identifier() {
    return config.value.identifier;
  },
  get lang() {
    return props.lang ?? globalThis.navigator?.language ?? 'en-US';
  },
  get signal() {
    return signal.value;
  },
});
const viewer: WalinePluginViewer = Object.freeze({
  get signedIn() {
    return Boolean(userInfo.value.token);
  },
  get canPost() {
    return viewer.signedIn || config.value.login !== 'force';
  },
  get canModerate() {
    return userInfo.value.type === 'administrator';
  },
});

const host = { config, layer, signal, plugins: null as PluginRegistry | null };
const comments = useComments(host);
const { data, status, summary, sorting, error, report, submit, refresh, sortBy, loadMore } =
  comments;
const sessions = useEditorSessions(
  page,
  Boolean(props.plugins?.length),
  () => external.value?.focus(),
  () => {
    if (layer.value?.open) layer.value.close();
  },
);
const { inline, panel } = sessions;
// A refresh requested in setup or onMounted can share the initial read.
let initialRead: Promise<void> | undefined;
const refreshForPlugin = async (): Promise<void> => {
  if (initialRead) return refresh();
  await nextTick();

  return initialRead;
};
const plugins: PluginRegistry | null = props.plugins?.length
  ? createPluginRegistry(
      props.plugins,
      (name) => ({
        page,
        viewer,
        comments: {
          get list(): DeepReadonly<WalineRootComment[]> {
            return readonly(data.value);
          },
          refresh: refreshForPlugin,
        },
        editor: sessions.editor(name),
        components: { CommentList },
      }),
      () => props.locale?.plugins,
    )
  : null;

host.plugins = plugins;
provide(configKey, config);
provide(commentsKey, comments);
provide(editorSessionsKey, sessions);
provide(pageSignalKey, signal);
provide(pluginKey, plugins);

// A teleported editor may be outside the subtree that defines the site's theme.
const panelStyle = shallowRef<Record<string, string>>({});
if (plugins) {
  watch(
    [panel, mount, dir, darkmodeStyle],
    () => {
      if (!panel.value || !mount.value) return;
      const style = getComputedStyle(mount.value);
      const variables: Record<string, string> = { direction: style.direction };
      for (let index = 0; index < style.length; index += 1) {
        const key = style.item(index);
        if (key.startsWith('--waline-')) variables[key] = style.getPropertyValue(key);
      }
      panelStyle.value = variables;
    },
    { flush: 'post' },
  );
}

const panelEdit = shallowRef<WalineComment | null>(null);
const panelReply = shallowRef<WalineComment | null>(null);
const resetPanel = (): void => {
  error.value = '';
  panelReply.value = null;
  panelEdit.value = null;
  if (plugins && layer.value?.open) sessions.reset();
};

const onPanelEdit = (comment: WalineComment | null): void => {
  resetPanel();
  panelEdit.value = comment;
};
const onPanelReply = (comment: WalineComment | null): void => {
  resetPanel();
  panelReply.value = comment;
};

watch(
  [
    (): string => page.serverURL,
    (): string | undefined => page.site_id,
    (): string => page.identifier,
    (): string | undefined => userInfo.value.token,
    (): string | number | undefined => userInfo.value.id,
    (): WalineProps['annotation'] => props.annotation,
  ],
  ([server, site, id, token, user], [oldServer, oldSite, oldId, oldToken, oldUser]) => {
    const moved = server !== oldServer || site !== oldSite || id !== oldId;
    const changed = token !== oldToken || user !== oldUser;
    if (moved || changed) {
      scope.value.abort();
      scope.value = new AbortController();
    }
    // Plain instances refresh on their own login/logout events, as before.
    if (changed && !moved && !plugins && !config.value.annotation) return;
    resetPanel();
    if (changed && oldToken && (!token || oldUser !== user)) sessions.clear();
    else sessions.reset();
    void refresh();
    if (moved) plugins?.notify('onPageChange', page);
    if (changed) plugins?.notify('onSessionChange', viewer);
  },
);

onBeforeUnmount(() => {
  scope.value.abort();
  plugins?.dispose();
});

onMounted(async () => {
  plugins?.notify('onMounted');
  initialRead = refresh();
  const { signal } = scope.value;
  const qs = new URLSearchParams(location.search);
  const token = qs.get('token');

  if (!token) {
    return;
  }

  const resp = await fetch(`${config.value.serverURL}/api/token`, {
    ...(plugins ? { signal } : {}),
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
    .then((res) => res.json())
    .catch((err) => {
      if (signal.aborted) return {};
      // oxlint-disable-next-line no-console
      console.error(err);
      return {};
    });

  if (!signal.aborted && !resp.errno && isRecordId(resp?.data?.id)) {
    userInfo.value = { ...resp.data, token };
  }

  const url = new URL(window.location.href);
  if (url.searchParams.get('token') !== token) return;
  url.searchParams.delete('token');

  history.replaceState(
    null,
    '',
    url.pathname +
      (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') +
      url.hash,
  );
});
</script>

<template>
  <div :key="config.site_id" ref="mount" data-waline :dir="dir">
    <PluginSlot
      v-if="plugins?.hasSlot('root.before')"
      name="root.before"
      :data="{ page, summary }"
    />
    <div v-if="error" class="wl-operation" role="alert">
      <span v-text="error" />
    </div>

    <ArticleReaction />

    <AnnotationLayer
      v-if="config.annotation"
      :key="JSON.stringify([config.serverURL, config.identifier])"
      ref="annotations"
      :plugin="config.annotation"
      :comments="data"
      :dir="dir"
      :error="error"
      @panel="resetPanel"
      @error="report"
    >
      <template #composer>
        <div v-show="!panelReply && !panelEdit">
          <CommentBox :on-submit-result="submit" />
        </div>
      </template>
      <template #default="{ thread }">
        <div v-if="thread" class="wl-cards">
          <CommentCard
            :key="thread.id"
            :root-id="thread.id"
            :comment="thread"
            :reply="panelReply"
            :edit="panelEdit"
            @edit="onPanelEdit"
            @reply="onPanelReply"
          />
        </div>
      </template>
    </AnnotationLayer>
    <Teleport v-if="panel && !inline" :to="panel.target">
      <div data-waline :dir="dir" :style="panelStyle">
        <CommentBox
          ref="external"
          :key="panel.key"
          :draft="panel.draft"
          :on-submit-result="submit"
        />
      </div>
    </Teleport>
    <CommentBox v-else-if="!inline && !(plugins && layer?.open)" :on-submit-result="submit" />

    <div class="wl-meta-head">
      <div class="wl-count">
        <span v-if="summary.count" class="wl-num" v-text="summary.count" />
        {{ i18n.comment }}
      </div>

      <ul class="wl-sort">
        <li
          v-for="item in sortingMethods"
          :key="item"
          :class="[item === sorting ? 'active' : '']"
          role="button"
          tabindex="0"
          :aria-pressed="item === sorting"
          @click="sortBy(item)"
          @keydown.enter.prevent="sortBy(item)"
          @keydown.space.prevent="sortBy(item)"
        >
          {{ i18n[item] }}
        </li>
      </ul>
    </div>

    <CommentList :comments="data" />

    <div v-if="status === 'error'" class="wl-operation">
      <button type="button" class="wl-btn" @click="refresh" v-text="i18n.refresh" />
    </div>

    <div v-else-if="status === 'loading'" class="wl-loading">
      <LoadingIcon :size="30" />
    </div>

    <div v-else-if="!data.length" class="wl-empty" v-text="i18n.sofa" />

    <!-- Load more button -->
    <div v-else-if="summary.currentPage < summary.totalPages" class="wl-operation">
      <button type="button" class="wl-btn" @click="loadMore" v-text="i18n.more" />
    </div>

    <div class="wl-meta-foot" v-if="data.length || status !== 'loading'">
      <div v-if="!config.noRss" class="wl-rss">
        <a
          :href="
            getCommentRssUrl({
              serverURL: config.serverURL,
              site_id: config.site_id,
              identifier: config.identifier,
            })
          "
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="i18n.subPostComment"
        >
          <RssIcon />
          <span v-text="i18n.subPostComment" />
        </a>

        <a
          :href="getCommentRssUrl({ serverURL: config.serverURL, site_id: config.site_id })"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="i18n.subSiteComment"
        >
          <RssIcon />
          <span v-text="i18n.subSiteComment" />
        </a>
      </div>

      <!-- Copyright Information -->
      <div v-if="!config.noCopyright" class="wl-power">
        Powered by
        <a href="https://github.com/walinejs/waline" target="_blank" rel="noopener noreferrer">
          Waline
        </a>
        v{{ version }}
      </div>
    </div>
    <PluginSlot v-if="plugins?.hasSlot('root.after')" name="root.after" :data="{ page, summary }" />
    <PluginSlot
      v-if="mount && plugins?.hasSlot('root.overlay')"
      name="root.overlay"
      :data="{ mount }"
    />
  </div>
</template>
