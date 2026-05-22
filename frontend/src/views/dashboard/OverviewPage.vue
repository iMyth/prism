<template>
  <div class="overview-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('overview.title') }}</h2>
        <p class="page-desc">{{ $t('overview.desc') }}</p>
      </div>
      <n-button ghost size="small" @click="fetchTokenStats" :loading="loading">
        <template #icon><n-icon :component="RefreshOutline" /></template>
        {{ $t('common.refresh') }}
      </n-button>
    </div>

    <!-- Stat Cards -->
    <div class="stat-grid">
      <GlassCard v-for="(card, idx) in statCards" :key="card.label" variant="stat" class="card-enter" :style="{ animationDelay: `${idx * 80}ms` }">
        <div class="stat-card">
          <div class="stat-header">
            <div class="stat-icon" :style="{ background: card.gradient }">
              <n-icon :size="22" :component="card.icon" color="#fff" />
            </div>
            <span class="stat-trend" v-if="card.trend">
              {{ card.trend > 0 ? '+' : '' }}{{ card.trend }}%
            </span>
          </div>
          <div class="stat-value">
            <AnimatedCounter :value="card.value" :color="card.color" :duration="1800" />
          </div>
          <div class="stat-label">{{ card.label }}</div>
          <div class="stat-sparkline">
            <Sparkline :data="card.sparkData" :color="card.color" :height="40" />
          </div>
        </div>
      </GlassCard>
    </div>

    <!-- Daily Breakdown Table -->
    <GlassCard class="card-enter daily-card" style="animation-delay: 300ms" padding="0">
      <template #header>
        <div class="section-header" style="padding: 20px 24px 0;">
          <div>
            <h3 class="section-title">{{ $t('overview.dailyTokenUsage') }}</h3>
            <p class="section-desc">{{ $t('overview.last30Days') }}</p>
          </div>
        </div>
      </template>
      <n-data-table
        :columns="dailyColumns"
        :data="dailyStats"
        :pagination="{ pageSize: 10 }"
        size="small"
        style="padding: 0 8px 8px;"
      />
    </GlassCard>

    <!-- Quick Stats Row -->
    <div class="quick-stats card-enter" style="animation-delay: 400ms">
      <GlassCard padding="20px" class="quick-stat-card">
        <div class="quick-stat">
          <div class="quick-stat-icon" style="background: rgba(99, 102, 241, 0.15);">
            <n-icon :size="20" :component="PeopleOutline" color="#6366f1" />
          </div>
          <div>
            <div class="quick-stat-value">{{ totalUsers }}</div>
            <div class="quick-stat-label">{{ $t('overview.activeUsers') }}</div>
          </div>
        </div>
      </GlassCard>
      <GlassCard padding="20px" class="quick-stat-card">
        <div class="quick-stat">
          <div class="quick-stat-icon" style="background: rgba(34, 211, 238, 0.15);">
            <n-icon :size="20" :component="ServerOutline" color="#22d3ee" />
          </div>
          <div>
            <div class="quick-stat-value">{{ mcpCount }}</div>
            <div class="quick-stat-label">{{ $t('overview.mcpServers') }}</div>
          </div>
        </div>
      </GlassCard>
      <GlassCard padding="20px" class="quick-stat-card">
        <div class="quick-stat">
          <div class="quick-stat-icon" style="background: rgba(16, 185, 129, 0.15);">
            <n-icon :size="20" :component="CubeOutline" color="#10b981" />
          </div>
          <div>
            <div class="quick-stat-value">{{ skillCount }}</div>
            <div class="quick-stat-label">{{ $t('overview.skillsLoaded') }}</div>
          </div>
        </div>
      </GlassCard>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import { useI18n } from 'vue-i18n';
import { NIcon, NDataTable, NButton, NTag, useMessage } from 'naive-ui';
import {
  SendOutline,
  ChatbubbleEllipsesOutline,
  StatsChartOutline,
  RefreshOutline,
  PeopleOutline,
  ServerOutline,
  CubeOutline,
  EarthOutline,
} from '@vicons/ionicons5';
import { getTokenStats, getAllTokenStats, getMcpServers, getSkills } from '../../api/index.js';
import GlassCard from '../../components/ui/GlassCard.vue';
import AnimatedCounter from '../../components/ui/AnimatedCounter.vue';
import Sparkline from '../../components/ui/Sparkline.vue';

const { t } = useI18n();
const message = useMessage();
const loading = ref(false);

// Token Stats
const tokenStats = ref({ prompt: 0, completion: 0, total: 0, daily: [] });
const userStats = ref([]);
const globalTotal = ref(0);
const totalUsers = ref(0);
const mcpCount = ref(0);
const skillCount = ref(0);

