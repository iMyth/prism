import { ref } from 'vue';

export const methodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' },
  { label: 'PUT', value: 'PUT' },
  { label: 'PATCH', value: 'PATCH' },
  { label: 'DELETE', value: 'DELETE' },
];

export const authTypeOptions = [
  { label: '无认证', value: 'none' },
  { label: 'Bearer Token', value: 'bearer' },
  { label: 'API Key (Header)', value: 'api_key' },
  { label: 'Basic Auth', value: 'basic' },
  { label: '自定义 Header', value: 'custom_header' },
];

export const paramInOptions = [
  { label: 'path', value: 'path' },
  { label: 'query', value: 'query' },
  { label: 'body', value: 'body' },
  { label: 'header', value: 'header' },
  { label: 'file', value: 'file' },
];

export const paramTypeOptions = [
  { label: 'string', value: 'string' },
  { label: 'number', value: 'number' },
  { label: 'integer', value: 'integer' },
  { label: 'boolean', value: 'boolean' },
  { label: 'object', value: 'object' },
  { label: 'array', value: 'array' },
];

export const roleOptions = [
  { label: 'admin', value: 'admin' },
  { label: 'developer', value: 'developer' },
];

export const statusOptions = [
  { label: 'active', value: 'active' },
  { label: 'inactive', value: 'inactive' },
];

export const stringFormatOptions = [
  { label: 'date (YYYY-MM-DD)', value: 'date' },
  { label: 'date-time (ISO 8601)', value: 'date-time' },
  { label: 'email', value: 'email' },
  { label: 'uri', value: 'uri' },
  { label: 'uuid', value: 'uuid' },
  { label: 'ipv4', value: 'ipv4' },
  { label: 'ipv6', value: 'ipv6' },
];

export const contentTypeOptions = [
  { label: 'application/json', value: 'application/json' },
  { label: 'multipart/form-data', value: 'multipart/form-data' },
  { label: 'application/x-www-form-urlencoded', value: 'application/x-www-form-urlencoded' },
];

export function defaultForm() {
  return {
    name: '',
    namespace: '',
    display_name: '',
    description: '',
    method: 'GET',
    url: '',
    timeout: 30000,
    contentType: 'application/json',
    authType: 'none',
    authToken: '',
    authHeaderName: '',
    authHeaderValue: '',
    authUsername: '',
    authPassword: '',
    paramMode: 'simple',
    parameters: [],
    rawSchema: '',
    extract: '',
    rateLimitRpm: 0,
    rateLimitRpd: 0,
    cbFailureThreshold: 50,
    cbRecoveryTimeout: 30000,
    roles: ['developer'],
    tags: [],
    category: '',
    status: 'active',
  };
}

export function buildPayload(form) {
  const f = form;
  const auth = { type: f.authType, config: {} };
  if (f.authType === 'bearer') auth.config = { token: f.authToken };
  if (f.authType === 'api_key') auth.config = { header_name: f.authHeaderName, value: f.authHeaderValue };
  if (f.authType === 'basic') auth.config = { username: f.authUsername, password: f.authPassword };
  if (f.authType === 'custom_header') auth.config = { header_name: f.authHeaderName, header_value: f.authHeaderValue };

  let parameters;
  let input_schema;

  if (f.paramMode === 'schema' && f.rawSchema.trim()) {
    try {
      input_schema = JSON.parse(f.rawSchema);
    } catch {
      throw new Error('JSON Schema 格式不合法');
    }
  } else {
    parameters = f.parameters
      .filter((p) => p.name)
      .map((p) => {
        const schema = { type: p.type };
        if (p.in === 'file') {
          if (p.filename) schema.filename = p.filename;
          if (p.content_type) schema.content_type = p.content_type;
        } else {
          if (p.enum?.length) schema.enum = p.enum;
          if (p.pattern) schema.pattern = p.pattern;
          if (p.minimum != null) schema.minimum = p.minimum;
          if (p.maximum != null) schema.maximum = p.maximum;
          if (p.example) schema.examples = [p.example];
          if (p.format) schema.format = p.format;
        }
        return {
          name: p.name,
          in: p.in,
          required: p.required,
          description: p.description || undefined,
          schema,
        };
      });
  }

  return {
    name: f.name,
    namespace: f.namespace || 'default',
    display_name: f.display_name || undefined,
    description: f.description,
    endpoint: { url: f.url, method: f.method, timeout: f.timeout, content_type: f.contentType },
    auth,
    ...(input_schema ? { input_schema } : { parameters }),
    response: f.extract ? { extract: f.extract } : {},
    rate_limit: {
      requests_per_minute: f.rateLimitRpm || 0,
      requests_per_day: f.rateLimitRpd || 0,
    },
    circuit_breaker: {
      failure_threshold: f.cbFailureThreshold || 50,
      recovery_timeout: f.cbRecoveryTimeout || 30000,
    },
    roles: f.roles,
    tags: f.tags,
    category: f.category || undefined,
    status: f.status,
  };
}

