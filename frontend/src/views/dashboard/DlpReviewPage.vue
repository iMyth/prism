<template>
  <div class="dlp-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('dlp.title') }}</h2>
        <p class="page-desc">{{ $t('dlp.desc') }}</p>
      </div>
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

    <!-- Placeholder Stats -->
    <GlassCard class="card-enter" style="animation-delay: 400ms" padding="32px">
      <div class="placeholder-stats">
        <div class="placeholder-item">
          <div class="placeholder-value">-</div>
          <div class="placeholder-label">{{ $t('dlp.requestsScanned') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">-</div>
          <div class="placeholder-label">{{ $t('dlp.blockedRequests') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">-</div>
          <div class="placeholder-label">{{ $t('dlp.avgScanLatency') }}</div>
        </div>
        <div class="placeholder-divider" />
        <div class="placeholder-item">
          <div class="placeholder-value">-</div>
          <div class="placeholder-label">{{ $t('dlp.falsePositiveRate') }}</div>
        </div>
      </div>
    </GlassCard>
  </div>
</template>

<script setup>
import { NIcon } from 'naive-ui';
import {
  ShieldCheckmarkOutline,
  EyeOffOutline,
  KeyOutline,
  WarningOutline,
  DocumentLockOutline,
} from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';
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
