<template>
  <div class="login-page">
    <AnimatedBackground />

    <div class="login-container">
      <div class="login-card glass-card glass-card--border">
        <!-- Logo -->
        <div class="login-logo">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
            <defs>
              <linearGradient id="loginGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#6366f1" />
                <stop offset="100%" stop-color="#22d3ee" />
              </linearGradient>
            </defs>
            <rect width="48" height="48" rx="14" fill="url(#loginGrad)" />
            <path d="M14 24L21 31L34 17" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <h1 class="login-title">{{ $t('login.title') }}</h1>
          <p class="login-subtitle">{{ $t('login.subtitle') }}</p>
        </div>

        <!-- Form -->
        <n-form @submit.prevent="handleLogin" class="login-form">
          <n-form-item :label="$t('login.username')">
            <n-input
              v-model:value="form.username"
              :placeholder="$t('login.usernamePlaceholder')"
              size="large"
              :input-props="{ autocomplete: 'username' }"
            >
              <template #prefix>
                <n-icon :component="PersonOutline" />
              </template>
            </n-input>
          </n-form-item>

          <n-form-item :label="$t('login.password')">
            <n-input
              v-model:value="form.password"
              type="password"
              show-password-on="click"
              :placeholder="$t('login.passwordPlaceholder')"
              size="large"
              :input-props="{ autocomplete: 'current-password' }"
            >
              <template #prefix>
                <n-icon :component="LockClosedOutline" />
              </template>
            </n-input>
          </n-form-item>

          <n-button
            type="primary"
            attr-type="submit"
            block
            size="large"
            :loading="submitting"
            class="login-btn"
          >
            {{ $t('login.signIn') }}
          </n-button>
        </n-form>

        <!-- Footer -->
        <div class="login-footer">
          <span class="footer-dot" />
          <span>{{ $t('login.secured') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { NForm, NFormItem, NInput, NButton, NIcon, useMessage } from 'naive-ui';
import { PersonOutline, LockClosedOutline } from '@vicons/ionicons5';
import axios from 'axios';
import AnimatedBackground from '../components/ui/AnimatedBackground.vue';

const router = useRouter();
const { t } = useI18n();
const message = useMessage();
const submitting = ref(false);
const form = ref({ username: '', password: '' });

async function handleLogin() {
  if (!form.value.username || !form.value.password) {
    message.warning(t('login.enterCredentials'));
    return;
  }

  submitting.value = true;
  try {
    const { data } = await axios.post('/api/auth/login', form.value);
    localStorage.setItem('api_key', data.apiKey);
    message.success(t('login.welcomeBack'));
    router.push('/overview');
  } catch (e) {
    message.error(e.response?.data?.error || 'Login failed');
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.login-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.login-container {
  position: relative;
  z-index: 1;
}

.login-card {
  width: 420px;
  padding: 40px;
  animation: card-enter 0.6s cubic-bezier(0.16, 1, 0.3, 1);
}

.login-logo {
  text-align: center;
  margin-bottom: 32px;
}

.login-logo svg {
  margin-bottom: 16px;
  filter: drop-shadow(0 4px 12px rgba(99, 102, 241, 0.3));
}

.login-title {
  font-size: 26px;
  font-weight: 700;
  margin: 0;
  background: linear-gradient(135deg, #e2e8f0, #94a3b8);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: -0.5px;
}

.login-subtitle {
  font-size: 13px;
  color: var(--text-muted);
  margin: 6px 0 0;
  letter-spacing: 0.3px;
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.login-btn {
  margin-top: 8px;
  height: 44px;
  font-size: 15px;
  font-weight: 600;
  background: var(--gradient-primary) !important;
  border: none !important;
  letter-spacing: 0.3px;
  transition: all 0.2s ease;
}

.login-btn:hover {
  box-shadow: 0 4px 20px rgba(99, 102, 241, 0.4);
  transform: translateY(-1px);
}

.login-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 24px;
  font-size: 12px;
  color: var(--text-muted);
}

.footer-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-emerald);
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.5);
}
</style>
