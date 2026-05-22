import { ref, computed } from 'vue';

const apiKey = ref(localStorage.getItem('api_key') || '');

export function useAuth() {
  const isAuthenticated = computed(() => !!apiKey.value);

  function login(key) {
    apiKey.value = key;
    localStorage.setItem('api_key', key);
  }

  function logout() {
    apiKey.value = '';
    localStorage.removeItem('api_key');
  }

  return {
    apiKey,
    isAuthenticated,
    login,
    logout,
  };
}
