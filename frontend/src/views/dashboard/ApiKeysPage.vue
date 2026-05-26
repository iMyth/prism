<template>
  <div class="api-keys-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('apiKeys.title') }}</h2>
        <p class="page-desc">{{ $t('apiKeys.desc') }}</p>
      </div>
      <n-button type="primary" size="small" @click="showCreateModal = true">
        <template #icon><n-icon :component="AddOutline" /></template>
        {{ $t('apiKeys.create') }}
      </n-button>
    </div>

    <!-- Keys Table -->
    <GlassCard class="card-enter table-card" padding="16px">
      <n-data-table
        :columns="columns"
        :data="keys"
        :loading="loading"
        :bordered="false"
        size="small"
      />
    </GlassCard>

    <!-- Create Key Modal -->
    <n-modal
      v-model:show="showCreateModal"
      preset="dialog"
      :title="$t('apiKeys.create')"
      :style="{ maxWidth: '560px' }"
      :show-icon="false"
    >
      <n-form label-placement="top" :style="{ marginTop: '16px' }">
        <n-form-item :label="$t('apiKeys.keyName')">
          <n-input v-model:value="createForm.name" :placeholder="$t('apiKeys.namePlaceholder')" />
        </n-form-item>

        <n-form-item :label="$t('apiKeys.scopes')">
          <n-space vertical :size="8">
            <n-checkbox v-model:checked="createForm.allApis">
              {{ $t('apiKeys.allApis') }}
            </n-checkbox>
            <n-select
              v-if="!createForm.allApis"
              v-model:value="createForm.selectedApis"
              :options="apiOptions"
              multiple
              filterable
              :placeholder="$t('apiKeys.selectApis')"
              style="width: 100%;"
            />
            <n-checkbox v-model:checked="createForm.llmProxy">
              {{ $t('apiKeys.llmProxy') }}
            </n-checkbox>
            <n-checkbox v-model:checked="createForm.admin">
              {{ $t('apiKeys.adminAccess') }}
            </n-checkbox>
          </n-space>
        </n-form-item>

        <n-form-item :label="$t('apiKeys.expiresIn')">
          <n-select
            v-model:value="createForm.expiresInDays"
            :options="expiryOptions"
            style="width: 200px;"
          />
        </n-form-item>
      </n-form>

      <template #action>
        <n-button @click="showCreateModal = false">{{ $t('common.cancel') }}</n-button>
        <n-button type="primary" :loading="creating" @click="handleCreate">
          {{ $t('apiKeys.create') }}
        </n-button>
      </template>
    </n-modal>

    <!-- Key Result Modal (shown once after creation) -->
    <n-modal
      v-model:show="showResultModal"
      preset="dialog"
      :title="$t('apiKeys.keyCreated')"
      :style="{ maxWidth: '520px' }"
      :show-icon="false"
      :mask-closable="false"
    >
      <n-alert type="warning" :style="{ marginBottom: '16px' }">
        {{ $t('apiKeys.copyWarning') }}
      </n-alert>
      <n-input
        :value="createdKey"
        readonly
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 3 }"
      />
      <template #action>
        <n-button type="primary" @click="copyKey">
          {{ $t('apiKeys.copy') }}
        </n-button>
        <n-button @click="closeResultModal">
          {{ $t('apiKeys.done') }}
        </n-button>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import {
  NIcon, NDataTable, NTag, NButton, NSpace, NInput, NSelect,
  NModal, NForm, NFormItem, NCheckbox, NAlert, useMessage, useDialog,
} from 'naive-ui';
import { AddOutline, TrashOutline } from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
import { useI18n } from 'vue-i18n';
import { getApiKeys, createApiKey, revokeApiKey, getApis } from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();
const dialog = useDialog();

const loading = ref(false);
const creating = ref(false);
const keys = ref([]);
const registeredApis = ref([]);
const showCreateModal = ref(false);
const showResultModal = ref(false);
const createdKey = ref('');

const createForm = ref({
  name: '',
  allApis: true,
  selectedApis: [],
  llmProxy: true,
  admin: false,
  expiresInDays: 0,
});

const apiOptions = computed(() =>
  registeredApis.value.map((a) => ({ label: a.display_name || a.name, value: a.name })),
);

const expiryOptions = [
  { label: t('apiKeys.never'), value: 0 },
  { label: '30 ' + t('apiKeys.days'), value: 30 },
  { label: '90 ' + t('apiKeys.days'), value: 90 },
  { label: '180 ' + t('apiKeys.days'), value: 180 },
  { label: '365 ' + t('apiKeys.days'), value: 365 },
];

