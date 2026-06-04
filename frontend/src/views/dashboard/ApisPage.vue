<template>
  <div class="apis-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('apis.title') }}</h2>
        <p class="page-desc">{{ $t('apis.desc') }}</p>
      </div>
      <n-button type="primary" size="small" @click="handleCreate">
        <template #icon><n-icon :component="AddOutline" /></template>
        {{ $t('apis.registerApi') }}
      </n-button>
    </div>

    <!-- Filter Bar -->
    <div v-if="!loading && apis.length" class="filter-bar card-enter">
      <div class="filter-left">
        <!-- Namespace tabs -->
        <div class="ns-tabs">
          <button
            class="ns-tab"
            :class="{ active: activeNamespace === null }"
            @click="activeNamespace = null"
          >
            全部
            <span class="ns-count">{{ apis.length }}</span>
          </button>
          <button
            v-for="ns in namespaces"
            :key="ns.name"
            class="ns-tab"
            :class="{ active: activeNamespace === ns.name }"
            @click="activeNamespace = ns.name"
          >
            {{ ns.name === 'default' ? '默认' : ns.name }}
            <span class="ns-count">{{ ns.count }}</span>
          </button>
        </div>
      </div>
      <div class="filter-right">
        <!-- View mode toggle -->
        <n-button-group size="small">
          <n-button :type="viewMode === 'flat' ? 'primary' : 'default'" ghost @click="viewMode = 'flat'">
            <template #icon><n-icon :component="GridOutline" /></template>
          </n-button>
          <n-button :type="viewMode === 'grouped' ? 'primary' : 'default'" ghost @click="viewMode = 'grouped'">
            <template #icon><n-icon :component="ListOutline" /></template>
          </n-button>
        </n-button-group>
      </div>
    </div>

    <!-- Flat view (filtered) -->
    <div v-if="!loading && filteredApis.length && viewMode === 'flat'" class="api-grid">
      <ApiCard
        v-for="(api, idx) in filteredApis"
        :key="api.name"
        :api="api"
        class="card-enter"
        :style="{ animationDelay: `${idx * 60}ms` }"
        @test="handleTest"
        @edit="handleEdit"
        @delete="handleDelete"
      />
    </div>

    <!-- Grouped view -->
    <div v-if="!loading && apis.length && viewMode === 'grouped'" class="grouped-view">
      <div v-for="ns in displayNamespaces" :key="ns.name" class="ns-group card-enter">
        <div class="ns-group-header">
          <div class="ns-group-title">
            <span class="ns-group-icon">📦</span>
            <span class="ns-group-name">{{ ns.name === 'default' ? '默认命名空间' : ns.name }}</span>
            <span class="ns-group-count">{{ ns.apis.length }} 个工具</span>
          </div>
        </div>
        <div class="api-grid">
          <ApiCard
            v-for="api in ns.apis"
            :key="api.name"
            :api="api"
            @test="handleTest"
            @edit="handleEdit"
            @delete="handleDelete"
          />
        </div>
      </div>
    </div>

    <!-- Loading / Empty -->
    <div v-if="loading" class="card-enter" style="padding: 48px; text-align: center;">
      <n-spin size="medium" />
      <p style="color: var(--text-muted); margin-top: 12px;">{{ $t('apis.loading') }}</p>
    </div>

    <div v-if="!loading && !apis.length" class="card-enter empty-state-wrap">
      <n-icon :size="48" color="#64748b" :component="CodeSlashOutline" />
      <p>{{ $t('apis.empty') }}</p>
      <n-button type="primary" size="small" @click="handleCreate">{{ $t('apis.registerFirst') }}</n-button>
    </div>

    <!-- No results for filter -->
    <div v-if="!loading && apis.length && !filteredApis.length && viewMode === 'flat'" class="card-enter empty-state-wrap">
      <p>该命名空间下没有工具</p>
    </div>

    <!-- Register/Edit Drawer -->
    <ApiFormDrawer
      :show="showDrawer"
      :editing-api="editingApi"
      @submit="handleSubmit"
      @close="showDrawer = false"
    />

    <!-- Test Modal -->
    <ApiTestModal
      :show="showTestModal"
      :api-name="testApiName"
      :api-def="testApiDef"
      @close="showTestModal = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { NIcon, NButton, NButtonGroup, NSpin, useMessage } from 'naive-ui';
