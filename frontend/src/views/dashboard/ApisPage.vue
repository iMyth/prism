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

    <!-- API Cards -->
    <div v-if="!loading && apis.length" class="api-grid">
      <ApiCard
        v-for="(api, idx) in apis"
        :key="api.name"
        :api="api"
        class="card-enter"
        :style="{ animationDelay: `${idx * 60}ms` }"
        @test="handleTest"
        @edit="handleEdit"
        @delete="handleDelete"
      />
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
import { ref, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { NIcon, NButton, NSpin, useMessage } from 'naive-ui';
import { CodeSlashOutline, AddOutline } from '@vicons/ionicons5';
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

.api-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 12px;
}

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
