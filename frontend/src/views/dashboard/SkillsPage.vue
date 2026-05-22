<template>
  <div class="skills-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('skills.title') }}</h2>
        <p class="page-desc">{{ $t('skills.desc') }}</p>
      </div>
      <n-space>
        <n-button ghost size="small" @click="handleGitLabSync" :loading="syncing">
          <template #icon><n-icon :component="SyncOutline" /></template>
          {{ syncing ? $t('skills.syncing') : $t('skills.syncGitLab') }}
        </n-button>
        <n-button ghost size="small" @click="handleReload" :loading="skillsLoading">
          <template #icon><n-icon :component="RefreshOutline" /></template>
          {{ $t('skills.reload') }}
        </n-button>
        <n-button type="primary" size="small" @click="showSkillModal = true">
          <template #icon><n-icon :component="AddOutline" /></template>
          {{ $t('skills.createSkill') }}
        </n-button>
      </n-space>
    </div>

    <!-- Skills Grid -->
    <div v-if="!skillsLoading && skills.length" class="skills-grid">
      <div
        v-for="(skill, idx) in skills"
        :key="skill.name"
        class="card-enter skill-card hover-lift"
        :style="{ animationDelay: `${idx * 60}ms` }"
        @click="openDetail(skill)"
      >
        <div class="skill-card-inner">
          <!-- Header: icon + name + status -->
          <div class="skill-header">
            <div class="skill-icon" :style="{ background: getCategoryGradient(skill.category) }">
              <n-icon :size="18" :component="getCategoryIcon(skill.category)" color="#fff" />
            </div>
            <div class="skill-title">
              <span class="skill-name">{{ skill.name }}</span>
              <span class="skill-source" v-if="skill.source">{{ skill.source }}</span>
            </div>
            <div class="skill-status" :class="skill.status === 'online' ? 'status-online' : 'status-offline'">
              <span class="status-dot" :class="skill.status === 'online' ? 'status-dot--online' : 'status-dot--offline'" />
              {{ skill.status || 'unknown' }}
            </div>
          </div>

          <!-- Description -->
          <p class="skill-desc" v-if="skill.description">{{ skill.description }}</p>

          <!-- Footer: tags + link -->
          <div class="skill-footer">
            <div class="skill-tags">
              <span class="skill-tag" v-if="skill.category">{{ skill.category }}</span>
              <span class="skill-tag" v-for="tag in (skill.tags || []).slice(0, 3)" :key="tag">{{ tag }}</span>
            </div>
            <div class="skill-footer-right">
              <a
                v-if="skill.gitlab?.url"
                :href="skill.gitlab.url"
                target="_blank"
                class="gitlab-link"
                @click.stop
                title="Open in GitLab"
              >
                <n-icon :size="14" :component="OpenOutline" />
              </a>
              <n-button size="tiny" ghost type="error" @click.stop="handleDeleteSkill(skill.name)" class="delete-btn">
                <n-icon :component="TrashOutline" />
              </n-button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Loading / Empty -->
    <div v-if="skillsLoading" class="card-enter" style="padding: 48px; text-align: center;">
      <n-spin size="medium" />
      <p style="color: var(--text-muted); margin-top: 12px;">{{ $t('skills.loading') }}</p>
    </div>

    <div v-if="!skillsLoading && !skills.length" class="card-enter empty-state-wrap">
      <n-icon :size="48" color="#64748b" :component="CubeOutline" />
      <p>{{ $t('skills.empty') }}</p>
      <n-button type="primary" size="small" @click="showSkillModal = true">{{ $t('skills.createFirst') }}</n-button>
    </div>

    <!-- Create Skill Modal -->
    <n-modal v-model:show="showSkillModal" preset="dialog" :title="$t('skills.createTitle')" :style="{ maxWidth: '480px' }">
      <n-form :model="skillForm" label-placement="left" label-width="80">
        <n-form-item :label="$t('common.name')">
          <n-input v-model:value="skillForm.name" :placeholder="$t('skills.namePlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.status')">
          <n-select v-model:value="skillForm.status" :options="statusOptions" />
        </n-form-item>
        <n-form-item :label="$t('common.category')">
          <n-input v-model:value="skillForm.category" :placeholder="$t('skills.categoryPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.roles')">
          <n-select v-model:value="skillForm.roles" multiple :options="roleOptions" />
        </n-form-item>
      </n-form>
      <template #action>
        <n-space>
          <n-button @click="showSkillModal = false">{{ $t('common.cancel') }}</n-button>
          <n-button type="primary" @click="handleCreateSkill" :loading="skillSubmitting">{{ $t('common.create') }}</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- Skill Detail Drawer -->
    <n-drawer v-model:show="showDetail" :width="560" placement="right">
      <n-drawer-content v-if="detailSkill" :title="detailSkill.name" closable>
        <template #header-extra>
          <div class="drawer-status" :class="detailSkill.status === 'online' ? 'status-online' : 'status-offline'">
            <span class="status-dot" :class="detailSkill.status === 'online' ? 'status-dot--online' : 'status-dot--offline'" />
            {{ detailSkill.status || 'unknown' }}
          </div>
        </template>

        <!-- Info Section -->
        <div class="detail-info">
          <p v-if="detailSkill.description" class="detail-desc">{{ detailSkill.description }}</p>
          <div class="detail-meta-grid">
            <div class="detail-meta-item" v-if="detailSkill.source">
              <span class="detail-meta-label">来源</span>
              <span class="detail-meta-value">{{ detailSkill.source }}</span>
            </div>
            <div class="detail-meta-item" v-if="detailSkill.category">
              <span class="detail-meta-label">分类</span>
              <span class="detail-meta-value">{{ detailSkill.category }}</span>
            </div>
            <div class="detail-meta-item" v-if="detailSkill.gitlab?.repo">
              <span class="detail-meta-label">仓库</span>
              <a :href="detailSkill.gitlab.url" target="_blank" class="detail-meta-link">
                {{ detailSkill.gitlab.group }}/{{ detailSkill.gitlab.repo }}
                <n-icon :size="12" :component="OpenOutline" />
              </a>
            </div>
            <div class="detail-meta-item" v-if="detailSkill.synced_at">
              <span class="detail-meta-label">同步时间</span>
              <span class="detail-meta-value">{{ new Date(detailSkill.synced_at).toLocaleString() }}</span>
            </div>
          </div>
        </div>

        <!-- README Section -->
        <n-divider style="margin: 16px 0;" />
        <div class="detail-readme-section">
          <div class="detail-section-title">README</div>
          <div v-if="readmeLoading" style="padding: 24px; text-align: center;">
            <n-spin size="small" />
          </div>
          <div v-else-if="readmeContent" class="markdown-body" v-html="readmeContent" />
          <div v-else class="readme-empty">
            <n-icon :size="32" color="#94a3b8" :component="DocumentTextOutline" />
            <p>暂无 README</p>
          </div>
        </div>
      </n-drawer-content>
    </n-drawer>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { marked } from 'marked';
