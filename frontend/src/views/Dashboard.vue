<template>
  <div>
    <!-- Token Stats Cards -->
    <n-space :size="16" style="margin-bottom: 24px;">
      <n-card v-for="card in statCards" :key="card.label" :bordered="false" style="flex: 1;">
        <n-statistic :label="card.label" :value="card.value">
          <template #prefix>
            <n-icon :component="card.icon" />
          </template>
        </n-statistic>
      </n-card>
    </n-space>

    <!-- Daily Breakdown -->
    <n-card v-if="dailyStats.length" title="Daily Token Usage (last 30 days)" :bordered="false" style="margin-bottom: 24px;">
      <n-data-table :columns="dailyColumns" :data="dailyStats" :pagination="false" size="small" />
    </n-card>

    <!-- Skills Management -->
    <n-space justify="space-between" style="margin-bottom: 16px;">
      <n-h4 style="margin: 0;">Skills Management</n-h4>
      <n-button type="primary" @click="showModal = true">+ Register Skill</n-button>
    </n-space>

    <n-data-table
      :columns="columns"
      :data="skills"
      :loading="loading"
      :pagination="false"
    />

    <n-modal v-model:show="showModal" preset="dialog" title="Register MCP Server">
      <n-form :model="form" label-placement="left" label-width="80">
        <n-form-item label="Name">
          <n-input v-model:value="form.name" placeholder="skill-name" />
        </n-form-item>
        <n-form-item label="URL">
          <n-input v-model:value="form.url" placeholder="https://..." />
        </n-form-item>
        <n-form-item label="Roles">
          <n-select v-model:value="form.roles" multiple :options="roleOptions" />
        </n-form-item>
      </n-form>
      <template #action>
        <n-space>
          <n-button @click="showModal = false">Cancel</n-button>
          <n-button type="primary" @click="handleCreate" :loading="submitting">Create</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import {
  NSpace, NH4, NButton, NDataTable, NModal, NForm, NFormItem, NInput,
  NSelect, NTag, NCard, NStatistic, NIcon, useMessage,
} from 'naive-ui';
import {
  ChatbubbleEllipsesOutline as ChatIcon,
  SendOutline as SendIcon,
  StatsChartOutline as StatsIcon,
} from '@vicons/ionicons5';
import { getSkills, createSkill, deleteSkill, getTokenStats } from '../api/index.js';

const message = useMessage();
const skills = ref([]);
const loading = ref(true);
const showModal = ref(false);
const submitting = ref(false);

const form = ref({ name: '', url: '', roles: ['developer'] });
const roleOptions = [
  { label: 'admin', value: 'admin' },
  { label: 'developer', value: 'developer' },
];

// Token stats state
const tokenStats = ref({ prompt: 0, completion: 0, total: 0, daily: [] });
const statCards = computed(() => [
  { label: 'Prompt Tokens', value: tokenStats.value.prompt, icon: SendIcon },
  { label: 'Completion Tokens', value: tokenStats.value.completion, icon: ChatIcon },
  { label: 'Total Tokens', value: tokenStats.value.total, icon: StatsIcon },
]);

const dailyColumns = [
  { title: 'Date', key: 'date' },
  { title: 'Prompt', key: 'prompt' },
  { title: 'Completion', key: 'completion' },
  { title: 'Total', key: 'total' },
];

const dailyStats = computed(() => tokenStats.value.daily.slice(0, 30));

const columns = [
  { title: 'Name', key: 'name' },
  { title: 'URL', key: 'url', ellipsis: { tooltip: true } },
  {
    title: 'Status',
    key: 'status',
    render(row) {
      return h(NTag, { type: row.status === 'online' ? 'success' : 'error' }, { default: () => row.status });
    },
  },
  {
    title: 'Roles',
    key: 'roles',
    render(row) {
      return h(NSpace, null, {
        default: () => (row.roles ?? []).map((r) => h(NTag, { size: 'small', bordered: false }, { default: () => r })),
      });
    },
  },
  {
    title: 'Last Probed',
    key: 'last_probed',
    render(row) {
      return row.last_probed ? new Date(row.last_probed).toLocaleString() : '-';
    },
  },
  {
    title: 'Actions',
    key: 'actions',
    render(row) {
      return h(NButton, { size: 'small', type: 'error', ghost: true, onClick: () => handleDelete(row._id) }, { default: () => 'Delete' });
    },
  },
];

async function fetchSkills() {
  loading.value = true;
  try {
    const { data } = await getSkills();
    skills.value = data;
  } catch {
    message.error('Failed to fetch skills');
  } finally {
    loading.value = false;
  }
}

async function fetchTokenStats() {
  try {
    const { data } = await getTokenStats();
    tokenStats.value = data;
  } catch {
    // Stats endpoint may return empty initially
    tokenStats.value = { prompt: 0, completion: 0, total: 0, daily: [] };
  }
}

async function handleCreate() {
  submitting.value = true;
  try {
    await createSkill(form.value);
    message.success('Skill registered');
    showModal.value = false;
    form.value = { name: '', url: '', roles: ['developer'] };
    await fetchSkills();
  } catch {
    message.error('Registration failed');
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(id) {
  try {
    await deleteSkill(id);
    message.success('Skill deleted');
    await fetchSkills();
  } catch {
    message.error('Delete failed');
  }
}

onMounted(() => {
  fetchSkills();
  fetchTokenStats();
});
</script>
