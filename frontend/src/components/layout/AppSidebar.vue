<template>
  <aside class="sidebar" :class="{ collapsed: isCollapsed }">
    <!-- Logo Area -->
    <div class="sidebar-logo">
      <div class="logo-icon">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
          <defs>
            <linearGradient id="logoGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#6366f1" />
              <stop offset="100%" stop-color="#22d3ee" />
            </linearGradient>
          </defs>
          <rect width="28" height="28" rx="8" fill="url(#logoGrad)" />
          <path d="M8 14L12 18L20 10" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <Transition name="fade-text">
        <div v-if="!isCollapsed" class="logo-text">
          <span class="logo-title">AI Gateway</span>
          <span class="logo-subtitle">{{ $t('sidebar.adminConsole') }}</span>
        </div>
      </Transition>
    </div>

    <!-- Navigation -->
    <nav class="sidebar-nav">
      <SidebarItem
        v-for="item in navItems"
        :key="item.path"
        :item="item"
        :collapsed="isCollapsed"
      />
    </nav>

    <!-- Bottom Section -->
    <div class="sidebar-bottom">
      <!-- Collapse Toggle -->
      <button class="collapse-btn" @click="$emit('toggle')">
        <n-icon :size="18">
          <ChevronBackOutline v-if="!isCollapsed" />
          <ChevronForwardOutline v-else />
        </n-icon>
        <Transition name="fade-text">
          <span v-if="!isCollapsed">{{ $t('sidebar.collapse') }}</span>
        </Transition>
      </button>
    </div>
  </aside>
</template>

<script setup>
import { NIcon } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import {
  ChevronBackOutline,
  ChevronForwardOutline,
} from '@vicons/ionicons5';
import SidebarItem from './SidebarItem.vue';

const { t } = useI18n();

defineProps({
  isCollapsed: { type: Boolean, default: false },
});

defineEmits(['toggle']);

const navItems = [
  {
    path: '/overview',
    label: t('sidebar.dashboard'),
    icon: 'StatsChartOutline',
  },
  {
    path: '/users',
    label: t('sidebar.users'),
    icon: 'PeopleOutline',
  },
  {
    path: '/apis',
    label: t('sidebar.mcpServers'),
    icon: 'ServerOutline',
  },
  {
    path: '/skills',
    label: t('sidebar.skills'),
    icon: 'CubeOutline',
  },
  {
    path: '/dlp',
    label: t('sidebar.dlpReview'),
    icon: 'ShieldCheckmarkOutline',
  },
  {
    path: '/chat',
    label: t('sidebar.chat'),
    icon: 'ChatbubbleOutline',
  },
  {
    path: '/chat-history',
    label: t('sidebar.chatHistory'),
    icon: 'TimeOutline',
  },
  {
    path: '/audit',
    label: t('sidebar.auditLog'),
    icon: 'DocumentTextOutline',
  },
  {
    path: '/api-keys',
    label: t('sidebar.apiKeys'),
    icon: 'KeyOutline',
  },
];
</script>

<style scoped>
.sidebar {
  width: var(--sidebar-width);
  height: 100vh;
  background: var(--bg-secondary);
  border-right: 1px solid var(--glass-border);
  display: flex;
  flex-direction: column;
  transition: width 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  z-index: 10;
  flex-shrink: 0;
}

.sidebar.collapsed {
  width: var(--sidebar-collapsed);
}

.sidebar-logo {
  height: 64px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--glass-border);
  flex-shrink: 0;
}

.logo-icon {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.logo-text {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  white-space: nowrap;
}

.logo-title {
  font-size: 15px;
  font-weight: 700;
  background: var(--gradient-accent);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: -0.3px;
}

.logo-subtitle {
  font-size: 11px;
  color: var(--text-muted);
  letter-spacing: 0.5px;
}

.sidebar-nav {
  flex: 1;
  padding: 12px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}

.sidebar-bottom {
  padding: 12px 8px;
  border-top: 1px solid var(--glass-border);
  flex-shrink: 0;
}

.collapse-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  font-size: 13px;
  transition: all 0.2s ease;
}

.collapse-btn:hover {
  background: var(--glass-bg-hover);
  color: var(--text-primary);
}

/* Fade text transition */
.fade-text-enter-active {
  transition: opacity 0.2s ease 0.1s, transform 0.2s ease 0.1s;
}
.fade-text-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.fade-text-enter-from {
  opacity: 0;
  transform: translateX(-8px);
}
.fade-text-leave-to {
  opacity: 0;
  transform: translateX(-8px);
}
</style>
