<template>
  <div class="mcp-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('mcp.title') }}</h2>
        <p class="page-desc">{{ $t('mcp.desc') }}</p>
      </div>
      <n-space>
        <n-button ghost size="small" @click="handleGitLabSync" :loading="syncing">
          <template #icon><n-icon :component="SyncOutline" /></template>
          {{ syncing ? $t('mcp.syncing') : $t('mcp.syncGitLab') }}
        </n-button>
        <n-button ghost size="small" @click="handleSyncAllMcp" :loading="probingAll">
          <template #icon><n-icon :component="PulseOutline" /></template>
          {{ $t('mcp.probeAll') }}
        </n-button>
        <n-button type="primary" size="small" @click="handleCreateMcp">
          <template #icon><n-icon :component="AddOutline" /></template>
          {{ $t('mcp.registerServer') }}
        </n-button>
      </n-space>
    </div>

    <!-- Server Cards -->
    <div v-if="!mcpLoading && mcpServers.length" class="server-grid">
      <GlassCard
        v-for="(server, idx) in mcpServers"
        :key="server.name"
        variant="border"
        class="card-enter server-card hover-lift"
        :style="{ animationDelay: `${idx * 80}ms` }"
      >
        <div class="server-header">
          <div class="server-name-row">
            <div class="server-icon">
              <n-icon :size="20" :component="ServerOutline" />
            </div>
            <div>
              <div class="server-name">{{ server.name }}</div>
              <div class="server-url">{{ server.url }}</div>
            </div>
          </div>
          <div class="server-status">
            <span class="status-dot" :class="server.status === 'online' ? 'status-dot--online' : 'status-dot--offline'" />
            <span class="status-text" :class="{ online: server.status === 'online' }">{{ server.status }}</span>
          </div>
        </div>

        <p class="server-desc" v-if="server.description">{{ server.description }}</p>

        <div class="server-meta">
          <div class="meta-item">
            <span class="meta-label">{{ $t('mcp.tools') }}</span>
            <span class="meta-value">{{ (server.tools ?? []).length }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">{{ $t('mcp.lastProbed') }}</span>
            <span class="meta-value">{{ server.last_probed ? formatTime(server.last_probed) : $t('mcp.never') }}</span>
          </div>
        </div>

        <div class="server-roles" v-if="server.roles?.length">
          <span v-for="role in server.roles" :key="role" class="glass-pill">{{ role }}</span>
        </div>

        <div class="server-actions">
          <n-button size="small" ghost @click="handleProbe(server.name)" :loading="probing === server.name">
            {{ $t('mcp.probe') }}
          </n-button>
          <n-button size="small" ghost @click="handleEditMcp(server)">
            <template #icon><n-icon :component="CreateOutline" /></template>
            {{ $t('mcp.edit') }}
          </n-button>
          <n-button size="small" ghost type="error" @click="handleDeleteMcp(server.name)">
            {{ $t('mcp.delete') }}
          </n-button>
        </div>
      </GlassCard>
    </div>

    <!-- Loading / Empty State -->
    <GlassCard v-if="mcpLoading" class="card-enter" padding="48px">
      <div class="empty-state">
        <n-spin size="medium" />
        <p>{{ $t('mcp.loading') }}</p>
      </div>
    </GlassCard>

    <GlassCard v-if="!mcpLoading && !mcpServers.length" class="card-enter" padding="48px">
      <div class="empty-state">
        <n-icon :size="48" color="#64748b" :component="ServerOutline" />
        <p>{{ $t('mcp.empty') }}</p>
        <n-button type="primary" size="small" @click="handleCreateMcp">{{ $t('mcp.registerFirst') }}</n-button>
      </div>
    </GlassCard>

    <!-- Register/Edit Modal -->
    <n-modal v-model:show="showMcpModal" preset="dialog" :title="editingServer ? $t('mcp.editServer') : $t('mcp.registerNew')" :style="{ maxWidth: '480px' }">
      <n-form :model="mcpForm" label-placement="left" label-width="80">
        <n-form-item :label="$t('common.name')">
          <n-input v-model:value="mcpForm.name" :placeholder="$t('mcp.namePlaceholder')" :disabled="!!editingServer" />
        </n-form-item>
        <n-form-item :label="$t('common.url')">
          <n-input v-model:value="mcpForm.url" :placeholder="$t('mcp.urlPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.desc')">
          <n-input v-model:value="mcpForm.description" type="textarea" :placeholder="$t('mcp.descPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.roles')">
          <n-select v-model:value="mcpForm.roles" multiple :options="roleOptions" />
        </n-form-item>
      </n-form>
      <template #action>
        <n-space>
          <n-button @click="closeMcpModal">{{ $t('common.cancel') }}</n-button>
          <n-button type="primary" @click="handleSubmitMcp" :loading="mcpSubmitting">
            {{ editingServer ? $t('common.update') : $t('mcp.registerServer') }}
          </n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  NIcon, NButton, NSpace, NModal, NForm, NFormItem, NInput, NSelect, NSpin, useMessage,
} from 'naive-ui';
import {
  ServerOutline,
  PulseOutline,
  AddOutline,
  CreateOutline,
  SyncOutline,
} from '@vicons/ionicons5';
import {
  getMcpServers, registerMcpServer, updateMcpServer, probeMcpServer, deleteMcpServer, syncMcpServers,
} from '../../api/index.js';
import GlassCard from '../../components/ui/GlassCard.vue';