export function loadFormFromApi(api) {
  const f = defaultForm();
  f.name = api.name;
  f.namespace = api.namespace || '';
  f.display_name = api.display_name || '';
  f.description = api.description || '';
  f.method = api.endpoint?.method || 'GET';
  f.url = api.endpoint?.url || '';
  f.timeout = api.endpoint?.timeout || 30000;
  f.authType = api.auth?.type || 'none';
  if (f.authType === 'bearer') f.authToken = api.auth?.config?.token || '';
  if (f.authType === 'api_key') {
    f.authHeaderName = api.auth?.config?.header_name || '';
    f.authHeaderValue = api.auth?.config?.value || '';
  }
  if (f.authType === 'basic') {
    f.authUsername = api.auth?.config?.username || '';
    f.authPassword = api.auth?.config?.password || '';
  }
  if (f.authType === 'custom_header') {
    f.authHeaderName = api.auth?.config?.header_name || '';
    f.authHeaderValue = api.auth?.config?.header_value || '';
  }
  f.parameters = (api.parameters || []).map((p) => ({
    name: p.name, in: p.in, type: p.schema?.type || 'string',
    required: !!p.required, description: p.description || '',
    filename: p.schema?.filename || '', content_type: p.schema?.content_type || '',
    enum: p.schema?.enum || [],
    pattern: p.schema?.pattern || '',
    minimum: p.schema?.minimum ?? null,
    maximum: p.schema?.maximum ?? null,
    example: p.schema?.examples?.[0] || '',
    format: p.schema?.format || null,
  }));
  if (!api.parameters?.length && api.input_schema?.properties) {
    f.paramMode = 'schema';
    f.rawSchema = JSON.stringify(api.input_schema, null, 2);
  } else {
    f.paramMode = 'simple';
    f.rawSchema = '';
  }
  f.contentType = api.endpoint?.content_type || 'application/json';
  f.extract = api.response?.extract || '';
  f.rateLimitRpm = api.rate_limit?.requests_per_minute || 0;
  f.rateLimitRpd = api.rate_limit?.requests_per_day || 0;
  f.cbFailureThreshold = api.circuit_breaker?.failure_threshold || 50;
  f.cbRecoveryTimeout = api.circuit_breaker?.recovery_timeout || 30000;
  f.roles = api.roles || ['developer'];
  f.tags = api.tags || [];
  f.category = api.category || '';
  f.status = api.status || 'active';
  return f;
}

export function addParam(form) {
  form.parameters.push({
    name: '', in: 'query', type: 'string', required: false, description: '',
    filename: '', content_type: '',
    enum: [], pattern: '', minimum: null, maximum: null, example: '', format: null,
  });
}

export function removeParam(form, idx) {
  form.parameters.splice(idx, 1);
}

export function onParamInChange(p) {
  if (p.in === 'file') {
    p.type = 'file';
  } else if (p.type === 'file') {
    p.type = 'string';
  }
}

export function useApiForm() {
  const form = ref(defaultForm());

  return {
    form,
    defaultForm,
    buildPayload: () => buildPayload(form.value),
    loadFormFromApi: (api) => { form.value = loadFormFromApi(api); },
    addParam: () => addParam(form.value),
    removeParam: (idx) => removeParam(form.value, idx),
    onParamInChange,
    methodOptions,
    authTypeOptions,
    paramInOptions,
    paramTypeOptions,
    roleOptions,
    statusOptions,
    stringFormatOptions,
    contentTypeOptions,
  };
}
