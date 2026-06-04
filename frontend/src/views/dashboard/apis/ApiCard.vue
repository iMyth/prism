<template>
  <div class="api-card hover-lift">
    <div class="api-header">
      <div class="api-name-row">
        <div class="api-icon">
          <n-icon :size="18" :component="CodeSlashOutline" />
        </div>
        <div class="api-title">
          <span class="api-name">{{ api.display_name || api.name }}</span>
          <span class="api-tool-name">{{ api.namespace && api.namespace !== 'default' ? `${api.namespace}.${api.name}` : api.name }}</span>
        </div>
      </div>
      <div class="api-badges">
        <span v-if="api.namespace && api.namespace !== 'default'" class="namespace-badge">{{ api.namespace }}</span>
        <div class="api-status" :class="`status-${api.status}`">
          <span class="status-dot" :class="`status-dot--${api.status}`" />
          {{ api.status }}
        </div>
      </div>
    </div>

    <p class="api-desc" v-if="api.description">{{ api.description }}</p>

    <div class="api-endpoint">
      <span class="method-badge" :class="`method-${api.endpoint.method.toLowerCase()}`">
        {{ api.endpoint.method }}
      </span>
      <span class="endpoint-url">{{ api.endpoint.url }}</span>
    </div>

    <div class="api-meta">
      <div class="meta-item">
        <span class="meta-label">{{ $t('apis.params') }}</span>
        <span class="meta-value">{{ (api.parameters || []).length }}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">{{ $t('apis.auth') }}</span>
        <span class="meta-value">{{ authLabel(api.auth) }}</span>
      </div>
      <div class="meta-item" v-if="api.category">
        <span class="meta-label">{{ $t('apis.category') }}</span>
        <span class="meta-value">{{ api.category }}</span>
      </div>
    </div>

    <div class="api-tags" v-if="api.roles?.length || api.tags?.length">
      <span v-for="role in api.roles" :key="role" class="tag role-tag">{{ role }}</span>
      <span v-for="tag in api.tags" :key="tag" class="tag">{{ tag }}</span>
    </div>

    <div class="api-actions">
      <n-button size="small" ghost @click="$emit('test', api.name)">
        <template #icon><n-icon :component="PlayOutline" /></template>
        {{ $t('apis.test') }}
      </n-button>
      <n-button size="small" ghost @click="$emit('edit', api)">
        <template #icon><n-icon :component="CreateOutline" /></template>
      </n-button>
      <n-button size="small" ghost type="error" @click="$emit('delete', api.name)">
        <template #icon><n-icon :component="TrashOutline" /></template>
      </n-button>
    </div>
  </div>
</template>

<script setup>
import { NIcon, NButton } from 'naive-ui';
import { CodeSlashOutline, CreateOutline, TrashOutline, PlayOutline } from '@vicons/ionicons5';

defineProps({
  api: { type: Object, required: true },
});

defineEmits(['test', 'edit', 'delete']);

function authLabel(auth) {
  const map = { none: '无', bearer: 'Bearer', api_key: 'API Key', basic: 'Basic', custom_header: 'Custom' };
  return map[auth?.type] || '无';
}
</script>

<style scoped>
.api-card {
  background: var(--glass-bg);
  backdrop-filter: blur(16px);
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

.api-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(135deg, rgba(34, 211, 238, 0.3), rgba(99, 102, 241, 0.1), transparent, transparent);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}

.api-card:hover {
  background: var(--glass-bg-hover);
  border-color: var(--glass-border-hover);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.api-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.api-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.namespace-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(99, 102, 241, 0.12);
  color: #6366f1;
  letter-spacing: 0.3px;
}

.api-name-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.api-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(34, 211, 238, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #22d3ee;
  flex-shrink: 0;
}

.api-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.api-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.api-tool-name {
  font-size: 11px;
  color: var(--text-muted);
  font-family: var(--font-mono, monospace);
}

.api-status {
  font-size: 11px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 20px;
  flex-shrink: 0;
}

.status-active { color: #10b981; background: rgba(16, 185, 129, 0.1); }
.status-inactive { color: #94a3b8; background: rgba(148, 163, 184, 0.1); }
.status-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
.status-dot--active { background: #10b981; box-shadow: 0 0 6px #10b981; }
.status-dot--inactive { background: #94a3b8; }

.api-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.api-endpoint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.04);
  border-radius: 6px;
  font-family: var(--font-mono, monospace);
  font-size: 12px;
}

.method-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  letter-spacing: 0.5px;
  flex-shrink: 0;
}

.method-get { background: rgba(16, 185, 129, 0.15); color: #10b981; }
.method-post { background: rgba(99, 102, 241, 0.15); color: #6366f1; }
.method-put { background: rgba(245, 158, 11, 0.15); color: #f59e0b; }
.method-patch { background: rgba(139, 92, 246, 0.15); color: #8b5cf6; }
.method-delete { background: rgba(244, 63, 94, 0.15); color: #f43f5e; }

.endpoint-url {
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.api-meta {
  display: flex;
  gap: 20px;
}

.meta-item { display: flex; flex-direction: column; gap: 2px; }
.meta-label { font-size: 10px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; }
.meta-value { font-size: 13px; color: var(--text-primary); font-weight: 500; }

.api-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(99, 102, 241, 0.08);
  color: #6366f1;
}

.role-tag {
  background: rgba(245, 158, 11, 0.1);
  color: #f59e0b;
}

.api-actions {
  display: flex;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--glass-border);
}
</style>
