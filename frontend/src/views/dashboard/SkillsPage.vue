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
          {{ $t('skills.syncGitLab') }}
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
      <GlassCard
        v-for="(skill, idx) in skills"
        :key="skill.name"
        variant="border"
        class="card-enter skill-card hover-lift"
        :style="{ animationDelay: `${idx * 60}ms` }"
      >
        <div class="skill-header">
          <div class="skill-icon" :style="{ background: getCategoryGradient(skill.category) }">
            <n-icon :size="20" :component="getCategoryIcon(skill.category)" color="#fff" />
          </div>
          <n-button size="tiny" ghost type="error" @click="handleDeleteSkill(skill.name)" class="delete-btn">
            <n-icon :component="TrashOutline" />
          </n-button>
        </div>

        <div class="skill-name">{{ skill.name }}</div>
        <p class="skill-desc" v-if="skill.description">{{ skill.description }}</p>

        <div class="skill-tags">
          <span class="glass-pill" v-if="skill.category">
            <span class="category-dot" :style="{ background: getCategoryColor(skill.category) }" />
            {{ skill.category }}
          </span>
          <span class="glass-pill" :class="skill.status === 'online' ? 'pill-online' : 'pill-offline'">
            <span class="status-dot" :class="skill.status === 'online' ? 'status-dot--online' : 'status-dot--offline'" style="width: 6px; height: 6px;" />
            {{ skill.status }}
          </span>
          <span class="glass-pill" v-if="skill.source">
            {{ skill.source }}
          </span>
        </div>

        <div class="skill-meta">
          <span class="meta-item">
            <n-icon :size="14" :component="ExtensionPuzzleOutline" />
            {{ $t('skills.toolsCount', { n: (skill.tools ?? []).length }) }}
          </span>
          <span v-if="skill.tags?.length" class="meta-item">
            {{ skill.tags.join(', ') }}
          </span>
        </div>
      </GlassCard>
    </div>

    <!-- Loading / Empty -->
    <GlassCard v-if="skillsLoading" class="card-enter" padding="48px">
      <div class="empty-state">
        <n-spin size="medium" />
        <p>{{ $t('skills.loading') }}</p>
      </div>
    </GlassCard>

    <GlassCard v-if="!skillsLoading && !skills.length" class="card-enter" padding="48px">
      <div class="empty-state">
        <n-icon :size="48" color="#64748b" :component="CubeOutline" />
        <p>{{ $t('skills.empty') }}</p>
        <n-button type="primary" size="small" @click="showSkillModal = true">{{ $t('skills.createFirst') }}</n-button>
      </div>
    </GlassCard>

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

    <!-- GitLab Sync Modal -->
    <n-modal v-model:show="showGitLabModal" preset="dialog" :title="$t('skills.syncFromGitLab')" :style="{ maxWidth: '480px' }">
      <n-form :model="gitlabForm" label-placement="left" label-width="80">
        <n-form-item :label="$t('common.project')">
          <n-input v-model:value="gitlabForm.project" :placeholder="$t('skills.projectPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.branch')">
          <n-input v-model:value="gitlabForm.branch" :placeholder="$t('skills.branchPlaceholder')" />
        </n-form-item>
        <n-form-item :label="$t('common.token')">
          <n-input v-model:value="gitlabForm.token" type="password" :placeholder="$t('skills.tokenPlaceholder')" />
        </n-form-item>
      </n-form>
      <template #action>
        <n-space>
          <n-button @click="showGitLabModal = false">{{ $t('common.cancel') }}</n-button>
          <n-button type="primary" @click="handleConfirmGitLabSync" :loading="syncing">{{ $t('skills.sync') }}</n-button>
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
  CubeOutline,
  AddOutline,
  RefreshOutline,
  SyncOutline,
  TrashOutline,
  ExtensionPuzzleOutline,
  DocumentTextOutline,
  CodeSlashOutline,
  PeopleOutline,
  SettingsOutline,
} from '@vicons/ionicons5';
import {
  getSkills, createSkill, deleteSkill, reloadSkills, syncSkills,
} from '../../api/index.js';
import GlassCard from '../../components/ui/GlassCard.vue';

const { t } = useI18n();
const message = useMessage();
const skills = ref([]);
const skillsLoading = ref(true);
const showSkillModal = ref(false);
const skillSubmitting = ref(false);
const skillForm = ref({ name: '', status: 'online', category: '', roles: ['developer'] });

const showGitLabModal = ref(false);
const syncing = ref(false);
const gitlabForm = ref({ project: 'skills/internal-mcp', branch: 'main', token: '' });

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
  showGitLabModal.value = true;
}

async function handleConfirmGitLabSync() {
  syncing.value = true;
  try {
    const { data } = await syncSkills(gitlabForm.value);
    message.success(`Synced ${data.synced} skills from ${data.source}`);
    showGitLabModal.value = false;
    await fetchSkills();
  } catch (e) {
    message.error(`GitLab sync failed: ${e.response?.data?.error || e.message}`);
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
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.skill-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skill-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.skill-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.delete-btn {
  opacity: 0;
  transition: opacity 0.2s ease;
}

.skill-card:hover .delete-btn {
  opacity: 1;
}

.skill-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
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

.skill-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.category-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}

.pill-online {
  color: var(--accent-emerald);
}

.pill-offline {
  color: var(--accent-rose);
}

.skill-meta {
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--glass-border);
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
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
