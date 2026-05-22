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
        meta: { title: 'Dashboard', icon: 'stats-chart' },
      },
      {
        path: 'users',
        name: 'Users',
        component: () => import('../views/dashboard/UsersPage.vue'),
        meta: { title: 'Users', icon: 'people' },
      },
      {
        path: 'mcp',
        name: 'MCP Servers',
        component: () => import('../views/dashboard/McpPage.vue'),
        meta: { title: 'MCP Servers', icon: 'server' },
      },
      {
        path: 'skills',
        name: 'Skills',
        component: () => import('../views/dashboard/SkillsPage.vue'),
        meta: { title: 'Skills', icon: 'cube' },
      },
      {
        path: 'dlp',
        name: 'DLP Review',
        component: () => import('../views/dashboard/DlpReviewPage.vue'),
        meta: { title: 'DLP Review', icon: 'shield' },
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
