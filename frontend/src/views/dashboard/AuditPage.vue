<template>
  <div class="audit-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('audit.title') }}</h2>
        <p class="page-desc">{{ $t('audit.desc') }}</p>
      </div>
      <n-button ghost size="small" :loading="loading" @click="fetchLogs">
        <template #icon><n-icon :component="RefreshOutline" /></template>
        {{ $t('common.refresh') }}
      </n-button>
    </div>

    <!-- Filters -->
    <GlassCard class="card-enter" padding="16px" style="animation-delay: 60ms">
      <n-space>
        <n-input
          v-model:value="filters.user"
          :placeholder="$t('audit.userPlaceholder')"
          clearable
          size="small"
          style="width: 160px;"
          @update:value="debouncedFetch"
        >
          <template #prefix><n-icon :component="PersonOutline" /></template>
        </n-input>

        <n-select
          v-model:value="filters.action"
          :placeholder="$t('audit.action')"
          :options="actionOptions"
          clearable
          size="small"
          style="width: 150px;"
          @update:value="fetchLogs"
        />

        <n-input
          v-model:value="filters.apiName"
          :placeholder="$t('audit.apiNamePlaceholder')"
          clearable
          size="small"
          style="width: 180px;"
          @update:value="debouncedFetch"
        />

        <n-date-picker
          v-model:value="dateRange"
          type="daterange"
          size="small"
          clearable
          style="width: 280px;"
          @update:value="fetchLogs"
        />
      </n-space>
    </GlassCard>

    <!-- Audit Table -->
    <GlassCard class="card-enter table-card" style="animation-delay: 120ms" padding="16px">
      <n-data-table
        :columns="columns"
        :data="logs"
        :loading="loading"
        :bordered="false"
        :pagination="pagination"
        :remote="true"
        size="small"
        @update:page="handlePageChange"
        @update:page-size="handlePageSizeChange"
      />
    </GlassCard>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import { NIcon, NDataTable, NTag, NButton, NSpace, NInput, NSelect, NDatePicker, useMessage } from 'naive-ui';
import {
  RefreshOutline,
  PersonOutline,
} from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
import { useI18n } from 'vue-i18n';
import { getAuditLogs } from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();

const loading = ref(false);
const logs = ref([]);
const total = ref(0);
const currentPage = ref(1);
const pageSize = ref(50);
const dateRange = ref(null);
const filters = ref({
  user: '',
  action: null,
  apiName: '',
});

let debounceTimer = null;
function debouncedFetch() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    currentPage.value = 1;
    fetchLogs();
  }, 400);
}

const actionOptions = [
  { label: t('audit.allActions'), value: null },
  { label: t('audit.apiCall'), value: 'api_call' },
  { label: t('audit.llmCall'), value: 'llm_call' },
  { label: t('audit.rateLimited'), value: 'rate_limited' },
  { label: t('audit.circuitOpen'), value: 'circuit_open' },
];

const actionTagMap = {
  api_call: { type: 'info', label: 'API' },
  llm_call: { type: 'success', label: 'LLM' },
  rate_limited: { type: 'warning', label: '限流' },
  circuit_open: { type: 'error', label: '熔断' },
};

const columns = [
  {
    title: t('audit.time'),
    key: 'timestamp',
    width: 170,
    render(row) {
      return new Date(row.timestamp).toLocaleString();
    },
  },
  {
    title: t('audit.user'),
    key: 'user',
    width: 140,
    ellipsis: { tooltip: true },
  },
  {
    title: t('audit.action'),
    key: 'action',
    width: 90,
    render(row) {
      const tag = actionTagMap[row.action] || { type: 'default', label: row.action };
      return h(NTag, { size: 'small', type: tag.type }, { default: () => tag.label });
    },
  },
  {
    title: t('audit.apiName'),
    key: 'target',
    width: 180,
    ellipsis: { tooltip: true },
    render(row) {
      return row.apiName || row.model || '-';
    },
  },
  {
    title: t('audit.status'),
    key: 'responseStatus',
    width: 80,
    render(row) {
      const status = row.responseStatus;
      let type = 'default';
      if (status >= 200 && status < 300) type = 'success';
      else if (status === 429) type = 'warning';
      else if (status >= 400) type = 'error';
      else if (status === 0) type = 'error';
      return h(NTag, { size: 'small', type }, { default: () => status || '-' });
    },
  },
  {
    title: t('audit.latency'),
    key: 'latencyMs',
    width: 90,
    render(row) {
      return `${row.latencyMs}${t('audit.ms')}`;
    },
  },
  {
    title: t('audit.request'),
    key: 'requestSummary',
    ellipsis: { tooltip: true },
    render(row) {
      return row.requestSummary || '-';
    },
  },
  {
    title: t('audit.error'),
    key: 'error',
    width: 200,
    ellipsis: { tooltip: true },
    render(row) {
      if (!row.error) return '-';
      return h('span', { style: 'color: var(--error-color, #e74c3c);' }, row.error);
    },
  },
];

const pagination = computed(() => ({
  page: currentPage.value,
  pageSize: pageSize.value,
  itemCount: total.value,
  showSizePicker: true,
  pageSizes: [20, 50, 100, 200],
}));

function handlePageChange(page) {
  currentPage.value = page;
  fetchLogs();
}

function handlePageSizeChange(size) {
  pageSize.value = size;
  currentPage.value = 1;
  fetchLogs();
}

async function fetchLogs() {
  loading.value = true;
  try {
    const params = {
      page: currentPage.value,
      pageSize: pageSize.value,
    };
    if (filters.value.user) params.user = filters.value.user;
    if (filters.value.action) params.action = filters.value.action;
    if (filters.value.apiName) params.apiName = filters.value.apiName;
    if (dateRange.value && dateRange.value.length === 2) {
      params.dateFrom = new Date(dateRange.value[0]).toISOString();
      params.dateTo = new Date(dateRange.value[1]).toISOString();
    }

    const { data } = await getAuditLogs(params);
    logs.value = data.items || [];
    total.value = data.total || 0;
  } catch (err) {
    message.error('加载审计日志失败');
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  fetchLogs();
});
</script>

<style scoped>
.audit-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.table-card {
  min-height: 400px;
}
</style>
