<template>
  <header class="app-header">
    <div class="header-left">
      <h1 class="page-title">{{ pageTitle }}</h1>
    </div>
    <div class="header-right">
      <div class="header-badge glass-pill">
        <span class="status-dot status-dot--online" />
        <span>System Online</span>
      </div>
      <n-dropdown :options="userMenuOptions" trigger="click" @select="handleMenuSelect">
        <button class="user-btn">
          <div class="user-avatar">A</div>
          <span class="user-name">Admin</span>
          <n-icon :size="14" :component="ChevronDownOutline" />
        </button>
      </n-dropdown>
    </div>
  </header>
</template>

<script setup>
import { computed, h } from 'vue';
import { useRoute } from 'vue-router';
import { NIcon, NDropdown } from 'naive-ui';
import { ChevronDownOutline, LogOutOutline } from '@vicons/ionicons5';
import { useAuth } from '../../composables/useAuth.js';

const route = useRoute();
const { logout } = useAuth();

const pageTitle = computed(() => {
  return route.meta?.title || 'Dashboard';
});

const userMenuOptions = [
  {
    label: 'Logout',
    key: 'logout',
    icon: () => h(NIcon, null, { default: () => h(LogOutOutline) }),
  },
];

const router = computed(() => {
  // We need the router instance; import it dynamically
  return null;
});

function handleMenuSelect(key) {
  if (key === 'logout') {
    logout();
    window.location.href = '/login';
  }
}
</script>

<style scoped>
.app-header {
  height: var(--header-height);
  padding: 0 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--glass-border);
  background: rgba(10, 14, 26, 0.6);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
}

.page-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
  letter-spacing: -0.3px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-badge {
  font-size: 12px;
}

.user-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.2s ease;
  font-size: 13px;
}

.user-btn:hover {
  background: var(--glass-bg-hover);
  border-color: var(--glass-border-hover);
}

.user-avatar {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  color: white;
}

.user-name {
  font-weight: 500;
}
</style>
