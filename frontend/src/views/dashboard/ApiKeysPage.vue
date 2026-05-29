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

        <n-form-item :label="$t('apiKeys.defaultTools')">
          <n-space vertical :size="8">
            <n-radio-group v-model:value="createForm.defaultToolsMode">
              <n-space>
                <n-radio value="none">{{ $t('apiKeys.toolsNone') }}</n-radio>
                <n-radio value="select">{{ $t('apiKeys.toolsSelect') }}</n-radio>
                <n-radio value="all">{{ $t('apiKeys.toolsAll') }}</n-radio>
              </n-space>
            </n-radio-group>
            <n-select
              v-if="createForm.defaultToolsMode === 'select'"
              v-model:value="createForm.selectedTools"
              :options="toolOptions"
              multiple
              filterable
              :placeholder="$t('apiKeys.selectToolsPlaceholder')"
              style="width: 100%;"
            />
          </n-space>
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

    <!-- Key Detail Drawer -->
    <n-drawer v-model:show="showDetailDrawer" :width="520" placement="right">
      <n-drawer-content v-if="selectedKey" :title="isEditing ? $t('common.edit') : selectedKey.name" closable>
        <!-- View Mode -->
        <template v-if="!isEditing">
          <!-- Basic Info -->
          <n-descriptions label-placement="left" bordered :column="1" size="small">
            <n-descriptions-item :label="$t('apiKeys.colName')">
              {{ selectedKey.name }}
            </n-descriptions-item>
            <n-descriptions-item :label="$t('apiKeys.colKey')">
              <code>{{ selectedKey.key_preview }}</code>
            </n-descriptions-item>
            <n-descriptions-item :label="$t('apiKeys.colStatus')">
              <n-tag :type="selectedKey.revoked ? 'error' : 'success'" size="small">
                {{ selectedKey.revoked ? $t('apiKeys.revoked') : $t('apiKeys.active') }}
              </n-tag>
            </n-descriptions-item>
            <n-descriptions-item :label="$t('apiKeys.colCreated')">
              {{ new Date(selectedKey.created_at).toLocaleString() }}
            </n-descriptions-item>
            <n-descriptions-item :label="$t('apiKeys.colLastUsed')">
              {{ selectedKey.last_used_at ? new Date(selectedKey.last_used_at).toLocaleString() : '-' }}
            </n-descriptions-item>
            <n-descriptions-item :label="$t('apiKeys.expiresIn')">
              {{ selectedKey.expires_at ? new Date(selectedKey.expires_at).toLocaleString() : $t('apiKeys.never') }}
            </n-descriptions-item>
          </n-descriptions>

          <!-- Scopes -->
          <n-divider>{{ $t('apiKeys.scopes') }}</n-divider>
          <n-space :size="8">
            <n-tag v-if="selectedKey.scopes?.apis?.includes('*')" type="info" size="small">
              {{ $t('apiKeys.allApis') }}
            </n-tag>
            <n-tag v-else-if="selectedKey.scopes?.apis?.length" type="info" size="small">
              {{ selectedKey.scopes.apis.length }} APIs
            </n-tag>
            <n-tag v-if="selectedKey.scopes?.llm_proxy" type="success" size="small">LLM</n-tag>
            <n-tag v-if="selectedKey.scopes?.admin" type="warning" size="small">Admin</n-tag>
          </n-space>

          <!-- Default Activated Tools -->
          <n-divider>{{ $t('apiKeys.detailDefaultTools') }}</n-divider>
          <div v-if="resolvedTools.defaultActivated.length === 0" style="color: var(--text-muted); font-size: 13px;">
            {{ $t('apiKeys.toolsNone') }}
          </div>
          <n-list v-else hoverable clickable size="small">
            <n-list-item v-for="tool in resolvedTools.defaultActivated" :key="tool.name">
              <template #prefix>
                <n-tag :type="tool.type === 'openapi' ? 'info' : 'success'" size="tiny">
                  {{ tool.type === 'openapi' ? 'OpenAPI' : 'Legacy' }}
                </n-tag>
              </template>
              <n-thing :title="tool.displayName" :description="tool.description" />
            </n-list-item>
          </n-list>

          <!-- All Scoped Tools -->
          <n-divider>{{ $t('apiKeys.detailScopedTools') }} ({{ resolvedTools.scoped.length }})</n-divider>
          <div v-if="resolvedTools.scoped.length === 0" style="color: var(--text-muted); font-size: 13px;">
            {{ $t('apiKeys.noScopedTools') }}
          </div>
          <n-list v-else hoverable clickable size="small">
            <n-list-item v-for="tool in resolvedTools.scoped" :key="tool.name">
              <template #prefix>
                <n-tag :type="tool.type === 'openapi' ? 'info' : 'success'" size="tiny">
                  {{ tool.type === 'openapi' ? 'OpenAPI' : 'Legacy' }}
                </n-tag>
              </template>
              <template #suffix>
                <n-tag
                  v-if="resolvedTools.defaultActivated.some((t) => t.name === tool.name)"
                  type="success"
                  size="tiny"
                >
                  {{ $t('apiKeys.defaultActivated') }}
                </n-tag>
              </template>
              <n-thing :title="tool.displayName" :description="tool.description" />
            </n-list-item>
          </n-list>
        </template>

        <!-- Edit Mode -->
        <template v-else>
          <n-form label-placement="top">
            <n-form-item :label="$t('apiKeys.colName')">
              <n-input v-model:value="editForm.name" :placeholder="$t('apiKeys.namePlaceholder')" />
            </n-form-item>

            <n-form-item :label="$t('apiKeys.defaultTools')">
              <n-space vertical :size="8">
                <n-radio-group v-model:value="editForm.defaultToolsMode">
                  <n-space>
                    <n-radio value="none">{{ $t('apiKeys.toolsNone') }}</n-radio>
                    <n-radio value="select">{{ $t('apiKeys.toolsSelect') }}</n-radio>
                    <n-radio value="all">{{ $t('apiKeys.toolsAll') }}</n-radio>
                  </n-space>
                </n-radio-group>
                <n-select
                  v-if="editForm.defaultToolsMode === 'select'"
                  v-model:value="editForm.selectedTools"
                  :options="toolOptions"
                  multiple
                  filterable
                  :placeholder="$t('apiKeys.selectToolsPlaceholder')"
                  style="width: 100%;"
                />
              </n-space>
            </n-form-item>
          </n-form>
        </template>

        <template #footer>
          <n-space v-if="!isEditing && !selectedKey.revoked" justify="end">
            <n-button @click="handleStartEdit">
              {{ $t('common.edit') }}
            </n-button>
          </n-space>
          <n-space v-else-if="isEditing" justify="end">
            <n-button @click="handleCancelEdit">{{ $t('common.cancel') }}</n-button>
            <n-button type="primary" :loading="saving" @click="handleSaveEdit">
              {{ $t('common.save') }}
            </n-button>
          </n-space>
        </template>
      </n-drawer-content>
    </n-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import {
  NIcon, NDataTable, NTag, NButton, NSpace, NInput, NSelect,
  NModal, NForm, NFormItem, NCheckbox, NAlert, NRadio, NRadioGroup,
  NDrawer, NDrawerContent, NDescriptions, NDescriptionsItem, NDivider,
  NList, NListItem, NThing,
  useMessage, useDialog,
} from 'naive-ui';
import { AddOutline, TrashOutline, EyeOutline } from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
import { useI18n } from 'vue-i18n';
import { getApiKeys, createApiKey, updateApiKey, revokeApiKey, getApis, getTools } from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();
const dialog = useDialog();

