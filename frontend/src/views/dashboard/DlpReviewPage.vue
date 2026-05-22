<template>
  <div class="dlp-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('dlp.title') }}</h2>
        <p class="page-desc">{{ $t('dlp.desc') }}</p>
      </div>
      <n-button ghost size="small" :loading="loading" @click="fetchStats">
        <template #icon><n-icon :component="RefreshOutline" /></template>
        {{ $t('common.refresh') }}
      </n-button>
    </div>

    <!-- Info Card -->
    <GlassCard class="card-enter info-card" style="animation-delay: 80ms" variant="border">
      <div class="info-content">
        <div class="info-icon">
          <n-icon :size="32" :component="ShieldCheckmarkOutline" color="#22d3ee" />
        </div>
        <div class="info-text">
          <h3>{{ $t('dlp.builtInEngine') }}</h3>
          <p>
            {{ $t('dlp.engineDesc') }}
          </p>
          <div class="info-badges">
            <span class="glass-pill">
              <span class="status-dot status-dot--online" style="width: 6px; height: 6px;" />
              {{ $t('dlp.activeProtection') }}
            </span>
            <span class="glass-pill">
              <n-icon :size="12" :component="WarningOutline" />
              {{ $t('dlp.addsLatency') }}
            </span>
          </div>
        </div>
      </div>
    </GlassCard>

    <!-- Feature Cards -->
    <div class="feature-grid">
      <GlassCard class="card-enter feature-card" style="animation-delay: 160ms" variant="border" padding="24px">
        <div class="feature-icon" style="background: rgba(244, 63, 94, 0.12);">
          <n-icon :size="24" :component="EyeOffOutline" color="#f43f5e" />
        </div>
        <h4>{{ $t('dlp.piiDetection') }}</h4>
        <p>{{ $t('dlp.piiDesc') }}</p>
      </GlassCard>

      <GlassCard class="card-enter feature-card" style="animation-delay: 240ms" variant="border" padding="24px">
        <div class="feature-icon" style="background: rgba(245, 158, 11, 0.12);">
          <n-icon :size="24" :component="KeyOutline" color="#f59e0b" />
        </div>
        <h4>{{ $t('dlp.credentialScan') }}</h4>
        <p>{{ $t('dlp.credentialDesc') }}</p>
      </GlassCard>

      <GlassCard class="card-enter feature-card" style="animation-delay: 320ms" variant="border" padding="24px">
        <div class="feature-icon" style="background: rgba(99, 102, 241, 0.12);">
          <n-icon :size="24" :component="DocumentLockOutline" color="#6366f1" />
        </div>
        <h4>{{ $t('dlp.internalData') }}</h4>
        <p>{{ $t('dlp.internalDataDesc') }}</p>
      </GlassCard>
    </div>

    <!-- Stats -->
    <GlassCard class="card-enter" style="animation-delay: 400ms" padding="32px">
      <div class="placeholder-stats">
        <div class="placeholder-item">
          <div class="placeholder-value">{{ stats.scanned }}</div>
          <div class="placeholder-label">{{ $t('dlp.requestsScanned') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">{{ stats.blocked }}</div>
          <div class="placeholder-label">{{ $t('dlp.blockedRequests') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">{{ stats.avgLatencyMs }}ms</div>
          <div class="placeholder-label">{{ $t('dlp.avgScanLatency') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">{{ stats.falsePositiveRate }}%</div>
          <div class="placeholder-label">{{ $t('dlp.falsePositiveRate') }}</div>
        </div>
      </div>
    </GlassCard>

    <!-- Audit Logs -->
    <GlassCard class="card-enter" style="animation-delay: 480ms" padding="20px">
      <h3 style="margin: 0 0 16px; font-size: 15px; font-weight: 600;">{{ $t('dlp.auditLog') }}</h3>
      <n-data-table
        :columns="logColumns"
        :data="logs"
        :loading="loading"
        :bordered="false"
        size="small"
        :pagination="{ pageSize: 10 }"
      />
    </GlassCard>
  </div>
</template>

<script setup>
import { ref, onMounted, h } from 'vue';
import { NIcon, NDataTable, NTag, NButton } from 'naive-ui';
import {
  ShieldCheckmarkOutline,
  EyeOffOutline,
  KeyOutline,
  WarningOutline,
  DocumentLockOutline,
  RefreshOutline,
} from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const loading = ref(false);
const stats = ref({ scanned: 0, blocked: 0, avgLatencyMs: 0, falsePositiveRate: 0 });
const logs = ref([]);

const logColumns = [
  { title: t('dlp.time'), key: 'timestamp', width: 180, render: (row) => new Date(row.timestamp).toLocaleString() },
  { title: t('dlp.user'), key: 'user', width: 120 },
  { title: t('dlp.modelCol'), key: 'model', width: 140 },
  { title: t('dlp.inputSize'), key: 'input_len', width: 100 },
  {
    title: t('dlp.status'),
    key: 'upstream_status',
    width: 100,
    render: (row) => h(NTag, { type: row.upstream_status === 'blocked' ? 'error' : 'success', size: 'small' }, () =>
      row.upstream_status === 'blocked' ? t('dlp.blocked') : t('dlp.allowed'),
    ),
  },
];

async function fetchStats() {
  loading.value = true;
  try {
    const apiKey = localStorage.getItem('api_key');
    const res = await fetch('/api/stats/dlp', { headers: { 'x-api-key': apiKey } });
    if (res.ok) {
      const data = await res.json();
      stats.value = data.today;
      logs.value = data.logs;
    }
  } catch (err) {
    console.error('Failed to fetch DLP stats:', err);
  } finally {
    loading.value = false;
  }
}

onMounted(fetchStats);
</script>

<style scoped>
.dlp-page {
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

.info-content {
  display: flex;
  gap: 20px;
  align-items: flex-start;
}

.info-icon {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: rgba(34, 211, 238, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.info-text h3 {
  margin: 0 0 8px;
  font-size: 17px;
  font-weight: 600;
}

.info-text p {
  margin: 0;
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
}

.info-badges {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  flex-wrap: wrap;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.feature-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.feature-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.feature-card h4 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.feature-card p {
  margin: 0;
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.placeholder-stats {
  display: flex;
  justify-content: space-around;
  align-items: center;
}

.placeholder-item {
  text-align: center;
}

.placeholder-value {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: -0.5px;
}

.placeholder-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
}

.placeholder-divider {
  width: 1px;
  height: 48px;
  background: var(--glass-border);
}

@media (max-width: 900px) {
  .feature-grid {
    grid-template-columns: 1fr;
  }
  .placeholder-stats {
    flex-wrap: wrap;
    gap: 24px;
  }
  .placeholder-divider {
    display: none;
  }
}
</style>