import {
  NIcon, NButton, NSpace, NModal, NForm, NFormItem, NInput, NSelect, NSpin,
  NDrawer, NDrawerContent, NDivider, useMessage,
} from 'naive-ui';
import {
  CubeOutline,
  AddOutline,
  RefreshOutline,
  SyncOutline,
  TrashOutline,
  OpenOutline,
  DocumentTextOutline,
  CodeSlashOutline,
  PeopleOutline,
  SettingsOutline,
} from '@vicons/ionicons5';
import {
  getSkills, getSkillReadme, createSkill, deleteSkill, reloadSkills, syncSkills,
} from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();
const skills = ref([]);
const skillsLoading = ref(true);
const showSkillModal = ref(false);
const skillSubmitting = ref(false);
const skillForm = ref({ name: '', status: 'online', category: '', roles: ['developer'] });

const syncing = ref(false);

// Detail drawer state
const showDetail = ref(false);
const detailSkill = ref(null);
const readmeContent = ref('');
const readmeLoading = ref(false);

const roleOptions = [
  { label: 'admin', value: 'admin' },
  { label: 'developer', value: 'developer' },
];

const statusOptions = [
  { label: 'online', value: 'online' },
  { label: 'offline', value: 'offline' },
];

const categoryMap = {
  hr: { icon: PeopleOutline, color: '#f59e0b', gradient: 'linear-gradient(135deg, #f59e0b, #fbbf24)' },
  docs: { icon: DocumentTextOutline, color: '#22d3ee', gradient: 'linear-gradient(135deg, #22d3ee, #67e8f9)' },
  devops: { icon: CodeSlashOutline, color: '#10b981', gradient: 'linear-gradient(135deg, #10b981, #34d399)' },
};

function getCategoryIcon(category) {
  return categoryMap[category]?.icon || SettingsOutline;
}

function getCategoryColor(category) {
  return categoryMap[category]?.color || '#6366f1';
}

function getCategoryGradient(category) {
  return categoryMap[category]?.gradient || 'linear-gradient(135deg, #6366f1, #8b5cf6)';
}

async function fetchSkills() {
  skillsLoading.value = true;
  try {
    const { data } = await getSkills();
    skills.value = data;
  } catch {
    message.error('Failed to fetch skills');
  } finally {
    skillsLoading.value = false;
  }
}

async function openDetail(skill) {
  detailSkill.value = skill;
  showDetail.value = true;
  readmeContent.value = '';
  readmeLoading.value = true;

  try {
    const { data } = await getSkillReadme(skill.name);
    readmeContent.value = data.readme ? marked(data.readme) : '';
  } catch {
    readmeContent.value = '';
  } finally {
    readmeLoading.value = false;
  }
}

async function handleCreateSkill() {
  skillSubmitting.value = true;
  try {
    await createSkill(skillForm.value);
    message.success(t('skills.skillCreated'));
    showSkillModal.value = false;
    skillForm.value = { name: '', status: 'online', category: '', roles: ['developer'] };
    await fetchSkills();
  } catch {
    message.error('Creation failed');
  } finally {
    skillSubmitting.value = false;
  }
}

