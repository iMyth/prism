<template>
  <div class="users-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('users.title') }}</h2>
        <p class="page-desc">
          {{ $t('users.desc') }}
          <span class="highlight">{{ globalTotal.toLocaleString() }}</span> {{ $t('users.tokensAcross') }}
          <span class="highlight">{{ totalUsers }}</span> {{ $t('users.usersCount') }}
        </p>
      </div>
      <n-button ghost size="small" @click="fetchAllUserStats" :loading="loading">
        <template #icon><n-icon :component="RefreshOutline" /></template>
        {{ $t('common.refresh') }}
      </n-button>
    </div>

    <!-- Top 3 Podium -->
    <div v-if="topThree.length" class="podium card-enter" style="animation-delay: 80ms">
      <GlassCard v-for="(user, idx) in topThree" :key="user.userId" variant="border" :padding="'20px'" class="podium-card hover-lift">
        <div class="podium-rank">
          <RankBadge :rank="idx + 1" />
        </div>
        <div class="podium-avatar" :style="{ background: avatarGradients[idx] }">
          {{ user.userId?.charAt(0)?.toUpperCase() || 'U' }}
        </div>
        <div class="podium-name">{{ user.userId }}</div>
        <div class="podium-tokens">
          <AnimatedCounter :value="user.total" :color="podiumColors[idx]" :duration="1500" />
        </div>
        <div class="podium-share">
          {{ getSharePct(user.total) }}% {{ $t('users.ofTotal') }}
        </div>
        <div class="podium-bar">
          <div class="podium-bar-fill" :style="{ width: getSharePct(user.total) + '%', background: podiumColors[idx] }" />
        </div>
      </GlassCard>
    </div>

    <!-- Full Table -->
    <GlassCard class="card-enter" style="animation-delay: 160ms" padding="0">
      <template #header>
        <div style="padding: 20px 24px 0;">
          <h3 class="section-title">{{ $t('users.allUsers') }}</h3>
        </div>
      </template>
      <n-data-table
        :columns="userColumns"
        :data="userStats"
        :loading="loading"
        :pagination="false"
        style="padding: 0 8px 8px;"
      />
    </GlassCard>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, h } from 'vue';
import { useI18n } from 'vue-i18n';
import { NIcon, NDataTable, NButton, NProgress, useMessage } from 'naive-ui';
import { RefreshOutline } from '@vicons/ionicons5';
import { getAllTokenStats } from '../../api/index.js';
import GlassCard from '../../components/ui/GlassCard.vue';
import AnimatedCounter from '../../components/ui/AnimatedCounter.vue';
import RankBadge from '../../components/ui/RankBadge.vue';

const { t } = useI18n();
const message = useMessage();
const loading = ref(true);
const userStats = ref([]);
const globalTotal = ref(0);
const totalUsers = ref(0);

const topThree = computed(() => userStats.value.slice(0, 3));

const avatarGradients = [
  'linear-gradient(135deg, #fbbf24, #f59e0b)',
  'linear-gradient(135deg, #94a3b8, #64748b)',
  'linear-gradient(135deg, #d97706, #b45309)',
];

const podiumColors = ['#fbbf24', '#94a3b8', '#d97706'];

function getSharePct(total) {
  if (globalTotal.value <= 0) return '0.0';
  return ((total / globalTotal.value) * 100).toFixed(1);
}

const userColumns = [
  {
    title: t('users.rank'), key: 'rank', width: 80,
    render(row, index) {
      return h(RankBadge, { rank: index + 1 });
    },
  },
  {
    title: t('users.user'), key: 'userId',
    render(row) {
      return h('div', { style: 'display: flex; align-items: center; gap: 10px;' }, [
        h('div', {
          style: `width: 32px; height: 32px; border-radius: 8px; background: linear-gradient(135deg, #6366f1, #8b5cf6); display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; color: white; flex-shrink: 0;`,
        }, row.userId?.charAt(0)?.toUpperCase() || 'U'),
        h('span', { style: 'font-weight: 500;' }, row.userId),
      ]);
    },
  },
  {
    title: t('users.prompt'), key: 'prompt', width: 120,
    render(row) {
      return h('span', { style: 'color: #818cf8; font-variant-numeric: tabular-nums;' }, row.prompt?.toLocaleString() || '0');
    },
  },
  {
    title: t('users.completion'), key: 'completion', width: 120,
    render(row) {
      return h('span', { style: 'color: #a78bfa; font-variant-numeric: tabular-nums;' }, row.completion?.toLocaleString() || '0');
    },
  },
  {
    title: t('users.total'), key: 'total', width: 200,
    render(row) {
      const pct = globalTotal.value > 0 ? ((row.total / globalTotal.value) * 100) : 0;
      return h(NProgress, {
        percentage: Number(pct.toFixed(1)),
        processing: false,
        indicatorPlacement: 'inside',
        color: '#6366f1',
        railColor: 'rgba(255, 255, 255, 0.06)',
        height: 22,
        borderRadius: '6px',
      });
    },
  },
  {
    title: t('users.share'), key: 'share', width: 80,
    render(row) {
      const pct = getSharePct(row.total);
      return h('span', { style: 'color: var(--text-secondary); font-weight: 500; font-variant-numeric: tabular-nums;' }, pct + '%');
    },
  },
];

async function fetchAllUserStats() {
  loading.value = true;
  try {
    const { data } = await getAllTokenStats();
    userStats.value = data.users ?? [];
    globalTotal.value = data.global_total ?? 0;
    totalUsers.value = data.total_users ?? 0;
  } catch {
    userStats.value = [];
    globalTotal.value = 0;
    totalUsers.value = 0;
  } finally {
    loading.value = false;
  }
}

onMounted(fetchAllUserStats);
</script>

<style scoped>
.users-page {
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

.highlight {
  color: var(--accent-cyan);
  font-weight: 600;
}

.podium {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.podium-card {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.podium-avatar {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  font-weight: 700;
  color: white;
  margin: 4px 0;
}

.podium-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.podium-tokens {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
}

.podium-share {
  font-size: 12px;
  color: var(--text-muted);
}

.podium-bar {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 2px;
  margin-top: 4px;
  overflow: hidden;
}

.podium-bar-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 1s cubic-bezier(0.16, 1, 0.3, 1);
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
  color: var(--text-primary);
}

@media (max-width: 900px) {
  .podium {
    grid-template-columns: 1fr;
  }
}
</style>
