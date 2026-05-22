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

// MCP Servers
export const getMcpServers = () => api.get('/mcp/servers');
export const getMcpServer = (name) => api.get(`/mcp/servers/${name}`);
export const getMcpServerReadme = (name) => api.get(`/mcp/servers/${name}/readme`);
export const getMcpTools = () => api.get('/mcp/tools');
export const registerMcpServer = (data) => api.post('/admin/mcp/servers', data);
export const updateMcpServer = (name, data) => api.put(`/admin/mcp/servers/${name}`, data);
export const probeMcpServer = (name) => api.post(`/admin/mcp/servers/${name}/probe`);
export const deleteMcpServer = (name) => api.delete(`/admin/mcp/servers/${name}`);
export const syncMcpServers = () => api.post('/admin/mcp/sync');
export const callMcpTool = (data) => api.post('/mcp/call', data);

// Stats
export const getTokenStats = () => api.get('/stats/tokens');
export const getAllTokenStats = () => api.get('/stats/tokens/all');

export default api;