async function handleDeleteSkill(name) {
  try {
    await deleteSkill(name);
    message.success(t('skills.skillDeleted'));
    await fetchSkills();
  } catch {
    message.error('Delete failed');
  }
}

async function handleReload() {
  try {
    await reloadSkills();
    message.success(t('skills.skillsReloaded'));
    await fetchSkills();
  } catch {
    message.error('Reload failed');
  }
}

async function handleGitLabSync() {
  if (syncing.value) return;
  syncing.value = true;
  try {
    const { data } = await syncSkills({});
    message.success(`同步完成：${data.synced} 个 skills`);
    await fetchSkills();
  } catch (e) {
    message.error(`GitLab 同步失败: ${e.response?.data?.error || e.message}`);
  } finally {
    syncing.value = false;
  }
}

onMounted(fetchSkills);
</script>

<style scoped>
.skills-page {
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

.skills-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 12px;
}

.skill-card {
  background: var(--glass-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  overflow: hidden;
}

.skill-card::before {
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

.skill-card:hover {
  background: var(--glass-bg-hover);
  border-color: var(--glass-border-hover);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.skill-card-inner {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skill-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.skill-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.skill-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.skill-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.skill-source {
  font-size: 11px;
  color: var(--text-muted);
}

.skill-status {
  font-size: 11px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 20px;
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

.skill-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.skill-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid var(--glass-border);
}

.skill-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
}

.skill-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(99, 102, 241, 0.08);
  color: var(--accent-indigo, #6366f1);
  white-space: nowrap;
}

.skill-footer-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.gitlab-link {
  color: var(--text-muted);
  display: flex;
  align-items: center;
  padding: 4px;
  border-radius: 4px;
  transition: all 0.2s;
}

.gitlab-link:hover {
  color: var(--accent-indigo, #6366f1);
  background: rgba(99, 102, 241, 0.1);
}

.delete-btn {
  opacity: 0;
  transition: opacity 0.2s ease;
}

.skill-card:hover .delete-btn {
  opacity: 1;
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

/* Drawer status badge */
.drawer-status {
  font-size: 12px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 20px;
}

/* Detail info section */
.detail-info {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-desc {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0;
}

.detail-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.detail-meta-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.detail-meta-label {
  font-size: 11px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.detail-meta-value {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

.detail-meta-link {
  font-size: 13px;
  color: var(--accent-indigo, #6366f1);
  font-weight: 500;
  text-decoration: none;
  display: flex;
  align-items: center;
  gap: 3px;
}

.detail-meta-link:hover {
  text-decoration: underline;
}

/* README section */
.detail-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 12px;
}

.readme-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px;
  color: var(--text-muted);
  font-size: 13px;
}

.readme-empty p { margin: 0; }

/* Markdown rendered content */
.markdown-body {
  font-size: 14px;
  line-height: 1.7;
  color: var(--text-primary);
  word-wrap: break-word;
}

.markdown-body :deep(h1) { font-size: 22px; font-weight: 700; margin: 20px 0 12px; border-bottom: 1px solid var(--glass-border); padding-bottom: 8px; }
.markdown-body :deep(h2) { font-size: 18px; font-weight: 600; margin: 18px 0 10px; }
.markdown-body :deep(h3) { font-size: 15px; font-weight: 600; margin: 14px 0 8px; }
.markdown-body :deep(p) { margin: 8px 0; }
.markdown-body :deep(ul), .markdown-body :deep(ol) { padding-left: 20px; margin: 8px 0; }
.markdown-body :deep(li) { margin: 4px 0; }
.markdown-body :deep(code) {
  background: rgba(99, 102, 241, 0.08);
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 13px;
  font-family: var(--font-mono, monospace);
}
.markdown-body :deep(pre) {
  background: rgba(0, 0, 0, 0.06);
  padding: 14px;
  border-radius: 8px;
  overflow-x: auto;
  margin: 12px 0;
}
.markdown-body :deep(pre code) {
  background: none;
  padding: 0;
  font-size: 13px;
}
.markdown-body :deep(a) {
  color: var(--accent-indigo, #6366f1);
  text-decoration: none;
}
.markdown-body :deep(a:hover) {
  text-decoration: underline;
}
.markdown-body :deep(blockquote) {
  border-left: 3px solid var(--accent-indigo, #6366f1);
  padding-left: 12px;
  margin: 12px 0;
  color: var(--text-secondary);
}
.markdown-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 12px 0;
  font-size: 13px;
}
.markdown-body :deep(th), .markdown-body :deep(td) {
  border: 1px solid var(--glass-border);
  padding: 8px 10px;
  text-align: left;
}
.markdown-body :deep(th) {
  background: rgba(99, 102, 241, 0.06);
  font-weight: 600;
}
.markdown-body :deep(img) {
  max-width: 100%;
  border-radius: 8px;
}
.markdown-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--glass-border);
  margin: 16px 0;
}
</style>