function resetForm() {
  createForm.value = {
    name: '',
    allApis: true,
    selectedApis: [],
    llmProxy: true,
    admin: false,
    expiresInDays: 0,
  };
}

const columns = [
  {
    title: t('apiKeys.colName'),
    key: 'name',
    width: 180,
    ellipsis: { tooltip: true },
  },
  {
    title: t('apiKeys.colKey'),
    key: 'key_preview',
    width: 160,
    render(row) {
      return h('code', { style: 'font-size: 12px; color: var(--text-muted);' }, row.key_preview);
    },
  },
  {
    title: t('apiKeys.colScopes'),
    key: 'scopes',
    width: 280,
    render(row) {
      const scopes = row.scopes || {};
      const tags = [];
      if (scopes.apis?.includes('*')) {
        tags.push(h(NTag, { size: 'small', type: 'info' }, { default: () => 'All APIs' }));
      } else if (scopes.apis?.length) {
        tags.push(h(NTag, { size: 'small', type: 'info' }, { default: () => `${scopes.apis.length} APIs` }));
      }
      if (scopes.llm_proxy) {
        tags.push(h(NTag, { size: 'small', type: 'success' }, { default: () => 'LLM' }));
      }
      if (scopes.admin) {
        tags.push(h(NTag, { size: 'small', type: 'warning' }, { default: () => 'Admin' }));
      }
      return h(NSpace, { size: 4 }, { default: () => tags });
    },
  },
  {
    title: t('apiKeys.colStatus'),
    key: 'revoked',
    width: 80,
    render(row) {
      return row.revoked
        ? h(NTag, { size: 'small', type: 'error' }, { default: () => t('apiKeys.revoked') })
        : h(NTag, { size: 'small', type: 'success' }, { default: () => t('apiKeys.active') });
    },
  },
  {
    title: t('apiKeys.colCreated'),
    key: 'created_at',
    width: 160,
    render(row) {
      return new Date(row.created_at).toLocaleString();
    },
  },
  {
    title: t('apiKeys.colLastUsed'),
    key: 'last_used_at',
    width: 160,
    render(row) {
      return row.last_used_at ? new Date(row.last_used_at).toLocaleString() : '-';
    },
  },
  {
    title: '',
    key: 'actions',
    width: 80,
    render(row) {
      if (row.revoked) return '';
      return h(
        NButton,
        {
          size: 'small',
          ghost: true,
          type: 'error',
          onClick: () => handleRevoke(row),
        },
        { icon: () => h(NIcon, { component: TrashOutline }), default: () => '' },
      );
    },
  },
];

async function fetchKeys() {
  loading.value = true;
  try {
    const { data } = await getApiKeys();
    keys.value = data;
  } catch {
    message.error(t('apiKeys.loadFailed'));
  } finally {
    loading.value = false;
  }
}

async function fetchApis() {
  try {
    const { data } = await getApis();
    registeredApis.value = data;
  } catch {
    // ignore
  }
}

async function handleCreate() {
  if (!createForm.value.name.trim()) {
    message.warning(t('apiKeys.nameRequired'));
    return;
  }

  creating.value = true;
  try {
    const scopes = {
      apis: createForm.value.allApis ? ['*'] : createForm.value.selectedApis,
      llm_proxy: createForm.value.llmProxy,
      admin: createForm.value.admin,
    };

    const { data } = await createApiKey({
      name: createForm.value.name,
      scopes,
      expiresInDays: createForm.value.expiresInDays || null,
    });

    createdKey.value = data.key;
    showCreateModal.value = false;
    showResultModal.value = true;
    resetForm();
    fetchKeys();
  } catch (err) {
    message.error(err.response?.data?.error || t('apiKeys.createFailed'));
  } finally {
    creating.value = false;
  }
}

function handleRevoke(row) {
  dialog.warning({
    title: t('apiKeys.confirmRevoke'),
    content: `${row.name} (${row.key_preview})`,
    positiveText: t('apiKeys.revoke'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      try {
        await revokeApiKey(row._id);
        message.success(t('apiKeys.revoked'));
        fetchKeys();
      } catch (err) {
        message.error(err.response?.data?.error || t('apiKeys.revokeFailed'));
      }
    },
  });
}

function copyKey() {
  navigator.clipboard.writeText(createdKey.value).then(() => {
    message.success(t('apiKeys.copied'));
  });
}

function closeResultModal() {
  showResultModal.value = false;
  createdKey.value = '';
}

onMounted(() => {
  fetchKeys();
  fetchApis();
});
</script>

<style scoped>
.api-keys-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.table-card {
  min-height: 400px;
}
</style>