const statCards = computed(() => {
  const daily = tokenStats.value.daily || [];
  const promptData = daily.slice(-14).map(d => d.prompt || 0);
  const completionData = daily.slice(-14).map(d => d.completion || 0);
  const totalData = daily.slice(-14).map(d => d.total || 0);

  return [
    {
      label: t('overview.promptTokens'),
      value: tokenStats.value.prompt,
      icon: SendOutline,
      color: '#6366f1',
      gradient: 'linear-gradient(135deg, #6366f1, #818cf8)',
      sparkData: promptData,
      trend: null,
    },
    {
      label: t('overview.completionTokens'),
      value: tokenStats.value.completion,
      icon: ChatbubbleEllipsesOutline,
      color: '#8b5cf6',
      gradient: 'linear-gradient(135deg, #8b5cf6, #a78bfa)',
      sparkData: completionData,
      trend: null,
    },
    {
      label: t('overview.totalTokens'),
      value: tokenStats.value.total,
      icon: StatsChartOutline,
      color: '#22d3ee',
      gradient: 'linear-gradient(135deg, #22d3ee, #67e8f9)',
      sparkData: totalData,
      trend: null,
    },
    {
      label: t('overview.globalTotal') || 'Global Total',
      value: globalTotal.value,
      icon: EarthOutline,
      color: '#10b981',
      gradient: 'linear-gradient(135deg, #10b981, #34d399)',
      sparkData: [],
      trend: null,
    },
  ];
});

const dailyColumns = [
  { title: t('overview.date'), key: 'date', width: 140 },
  {
    title: t('overview.prompt'), key: 'prompt',
    render(row) {
      return h('span', { style: 'color: #818cf8; font-weight: 500; font-variant-numeric: tabular-nums;' }, row.prompt?.toLocaleString() || '0');
    },
  },
  {
    title: t('overview.completion'), key: 'completion',
    render(row) {
      return h('span', { style: 'color: #a78bfa; font-weight: 500; font-variant-numeric: tabular-nums;' }, row.completion?.toLocaleString() || '0');
    },
  },
  {
    title: t('overview.total'), key: 'total',
    render(row) {
      return h('span', { style: 'color: #22d3ee; font-weight: 600; font-variant-numeric: tabular-nums;' }, row.total?.toLocaleString() || '0');
    },
  },
  {
    title: t('overview.distribution'), key: 'dist', width: 200,
    render(row) {
      const total = row.total || 1;
      const promptPct = ((row.prompt || 0) / total * 100).toFixed(0);
      const compPct = ((row.completion || 0) / total * 100).toFixed(0);
      return h('div', { style: 'display: flex; gap: 4px; align-items: center; height: 20px;' }, [
        h('div', {
          style: `height: 6px; border-radius: 3px; background: linear-gradient(90deg, #6366f1, #818cf8); width: ${promptPct}%; min-width: 2px;`,
        }),
        h('div', {
          style: `height: 6px; border-radius: 3px; background: linear-gradient(90deg, #8b5cf6, #a78bfa); width: ${compPct}%; min-width: 2px;`,
        }),
      ]);
    },
  },
];

const dailyStats = computed(() => (tokenStats.value.daily || []).slice(0, 30));

async function fetchTokenStats() {
  loading.value = true;
  try {
    const { data } = await getTokenStats();
    tokenStats.value = data;
  } catch {
    tokenStats.value = { prompt: 0, completion: 0, total: 0, daily: [] };
  } finally {
    loading.value = false;
  }
}

async function fetchQuickStats() {
  try {
    const [userData, mcpData, skillData] = await Promise.all([
      getAllTokenStats().catch(() => ({ data: { users: [], global_total: 0, total_users: 0 } })),
      getMcpServers().catch(() => ({ data: [] })),
      getSkills().catch(() => ({ data: [] })),
    ]);
    totalUsers.value = userData.data.total_users || 0;
    globalTotal.value = userData.data.global_total || 0;
    mcpCount.value = (mcpData.data || []).length;
    skillCount.value = (skillData.data || []).length;
  } catch {
    // Silently fail for quick stats
  }
}

onMounted(() => {
  fetchTokenStats();
  fetchQuickStats();
});
</script>

<style scoped>
.overview-page {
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
  color: var(--text-primary);
}

.page-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin: 4px 0 0;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stat-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.stat-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stat-trend {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-emerald);
  background: rgba(16, 185, 129, 0.1);
  padding: 2px 8px;
  border-radius: 6px;
}

.stat-value {
  font-size: 32px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -1px;
}

.stat-label {
  font-size: 13px;
  color: var(--text-muted);
  font-weight: 500;
}

.stat-sparkline {
  margin-top: 8px;
  height: 40px;
}

.daily-card {
  overflow: hidden;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
  color: var(--text-primary);
}

.section-desc {
  font-size: 13px;
  color: var(--text-muted);
  margin: 2px 0 0;
}

.quick-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.quick-stat {
  display: flex;
  align-items: center;
  gap: 14px;
}

.quick-stat-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.quick-stat-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.quick-stat-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}

@media (max-width: 900px) {
  .stat-grid,
  .quick-stats {
    grid-template-columns: 1fr;
  }
}
</style>
