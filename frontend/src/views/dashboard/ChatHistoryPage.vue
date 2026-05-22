<template>
  <div class="chat-history-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('chatHistory.title') }}</h2>
        <p class="page-desc">{{ $t('chatHistory.desc') }}</p>
      </div>
      <n-button ghost size="small" :loading="loading" @click="fetchSessions">
        <template #icon><n-icon :component="RefreshOutline" /></template>
        {{ $t('common.refresh') }}
      </n-button>
    </div>

    <!-- Filters -->
    <GlassCard class="card-enter" padding="16px" style="animation-delay: 60ms">
      <n-space>
        <n-input
          v-model:value="searchQuery"
          :placeholder="$t('chatHistory.searchPlaceholder')"
          clearable
          size="small"
          style="width: 240px;"
          @update:value="debouncedFetch"
        >
          <template #prefix><n-icon :component="SearchOutline" /></template>
        </n-input>
        <n-input
          v-model:value="userFilter"
          :placeholder="$t('chatHistory.userFilter')"
          clearable
          size="small"
          style="width: 160px;"
          @update:value="debouncedFetch"
        >
          <template #prefix><n-icon :component="PersonOutline" /></template>
        </n-input>
        <n-date-picker
          v-model:value="dateRange"
          type="daterange"
          size="small"
          clearable
          :shortcuts="dateShortcuts"
          style="width: 280px;"
          @update:value="debouncedFetch"
        />
      </n-space>
    </GlassCard>

    <!-- Sessions Table -->
    <GlassCard class="card-enter table-card" style="animation-delay: 120ms" padding="16px">
      <n-data-table
        :columns="columns"
        :data="sessions"
        :loading="loading"
        :bordered="false"
        :pagination="pagination"
        :remote="true"
        size="small"
        @update:page="handlePageChange"
        @update:page-size="handlePageSizeChange"
        :row-props="rowProps"
      />
    </GlassCard>

    <!-- Detail Drawer -->
    <n-drawer v-model:show="showDetail" :width="620" placement="right">
      <n-drawer-content v-if="detailSession" :title="detailSession.title" closable>
        <template #header-extra>
          <n-tag size="small" type="info">{{ detailSession.model }}</n-tag>
        </template>

        <div class="detail-meta">
          <span class="meta-item">
            <n-icon :size="14" :component="PersonOutline" />
            {{ detailSession.user }}
          </span>
          <span class="meta-item">
            <n-icon :size="14" :component="ChatbubbleOutline" />
            {{ detailSession.message_count }} {{ $t('chatHistory.messages') }}
          </span>
          <span class="meta-item">
            <n-icon :size="14" :component="TimeOutline" />
            {{ new Date(detailSession.updated_at).toLocaleString() }}
          </span>
        </div>

        <n-divider style="margin: 16px 0;" />

        <!-- Messages -->
        <div class="detail-messages">
          <div
            v-for="(msg, idx) in detailSession.messages"
            :key="idx"
            class="detail-message"
            :class="msg.role"
          >
            <div class="detail-message-avatar" :class="msg.role">
              {{ msg.role === 'user' ? 'U' : 'AI' }}
            </div>
            <div class="detail-message-bubble" :class="msg.role">
              <pre class="detail-message-text">{{ msg.content }}</pre>
            </div>
          </div>
        </div>
      </n-drawer-content>
      <n-drawer-content v-else closable>
        <div style="padding: 48px; text-align: center; color: var(--text-muted);">
          <n-spin v-if="detailLoading" size="medium" />
          <p v-else>{{ $t('chatHistory.loadFailed') }}</p>
        </div>
      </n-drawer-content>
    </n-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import { NIcon, NDataTable, NTag, NButton, NDrawer, NDrawerContent, NDivider, NSpace, NInput, NDatePicker, NSpin, useMessage } from 'naive-ui';
import {
  RefreshOutline,
  SearchOutline,
  PersonOutline,
  ChatbubbleOutline,
  TimeOutline,
} from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const message = useMessage();

const loading = ref(false);
const sessions = ref([]);
const total = ref(0);
const currentPage = ref(1);
const pageSize = ref(10);
const searchQuery = ref('');
const userFilter = ref('');
const dateRange = ref(null);

const dateShortcuts = {
  '今天': () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return [today.getTime(), Date.now()];
  },
  '最近 7 天': () => {
    const week = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return [week, Date.now()];
  },
  '最近 30 天': () => {
    const month = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return [month, Date.now()];
  },
};

