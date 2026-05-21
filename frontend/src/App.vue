<template>
  <n-config-provider :theme-overrides="theme">
    <n-message-provider>
      <n-layout>
        <n-layout-header bordered style="height: 56px; padding: 0 24px; display: flex; align-items: center;">
          <n-h3 style="margin: 0;">AI Gateway Admin</n-h3>
        </n-layout-header>
        <n-layout-content style="padding: 24px;">
          <Dashboard />
        </n-layout-content>
      </n-layout>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup>
import { NConfigProvider, NLayout, NLayoutHeader, NLayoutContent, NMessageProvider, NH3 } from 'naive-ui';
import Dashboard from './views/Dashboard.vue';

const theme = { common: { primaryColor: '#2080f0' } };
</script>
