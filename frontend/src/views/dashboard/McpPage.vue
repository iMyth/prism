<template>
  <div class="mcp-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('mcp.title') }}</h2>
        <p class="page-desc">{{ $t('mcp.desc') }}</p>
      </div>
      <n-space>
        <n-button ghost size="small" @click="handleProbeAll" :loading="probingAll">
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
      <div
        v-for="(server, idx) in mcpServers"
        :key="server.name"
        class="card-enter server-card hover-lift"
        :style="{ animationDelay: `${idx * 80}ms` }"
      >
        <!-- Header -->
        <div class="server-header">
          <div class="server-name-row">
            <div class="server-icon">
              <n-icon :size="18" :component="ServerOutline" />
            </div>
            <div class="server-title">
              <span class="server-name">{{ server.name }}</span>
              <span class="server-url">{{ server.url }}</span>
            </div>
          </div>
          <div class="server-status" :class="server.status === 'online' ? 'status-online' : 'status-offline'">
            <span class="status-dot" :class="server.status === 'online' ? 'status-dot--online' : 'status-dot--offline'" />
            {{ server.status }}
          </div>
        </div>

        <!-- Description -->
        <p class="server-desc" v-if="server.description">{{ server.description }}</p>

        <!-- Stats -->
        <div class="server-meta">
          <div class="meta-item">
            <span class="meta-label">{{ $t('mcp.tools') }}</span>
            <span class="meta-value">{{ (server.tools ?? []).length }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">{{ $t('mcp.lastProbed') }}</span>
            <span class="meta-value">{{ server.last_probed ? formatTime(server.last_probed) : $t('mcp.never') }}</span>
          </div>
          <div class="meta-item" v-if="server.probe_latency">
            <span class="meta-label">延迟</span>
            <span class="meta-value">{{ server.probe_latency }}ms</span>
          </div>
        </div>

        <!-- Tools List (expandable) -->
        <div class="server-tools" v-if="server.tools?.length">
          <div class="tools-header" @click="toggleTools(server.name)">
            <span class="tools-toggle">{{ expandedTools.has(server.name) ? '▾' : '▸' }}</span>
            <span class="tools-label">工具列表</span>
          </div>
          <transition name="collapse">
            <div v-if="expandedTools.has(server.name)" class="tools-list">
              <div v-for="tool in server.tools" :key="tool.name" class="tool-item">
                <span class="tool-name">{{ tool.name }}</span>
                <span class="tool-desc" v-if="tool.description">{{ tool.description }}</span>
              </div>
            </div>
          </transition>
        </div>

        <!-- Roles -->
        <div class="server-roles" v-if="server.roles?.length">
          <span v-for="role in server.roles" :key="role" class="skill-tag">{{ role }}</span>
        </div>

        <!-- Error message -->
        <div class="server-error" v-if="server.probe_error && server.status === 'offline'">
          <n-icon :size="12" :component="AlertCircleOutline" />
          {{ server.probe_error }}
        </div>

        <!-- Actions -->
        <div class="server-actions">
          <n-button size="small" ghost @click="handleDiscover(server.name)" :loading="discovering === server.name">
            <template #icon><n-icon :component="SearchOutline" /></template>
            嗅探工具
          </n-button>
          <n-button size="small" ghost @click="handleProbe(server.name)" :loading="probing === server.name">
            {{ $t('mcp.probe') }}
          </n-button>
          <n-button size="small" ghost @click="handleEditMcp(server)">
            <template #icon><n-icon :component="CreateOutline" /></template>
          </n-button>
          <n-button size="small" ghost type="error" @click="handleDeleteMcp(server.name)">
            <template #icon><n-icon :component="TrashOutline" /></template>
          </n-button>
        </div>
      </div>
    </div>

    <!-- Loading / Empty -->
    <div v-if="mcpLoading" class="card-enter" style="padding: 48px; text-align: center;">
      <n-spin size="medium" />
      <p style="color: var(--text-muted); margin-top: 12px;">{{ $t('mcp.loading') }}</p>
    </div>

    <div v-if="!mcpLoading && !mcpServers.length" class="card-enter empty-state-wrap">
      <n-icon :size="48" color="#64748b" :component="ServerOutline" />
      <p>{{ $t('mcp.empty') }}</p>
      <n-button type="primary" size="small" @click="handleCreateMcp">{{ $t('mcp.registerFirst') }}</n-button>
    </div>

    <!-- Register/Edit Modal -->
    <n-modal v-model:show="showMcpModal" preset="dialog" :title="editingServer ? $t('mcp.editServer') : $t('mcp.registerNew')" :style="{ maxWidth: '520px' }">
      <n-form :model="mcpForm" label-placement="left" label-width="80">
        <n-form-item :label="$t('common.name')">
          <n-input v-model:value="mcpForm.name" :placeholder="$t('mcp.namePlaceholder')" :disabled="!!editingServer" />
        </n-form-item>
        <n-form-item :label="$t('common.url')">
          <n-input v-model:value="mcpForm.url" :placeholder="$t('mcp.urlPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.desc')">
          <n-input v-model:value="mcpForm.description" type="textarea" :rows="2" :placeholder="$t('mcp.descPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.roles')">
          <n-select v-model:value="mcpForm.roles" multiple :options="roleOptions" />
        </n-form-item>
        <n-form-item label="Headers">
          <n-input
            v-model:value="mcpForm.headersJson"
            type="textarea"
            :rows="3"
            placeholder='{"Authorization": "Bearer xxx"}'
          />
          <div class="form-hint">可选，用于认证的额外 HTTP 头 (JSON 格式)</div>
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
import { ref, reactive, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  NIcon, NButton, NSpace, NModal, NForm, NFormItem, NInput, NSelect, NSpin, useMessage,
} from 'naive-ui';
import {
  ServerOutline,
  PulseOutline,
  AddOutline,
  CreateOutline,
  SearchOutline,
  TrashOutline,
  AlertCircleOutline,
} from '@vicons/ionicons5';
import {
  getMcpServers, registerMcpServer, updateMcpServer, probeMcpServer,
  discoverMcpServer, deleteMcpServer,
} from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();
const mcpServers = ref([]);
const mcpLoading = ref(true);
const showMcpModal = ref(false);
const probingAll = ref(false);
const probing = ref(null);
const discovering = ref(null);
const mcpSubmitting = ref(false);
const editingServer = ref(null);
const expandedTools = reactive(new Set());

const mcpForm = ref({
  name: '',
  url: '',
  description: '',
  roles: ['admin', 'developer'],
  headersJson: '',
});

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

function toggleTools(name) {
  if (expandedTools.has(name)) {
    expandedTools.delete(name);
  } else {
    expandedTools.add(name);
  }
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
  editingServer.value = null;
  mcpForm.value = { name: '', url: '', description: '', roles: ['admin', 'developer'], headersJson: '' };
  showMcpModal.value = true;
}

function handleEditMcp(server) {
  editingServer.value = server;
  mcpForm.value = {
    name: server.name,
    url: server.url,
    description: server.description || '',
    roles: server.roles || ['admin', 'developer'],
    headersJson: server.headers && Object.keys(server.headers).length ? JSON.stringify(server.headers, null, 2) : '',
  };
  showMcpModal.value = true;
}

function closeMcpModal() {
  showMcpModal.value = false;
  editingServer.value = null;
}

async function handleSubmitMcp() {
  // Parse headers
  let headers = {};
  if (mcpForm.value.headersJson.trim()) {
    try {
      headers = JSON.parse(mcpForm.value.headersJson);
    } catch {
      message.error('Headers JSON 格式错误');
      return;
    }
  }

  mcpSubmitting.value = true;
  try {
    const payload = {
      name: mcpForm.value.name,
      url: mcpForm.value.url,
      description: mcpForm.value.description,
      roles: mcpForm.value.roles,
      headers,
    };

    if (editingServer.value) {
      await updateMcpServer(editingServer.value.name, payload);
      message.success(t('mcp.serverUpdated'));
    } else {
      await registerMcpServer(payload);
      message.success(t('mcp.serverRegistered'));
    }
    closeMcpModal();

    // Wait a bit for auto-discover, then refresh
    await new Promise((r) => setTimeout(r, 2000));
    await fetchMcpServers();
  } catch (e) {
    message.error(e.response?.data?.error || (editingServer.value ? 'Update failed' : 'Registration failed'));
  } finally {
    mcpSubmitting.value = false;
  }
}

async function handleDiscover(name) {
  discovering.value = name;
  try {
    const { data } = await discoverMcpServer(name);
    message.success(`${name}: 发现 ${data.tools.length} 个工具 (${data.latency}ms)`);
    await fetchMcpServers();
  } catch (e) {
    message.error(`嗅探失败: ${e.response?.data?.error || e.message}`);
  } finally {
    discovering.value = null;
  }
}

async function handleProbe(name) {
  probing.value = name;
  try {
    const { data } = await probeMcpServer(name);
    message.success(`${name}: ${data.status} (${data.latency}ms)`);
    await fetchMcpServers();
  } catch {
    message.error('Probe failed');
  } finally {
    probing.value = null;
  }
}

async function handleProbeAll() {
  probingAll.value = true;
  try {
    await Promise.all(mcpServers.value.map((s) => probeMcpServer(s.name).catch(() => {})));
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
  gap: 12px;
}

.server-card {
  background: var(--glass-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  overflow: hidden;
}

.server-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.3), rgba(139, 92, 246, 0.1), transparent, transparent);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}

