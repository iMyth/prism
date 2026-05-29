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

// Skills
export const getSkills = () => api.get('/skills');
export const getSkill = (name) => api.get(`/skills/${name}`);
export const getSkillReadme = (name) => api.get(`/skills/${name}/readme`);
export const createSkill = (data) => api.post('/admin/skills', data);
export const updateSkill = (name, data) => api.put(`/admin/skills/${name}`, data);
export const deleteSkill = (name) => api.delete(`/admin/skills/${name}`);
export const syncSkills = (params) => api.post('/admin/skills/sync', params);
export const reloadSkills = () => api.get('/admin/skills/reload');

// Registered APIs (Legacy API → MCP Tool)
export const getApis = (params) => api.get('/admin/apis', { params });
export const getApi = (name) => api.get(`/admin/apis/${name}`);
export const registerApi = (data) => api.post('/admin/apis', data);
export const updateApi = (name, data) => api.put(`/admin/apis/${name}`, data);
export const deleteApi = (name) => api.delete(`/admin/apis/${name}`);
export const testApi = (name, data) => api.post(`/admin/apis/${name}/test`, data, { timeout: 60000 });
export const getMcpTools = () => api.get('/mcp/tools');
export const callMcpTool = (data) => api.post('/mcp/call', data, { timeout: 60000 });

// OpenAPI Tools (ToolEngine)
export const getTools = () => api.get('/tools');

// Audit Logs
export const getAuditLogs = (params) => api.get('/admin/audit', { params });

// API Keys (scoped key management)
export const getApiKeys = () => api.get('/keys');
export const createApiKey = (data) => api.post('/keys', data);
export const updateApiKey = (id, data) => api.patch(`/keys/${id}`, data);
export const revokeApiKey = (id) => api.delete(`/keys/${id}`);

// Stats
export const getTokenStats = () => api.get('/stats/tokens');
export const getAllTokenStats = () => api.get('/stats/tokens/all');

export default api;
