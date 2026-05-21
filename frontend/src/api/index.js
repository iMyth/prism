import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const key = localStorage.getItem('api_key');
  if (key) {
    config.headers['x-api-key'] = key;
  }
  return config;
});

export const getSkills = () => api.get('/skills');
export const createSkill = (data) => api.post('/admin/skills', data);
export const updateSkill = (id, data) => api.put(`/admin/skills/${id}`, data);
export const deleteSkill = (id) => api.delete(`/admin/skills/${id}`);
export const getTokenStats = () => api.get('/stats/tokens');

export default api;