const loading = ref(false);
const creating = ref(false);
const saving = ref(false);
const keys = ref([]);
const registeredApis = ref([]);
const openApiTools = ref([]);
const showCreateModal = ref(false);
const showResultModal = ref(false);
const showDetailDrawer = ref(false);
const selectedKey = ref(null);
const isEditing = ref(false);
const editForm = ref({ name: '', defaultToolsMode: 'none', selectedTools: [] });
const createdKey = ref('');

const createForm = ref({
  name: '',
  allApis: true,
  selectedApis: [],
  llmProxy: true,
  admin: false,
  expiresInDays: 0,
  defaultToolsMode: 'none',
  selectedTools: [],
});

const apiOptions = computed(() =>
  registeredApis.value.map((a) => ({ label: a.display_name || a.name, value: a.name })),
);

const toolOptions = computed(() => {
  const options = [];
  // Legacy registered APIs
  for (const a of registeredApis.value) {
    options.push({ label: a.display_name || a.name, value: a.name });
  }
  // OpenAPI tools (each operation is a separate tool)
  for (const spec of openApiTools.value) {
    for (const tool of spec.tools || []) {
      options.push({ label: `${tool.id} (${spec.name})`, value: tool.id });
    }
  }
  return options;
});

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
    defaultToolsMode: 'none',
    selectedTools: [],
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
    width: 320,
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
      // Default tools indicator
      const dt = row.default_tools;
      if (dt?.includes('*')) {
        tags.push(h(NTag, { size: 'small', type: 'info', bordered: false }, { default: () => t('apiKeys.toolsAll') }));
      } else if (dt?.length > 0) {
        tags.push(h(NTag, { size: 'small', type: 'info', bordered: false }, { default: () => `${t('apiKeys.toolsShort')}${dt.length}` }));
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
    width: 120,
    render(row) {
      const buttons = [];
      buttons.push(
        h(
          NButton,
          {
            size: 'small',
            ghost: true,
            type: 'primary',
            onClick: () => handleViewDetail(row),
          },
          { icon: () => h(NIcon, { component: EyeOutline }), default: () => '' },
        ),
      );
      if (!row.revoked) {
        buttons.push(
          h(
            NButton,
            {
              size: 'small',
              ghost: true,
              type: 'error',
              onClick: () => handleRevoke(row),
            },
            { icon: () => h(NIcon, { component: TrashOutline }), default: () => '' },
          ),
        );
      }
      return h(NSpace, { size: 4 }, { default: () => buttons });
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

async function fetchTools() {
  try {
    const { data } = await getTools();
    openApiTools.value = data;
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

    // Resolve default_tools based on mode
    let default_tools;
    if (createForm.value.defaultToolsMode === 'all') {
      default_tools = ['*'];
    } else if (createForm.value.defaultToolsMode === 'select') {
      default_tools = createForm.value.selectedTools;
    } else {
      default_tools = [];
    }

    const { data } = await createApiKey({
      name: createForm.value.name,
      scopes,
      expiresInDays: createForm.value.expiresInDays || null,
      default_tools,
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

function handleStartEdit() {
  if (!selectedKey.value) return;
  const dt = selectedKey.value.default_tools || [];
  let mode = 'none';
  let selected = [];
  if (dt.includes('*')) {
    mode = 'all';
  } else if (dt.length > 0) {
    mode = 'select';
    selected = [...dt];
  }
  editForm.value = { name: selectedKey.value.name, defaultToolsMode: mode, selectedTools: selected };
  isEditing.value = true;
}

function handleCancelEdit() {
  isEditing.value = false;
}

async function handleSaveEdit() {
  if (!selectedKey.value || !editForm.value.name.trim()) {
    message.warning(t('apiKeys.nameRequired'));
    return;
  }

  let default_tools;
  if (editForm.value.defaultToolsMode === 'all') {
    default_tools = ['*'];
  } else if (editForm.value.defaultToolsMode === 'select') {
    default_tools = editForm.value.selectedTools;
  } else {
    default_tools = [];
  }

  saving.value = true;
  try {
    await updateApiKey(selectedKey.value._id, {
      name: editForm.value.name.trim(),
      default_tools,
    });
    message.success(t('apiKeys.updateSuccess'));
    isEditing.value = false;
    selectedKey.value = { ...selectedKey.value, name: editForm.value.name.trim(), default_tools };
    fetchKeys();
  } catch (err) {
    message.error(err.response?.data?.error || t('apiKeys.updateFailed'));
  } finally {
    saving.value = false;
  }
}

function handleViewDetail(row) {
  selectedKey.value = row;
  showDetailDrawer.value = true;
}

// Resolve accessible tools for the selected key
const resolvedTools = computed(() => {
  if (!selectedKey.value) return { scoped: [], defaultActivated: [] };

  const key = selectedKey.value;
  const scopes = key.scopes || {};
  const hasAllScopes = scopes.apis?.includes('*');

  // Build full tool list
  const allTools = [];

  // Legacy registered APIs
  for (const api of registeredApis.value) {
    allTools.push({
      name: api.name,
      displayName: api.display_name || api.name,
      description: api.description,
      type: 'legacy',
    });
  }

  // OpenAPI tools (each operation is a separate tool)
  for (const spec of openApiTools.value) {
    for (const tool of spec.tools || []) {
      allTools.push({
        name: tool.id,
        displayName: tool.id,
        description: tool.summary || `Call ${tool.method} ${tool.path}`,
        type: 'openapi',
        specName: spec.name,
      });
    }
  }

  // Filter by scope
  const scopedTools = hasAllScopes
    ? allTools
    : allTools.filter((t) => scopes.apis?.includes(t.name) || scopes.apis?.includes(t.specName));

  // Determine default activated tools
  const defaultTools = key.default_tools || [];
  const hasAllDefault = defaultTools.includes('*');
  const defaultActivated = hasAllDefault
    ? scopedTools
    : scopedTools.filter((t) => defaultTools.includes(t.name));

  return { scoped: scopedTools, defaultActivated };
});

onMounted(() => {
  fetchKeys();
  fetchApis();
  fetchTools();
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