import { CodeSlashOutline, AddOutline, GridOutline, ListOutline } from '@vicons/ionicons5';
import { getApis, registerApi, updateApi, deleteApi } from '../../api/index.js';
import ApiCard from './apis/ApiCard.vue';
import ApiFormDrawer from './apis/ApiFormDrawer.vue';
import ApiTestModal from './apis/ApiTestModal.vue';

const { t } = useI18n();
const message = useMessage();

const apis = ref([]);
const loading = ref(true);
const showDrawer = ref(false);
const editingApi = ref(null);
const showTestModal = ref(false);
const testApiName = ref('');
const testApiDef = ref(null);
const activeNamespace = ref(null); // null = show all
const viewMode = ref('flat'); // 'flat' | 'grouped'

// Computed: extract unique namespaces with counts
const namespaces = computed(() => {
  const map = new Map();
  for (const api of apis.value) {
    const ns = api.namespace || 'default';
    map.set(ns, (map.get(ns) || 0) + 1);
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      if (a.name === 'default') return -1;
      if (b.name === 'default') return 1;
      return a.name.localeCompare(b.name);
    });
});

// Computed: filtered APIs by active namespace
const filteredApis = computed(() => {
  if (activeNamespace.value === null) return apis.value;
  return apis.value.filter((api) => (api.namespace || 'default') === activeNamespace.value);
});

// Computed: grouped by namespace (for grouped view)
const displayNamespaces = computed(() => {
  const target = activeNamespace.value;
  return namespaces.value
    .filter((ns) => target === null || ns.name === target)
    .map((ns) => ({
      name: ns.name,
      apis: apis.value.filter((api) => (api.namespace || 'default') === ns.name),
    }));
});

async function fetchApis() {
  loading.value = true;
  try {
    const { data } = await getApis();
    apis.value = data;
  } catch {
    message.error('Failed to load APIs');
  } finally {
    loading.value = false;
  }
}

function handleCreate() {
  editingApi.value = null;
  showDrawer.value = true;
}

function handleEdit(api) {
  editingApi.value = api;
  showDrawer.value = true;
}

async function handleSubmit(payload) {
  try {
    if (editingApi.value) {
      await updateApi(editingApi.value.name, payload);
      message.success(t('apis.apiUpdated'));
    } else {
      await registerApi(payload);
      message.success(t('apis.apiRegistered'));
    }
    showDrawer.value = false;
    await fetchApis();
  } catch (e) {
    message.error(e.response?.data?.error || e.message || 'Operation failed');
  }
}

async function handleDelete(name) {
  try {
    await deleteApi(name);
    message.success(t('apis.apiRemoved'));
    await fetchApis();
  } catch {
    message.error('Delete failed');
  }
}

function handleTest(name) {
  testApiName.value = name;
  testApiDef.value = apis.value.find((a) => a.name === name);
  showTestModal.value = true;
}

onMounted(fetchApis);
</script>

<style scoped>
.apis-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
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
}

.page-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin: 4px 0 0;
}

/* Filter Bar */
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}

.filter-left {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
}

.ns-tabs {
  display: flex;
  gap: 4px;
  padding: 2px;
}

.ns-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: none;
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.ns-tab:hover {
  background: var(--glass-bg);
  border-color: var(--glass-border);
}

.ns-tab.active {
  background: rgba(99, 102, 241, 0.08);
  border-color: rgba(99, 102, 241, 0.3);
  color: #6366f1;
}

.ns-count {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.06);
  color: var(--text-muted);
}

.ns-tab.active .ns-count {
  background: rgba(99, 102, 241, 0.15);
  color: #6366f1;
}

.filter-right {
  flex-shrink: 0;
}

/* Grid */
.api-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 12px;
}

/* Grouped view */
.grouped-view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.ns-group-header {
  margin-bottom: 12px;
}

.ns-group-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ns-group-icon {
  font-size: 18px;
}

.ns-group-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.ns-group-count {
  font-size: 12px;
  color: var(--text-muted);
  padding: 2px 8px;
  background: rgba(0, 0, 0, 0.04);
  border-radius: 10px;
}

/* Empty */
.empty-state-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px;
  color: var(--text-muted);
  text-align: center;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: 12px;
}

.empty-state-wrap p {
  margin: 0;
  font-size: 14px;
}
</style>
