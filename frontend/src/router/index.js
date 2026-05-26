import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/LoginView.vue'),
    meta: { guest: true },
  },
  {
    path: '/',
    component: () => import('../components/layout/AdminLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        redirect: '/overview',
      },
      {
        path: 'overview',
        name: 'Overview',
        component: () => import('../views/dashboard/OverviewPage.vue'),
        meta: { title: 'nav.dashboard', icon: 'stats-chart' },
      },
      {
        path: 'users',
        name: 'Users',
        component: () => import('../views/dashboard/UsersPage.vue'),
        meta: { title: 'nav.users', icon: 'people' },
      },
      {
        path: 'apis',
        name: 'APIs',
        component: () => import('../views/dashboard/ApisPage.vue'),
        meta: { title: 'nav.mcpServers', icon: 'server' },
      },
      {
        path: 'skills',
        name: 'Skills',
        component: () => import('../views/dashboard/SkillsPage.vue'),
        meta: { title: 'nav.skills', icon: 'cube' },
      },
      {
        path: 'dlp',
        name: 'DLP Review',
        component: () => import('../views/dashboard/DlpReviewPage.vue'),
        meta: { title: 'nav.dlpReview', icon: 'shield' },
      },
      {
        path: 'chat',
        name: 'Chat Playground',
        component: () => import('../views/dashboard/ChatPlayground.vue'),
        meta: { title: 'nav.chat', icon: 'chatbubble' },
      },
      {
        path: 'chat-history',
        name: 'Chat History',
        component: () => import('../views/dashboard/ChatHistoryPage.vue'),
        meta: { title: 'nav.chatHistory', icon: 'time' },
      },
      {
        path: 'audit',
        name: 'Audit Log',
        component: () => import('../views/dashboard/AuditPage.vue'),
        meta: { title: 'nav.auditLog', icon: 'document-text' },
      },
      {
        path: 'api-keys',
        name: 'API Keys',
        component: () => import('../views/dashboard/ApiKeysPage.vue'),
        meta: { title: 'nav.apiKeys', icon: 'key' },
      },
    ],
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

// Auth guard
router.beforeEach((to, from, next) => {
  const apiKey = localStorage.getItem('api_key');

  if (to.meta.requiresAuth && !apiKey) {
    next('/login');
  } else if (to.meta.guest && apiKey) {
    next('/overview');
  } else {
    next();
  }
});

export default router;