const { t } = useI18n();
const message = useMessage();
const mcpServers = ref([]);
const mcpLoading = ref(true);
const showMcpModal = ref(false);
const probingAll = ref(false);
const probing = ref(null);
const mcpSubmitting = ref(false);
const editingServer = ref(null);
const syncing = ref(false);
const mcpForm = ref({ name: '', url: '', description: '', roles: ['admin', 'developer'] });

const roleOptions = [
  { label: 'admin', value: 'admin' },
  { label: 'developer', value: 'developer' },
];

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const diffMs = now - d;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return t('mcp.justNow');
  if (diffMin < 60) return t('mcp.minutesAgo', { n: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('mcp.hoursAgo', { n: diffHr });
  return d.toLocaleDateString();
}

async function fetchMcpServers() {
  mcpLoading.value = true;
  try {
    const { data } = await getMcpServers();
    mcpServers.value = data;
  } catch {
    message.error('Failed to fetch MCP servers');
  } finally {
    mcpLoading.value = false;
  }
}

function handleCreateMcp() {
  closeMcpModal();
  showMcpModal.value = true;
}

function handleEditMcp(server) {
  editingServer.value = server;
  mcpForm.value = {
    name: server.name,
    url: server.url,
    description: server.description || '',
    roles: server.roles || ['admin', 'developer'],
  };
  showMcpModal.value = true;
}

function closeMcpModal() {
  showMcpModal.value = false;
  editingServer.value = null;
  mcpForm.value = { name: '', url: '', description: '', roles: ['admin', 'developer'] };
}

async function handleSubmitMcp() {
  mcpSubmitting.value = true;
  try {
    if (editingServer.value) {
      // Update mode
      const { name, ...updateData } = mcpForm.value;
      await updateMcpServer(editingServer.value.name, updateData);
      message.success(t('mcp.serverUpdated'));
    } else {
      // Create mode
      await registerMcpServer(mcpForm.value);
      message.success(t('mcp.serverRegistered'));
    }
    closeMcpModal();
    await fetchMcpServers();
  } catch {
    message.error(editingServer.value ? 'Update failed' : 'Registration failed');
  } finally {
    mcpSubmitting.value = false;
  }
}

async function handleProbe(name) {
  probing.value = name;
  try {
    const { data } = await probeMcpServer(name);
    message.success(`${name}: ${data.status}`);
    await fetchMcpServers();
  } catch {
    message.error('Probe failed');
  } finally {
    probing.value = null;
  }
}

async function handleGitLabSync() {
  if (syncing.value) return;
  syncing.value = true;
  try {
    const { data } = await syncMcpServers();
    message.success(`同步完成：${data.synced} 个 MCP servers${data.errors > 0 ? `，${data.errors} 个失败` : ''}`);
    await fetchMcpServers();
  } catch (e) {
    message.error(`GitLab 同步失败: ${e.response?.data?.error || e.message}`);
  } finally {
    syncing.value = false;
  }
}

async function handleSyncAllMcp() {
  probingAll.value = true;
  try {
    const promises = mcpServers.value.map((s) => probeMcpServer(s.name).catch(() => {}));
    await Promise.all(promises);
    message.success(t('mcp.allServersProbed'));
    await fetchMcpServers();
  } finally {
    probingAll.value = false;
  }
}

async function handleDeleteMcp(name) {
  try {
    await deleteMcpServer(name);
    message.success(t('mcp.serverRemoved'));
    await fetchMcpServers();
  } catch {
    message.error('Delete failed');
  }
}

onMounted(fetchMcpServers);
</script>

<style scoped>
.mcp-page {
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

.server-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 16px;
}

.server-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.server-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.server-name-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.server-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-indigo);
  flex-shrink: 0;
}

.server-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.server-url {
  font-size: 12px;
  color: var(--text-muted);
  font-family: var(--font-mono, monospace);
  margin-top: 2px;
}

.server-status {
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-text {
  font-size: 12px;
  font-weight: 500;
  color: var(--accent-rose);
}

.status-text.online {
  color: var(--accent-emerald);
}

.server-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
}

.server-meta {
  display: flex;
  gap: 24px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-label {
  font-size: 11px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.meta-value {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

.server-roles {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.server-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid var(--glass-border);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-muted);
  text-align: center;
}

.empty-state p {
  margin: 0;
  font-size: 14px;
}
</style>