.server-card:hover {
  background: var(--glass-bg-hover);
  border-color: var(--glass-border-hover);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.server-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.server-name-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.server-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-indigo);
  flex-shrink: 0;
}

.server-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.server-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.server-url {
  font-size: 11px;
  color: var(--text-muted);
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.server-status {
  font-size: 11px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 20px;
  flex-shrink: 0;
}

.status-online {
  color: var(--accent-emerald, #10b981);
  background: rgba(16, 185, 129, 0.1);
}

.status-offline {
  color: var(--accent-rose, #f43f5e);
  background: rgba(244, 63, 94, 0.1);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}

.status-dot--online {
  background: var(--accent-emerald, #10b981);
  box-shadow: 0 0 6px var(--accent-emerald, #10b981);
}

.status-dot--offline {
  background: var(--accent-rose, #f43f5e);
}

.server-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
}

.server-meta {
  display: flex;
  gap: 20px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-label {
  font-size: 10px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.meta-value {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

/* Tools section */
.server-tools {
  border: 1px solid var(--glass-border);
  border-radius: 8px;
  overflow: hidden;
}

.tools-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  background: rgba(99, 102, 241, 0.04);
  transition: background 0.2s;
  user-select: none;
}

.tools-header:hover {
  background: rgba(99, 102, 241, 0.08);
}

.tools-toggle {
  font-size: 10px;
  width: 10px;
  text-align: center;
}

.tools-label {
  flex: 1;
}

.tools-list {
  padding: 4px 0;
}

.tool-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 5px 12px;
  font-size: 12px;
}

.tool-item:not(:last-child) {
  border-bottom: 1px solid rgba(148, 163, 184, 0.08);
}

.tool-name {
  font-weight: 500;
  color: var(--accent-indigo, #6366f1);
  white-space: nowrap;
  font-family: var(--font-mono, monospace);
  flex-shrink: 0;
}

.tool-desc {
  color: var(--text-muted);
  line-height: 1.4;
}

/* Roles */
.server-roles {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.skill-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(99, 102, 241, 0.08);
  color: var(--accent-indigo, #6366f1);
}

/* Error */
.server-error {
  font-size: 11px;
  color: var(--accent-rose, #f43f5e);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: rgba(244, 63, 94, 0.06);
  border-radius: 6px;
}

/* Actions */
.server-actions {
  display: flex;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--glass-border);
}

/* Form hint */
.form-hint {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
}

/* Collapse transition */
.collapse-enter-active,
.collapse-leave-active {
  transition: all 0.2s ease;
  max-height: 400px;
  overflow: hidden;
}

.collapse-enter-from,
.collapse-leave-to {
  max-height: 0;
  opacity: 0;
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