const showDetail = ref(false);
const detailSession = ref(null);
const detailLoading = ref(false);

let debounceTimer = null;
function debouncedFetch() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    currentPage.value = 1;
    fetchSessions();
  }, 400);
}

const pagination = computed(() => ({
  page: currentPage.value,
  pageSize: pageSize.value,
  itemCount: total.value,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
}));

const columns = [
  {
    title: t('chatHistory.colTitle'),
    key: 'title',
    ellipsis: { tooltip: true },
  },
  {
    title: t('chatHistory.colUser'),
    key: 'user',
    width: 120,
    render(row) {
      return h(NTag, { size: 'small', round: true }, () => row.user);
    },
  },
  {
    title: t('chatHistory.colModel'),
    key: 'model',
    width: 130,
    render(row) {
      return h(NTag, { size: 'small', type: 'info' }, () => row.model);
    },
  },
  {
    title: t('chatHistory.colMessages'),
    key: 'message_count',
    width: 80,
    align: 'center',
  },
  {
    title: t('chatHistory.colTime'),
    key: 'updated_at',
    width: 170,
    render(row) {
      return new Date(row.updated_at).toLocaleString();
    },
  },
  {
    title: '',
    key: 'actions',
    width: 60,
    render(row) {
      return h(NButton, { size: 'tiny', ghost: true, onClick: () => openDetail(row) }, () => t('common.edit'));
    },
  },
];

function rowProps(row) {
  return {
    style: 'cursor: pointer;',
    onClick: () => openDetail(row),
  };
}

async function fetchSessions() {
  loading.value = true;
  try {
    const apiKey = localStorage.getItem('api_key');
    const params = new URLSearchParams({
      page: currentPage.value,
      pageSize: pageSize.value,
    });
    if (searchQuery.value.trim()) params.set('search', searchQuery.value.trim());
    if (userFilter.value.trim()) params.set('user', userFilter.value.trim());
    if (dateRange.value && dateRange.value.length === 2) {
      params.set('startDate', new Date(dateRange.value[0]).toISOString());
      params.set('endDate', new Date(dateRange.value[1]).toISOString());
    }

    const res = await fetch(`/api/chat-history?${params}`, {
      headers: { 'x-api-key': apiKey },
    });
    if (res.ok) {
      const data = await res.json();
      sessions.value = data.sessions;
      total.value = data.total;
    } else {
      message.error('Failed to load chat history');
    }
  } catch (err) {
    console.error('Failed to fetch chat history:', err);
    message.error('Network error');
  } finally {
    loading.value = false;
  }
}

function handlePageChange(page) {
  currentPage.value = page;
  fetchSessions();
}

function handlePageSizeChange(size) {
  pageSize.value = size;
  currentPage.value = 1;
  fetchSessions();
}

async function openDetail(row) {
  showDetail.value = true;
  detailSession.value = null;
  detailLoading.value = true;
  try {
    const apiKey = localStorage.getItem('api_key');
    const res = await fetch(`/api/chat-history/${row.session_id}`, {
      headers: { 'x-api-key': apiKey },
    });
    if (res.ok) {
      detailSession.value = await res.json();
    } else {
      message.error('Failed to load session');
    }
  } catch (err) {
    console.error('Failed to fetch session:', err);
    message.error('Network error');
  } finally {
    detailLoading.value = false;
  }
}

onMounted(fetchSessions);
</script>

<style scoped>
.chat-history-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1400px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.page-heading {
  font-size: 24px;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.5px;
  color: var(--text-primary);
}

.page-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin: 4px 0 0;
}

.detail-meta {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--text-secondary);
}

.detail-messages {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-message {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.detail-message.user {
  flex-direction: row-reverse;
}

.detail-message-avatar {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: white;
  flex-shrink: 0;
}

.detail-message-avatar.user {
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
}

.detail-message-avatar.assistant {
  background: linear-gradient(135deg, #10b981, #34d399);
}

.detail-message-bubble {
  max-width: 80%;
  padding: 10px 14px;
  border-radius: 14px;
  font-size: 14px;
  line-height: 1.6;
}

.detail-message-bubble.user {
  background: rgba(99, 102, 241, 0.18);
  border: 1px solid rgba(99, 102, 241, 0.25);
  border-top-right-radius: 4px;
}

.detail-message-bubble.assistant {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-top-left-radius: 4px;
}

.detail-message-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}
</style>
