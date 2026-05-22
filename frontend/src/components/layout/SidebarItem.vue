<template>
  <router-link :to="item.path" class="sidebar-item" :class="{ active: isActive }" custom v-slot="{ navigate }">
    <button class="sidebar-item-btn" @click="navigate" :title="collapsed ? item.label : ''">
      <div class="item-icon">
        <n-icon :size="20">
          <component :is="iconComponent" />
        </n-icon>
      </div>
      <Transition name="fade-text">
        <span v-if="!collapsed" class="item-label">{{ item.label }}</span>
      </Transition>
      <Transition name="active-indicator">
        <div v-if="isActive" class="active-indicator" />
      </Transition>
    </button>
  </router-link>
</template>

<script setup>
import { computed, defineAsyncComponent } from 'vue';
import { useRoute } from 'vue-router';
import { NIcon } from 'naive-ui';
import {
  StatsChartOutline,
  PeopleOutline,
  ServerOutline,
  CubeOutline,
  ShieldCheckmarkOutline,
  ChatbubbleOutline,
} from '@vicons/ionicons5';

const iconMap = {
  StatsChartOutline,
  PeopleOutline,
  ServerOutline,
  CubeOutline,
  ShieldCheckmarkOutline,
  ChatbubbleOutline,
};

const props = defineProps({
  item: { type: Object, required: true },
  collapsed: { type: Boolean, default: false },
});

const route = useRoute();

const isActive = computed(() => {
  return route.path === props.item.path || route.path.startsWith(props.item.path + '/');
});

const iconComponent = computed(() => {
  return iconMap[props.item.icon] || StatsChartOutline;
});
</script>

<style scoped>
.sidebar-item {
  text-decoration: none;
}

.sidebar-item-btn {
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
  font-size: 13.5px;
  font-weight: 500;
  transition: all 0.2s ease;
  position: relative;
  text-align: left;
  letter-spacing: 0.01em;
}

.sidebar-item-btn:hover {
  background: var(--glass-bg-hover);
  color: var(--text-primary);
}

.sidebar-item-btn:hover .item-icon {
  color: var(--accent-indigo);
}

.active .sidebar-item-btn {
  background: rgba(99, 102, 241, 0.1);
  color: var(--text-primary);
}

.active .item-icon {
  color: var(--accent-indigo);
}

.item-icon {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.2s ease;
  color: var(--text-muted);
}

.item-label {
  white-space: nowrap;
  overflow: hidden;
}

.active-indicator {
  position: absolute;
  left: 0;
  width: 3px;
  height: 20px;
  border-radius: 0 3px 3px 0;
  background: var(--gradient-primary);
  box-shadow: 0 0 8px rgba(99, 102, 241, 0.4);
}

/* Active indicator transition */
.active-indicator-enter-active {
  animation: slide-in-left 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.active-indicator-leave-active {
  animation: slide-in-left 0.2s cubic-bezier(0.16, 1, 0.3, 1) reverse;
}

/* Fade text transition */
.fade-text-enter-active {
  transition: opacity 0.2s ease 0.1s;
}
.fade-text-leave-active {
  transition: opacity 0.1s ease;
}
.fade-text-enter-from,
.fade-text-leave-to {
  opacity: 0;
}
</style>
