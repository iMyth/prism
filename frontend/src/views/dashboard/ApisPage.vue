<template>
  <div class="apis-page">
    <!-- Page Header -->
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">{{ $t('apis.title') }}</h2>
        <p class="page-desc">{{ $t('apis.desc') }}</p>
      </div>
      <n-button type="primary" size="small" @click="handleCreate">
        <template #icon><n-icon :component="AddOutline" /></template>
        {{ $t('apis.registerApi') }}
      </n-button>
    </div>

    <!-- API Cards -->
    <div v-if="!loading && apis.length" class="api-grid">
      <div
        v-for="(api, idx) in apis"
        :key="api.name"
        class="card-enter api-card hover-lift"
        :style="{ animationDelay: `${idx * 60}ms` }"
      >
        <div class="api-header">
          <div class="api-name-row">
            <div class="api-icon">
              <n-icon :size="18" :component="CodeSlashOutline" />
            </div>
            <div class="api-title">
              <span class="api-name">{{ api.display_name || api.name }}</span>
              <span class="api-tool-name">{{ api.name }}</span>
            </div>
          </div>
          <div class="api-status" :class="`status-${api.status}`">
            <span class="status-dot" :class="`status-dot--${api.status}`" />
            {{ api.status }}
          </div>
        </div>

        <p class="api-desc" v-if="api.description">{{ api.description }}</p>

        <div class="api-endpoint">
          <span class="method-badge" :class="`method-${api.endpoint.method.toLowerCase()}`">
            {{ api.endpoint.method }}
          </span>
          <span class="endpoint-url">{{ api.endpoint.url }}</span>
        </div>

        <div class="api-meta">
          <div class="meta-item">
            <span class="meta-label">{{ $t('apis.params') }}</span>
            <span class="meta-value">{{ (api.parameters || []).length }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">{{ $t('apis.auth') }}</span>
            <span class="meta-value">{{ authLabel(api.auth) }}</span>
          </div>
          <div class="meta-item" v-if="api.category">
            <span class="meta-label">{{ $t('apis.category') }}</span>
            <span class="meta-value">{{ api.category }}</span>
          </div>
        </div>

        <div class="api-tags" v-if="api.roles?.length || api.tags?.length">
          <span v-for="role in api.roles" :key="role" class="tag role-tag">{{ role }}</span>
          <span v-for="tag in api.tags" :key="tag" class="tag">{{ tag }}</span>
        </div>

        <div class="api-actions">
          <n-button size="small" ghost @click="handleTest(api.name)">
            <template #icon><n-icon :component="PlayOutline" /></template>
            {{ $t('apis.test') }}
          </n-button>
          <n-button size="small" ghost @click="handleEdit(api)">
            <template #icon><n-icon :component="CreateOutline" /></template>
          </n-button>
          <n-button size="small" ghost type="error" @click="handleDelete(api.name)">
            <template #icon><n-icon :component="TrashOutline" /></template>
          </n-button>
        </div>
      </div>
    </div>

    <!-- Loading / Empty -->
    <div v-if="loading" class="card-enter" style="padding: 48px; text-align: center;">
      <n-spin size="medium" />
      <p style="color: var(--text-muted); margin-top: 12px;">{{ $t('apis.loading') }}</p>
    </div>

    <div v-if="!loading && !apis.length" class="card-enter empty-state-wrap">
      <n-icon :size="48" color="#64748b" :component="CodeSlashOutline" />
      <p>{{ $t('apis.empty') }}</p>
      <n-button type="primary" size="small" @click="handleCreate">{{ $t('apis.registerFirst') }}</n-button>
    </div>

    <!-- Register/Edit Drawer -->
    <n-drawer v-model:show="showDrawer" :width="560" placement="right">
      <n-drawer-content :title="editingApi ? $t('apis.editApi') : $t('apis.registerNew')" closable>
        <n-form :model="form" label-placement="top" class="api-form">
          <!-- Basic Info -->
          <div class="form-section">
            <h4 class="section-title">基本信息</h4>
            <n-form-item label="Tool Name" required>
              <n-input v-model:value="form.name" :placeholder="$t('apis.namePlaceholder')" :disabled="!!editingApi" />
              <div class="form-hint">snake_case，作为 MCP 工具名称，不可修改</div>
            </n-form-item>
            <n-form-item label="显示名称">
              <n-input v-model:value="form.display_name" :placeholder="$t('apis.displayNamePlaceholder')" />
            </n-form-item>
            <n-form-item :label="$t('apis.desc')" required>
              <n-input v-model:value="form.description" type="textarea" :rows="2" :placeholder="$t('apis.descPlaceholder')" />
            </n-form-item>
          </div>

          <!-- Endpoint -->
          <div class="form-section">
            <h4 class="section-title">端点配置</h4>
            <n-form-item :label="$t('apis.method')" required>
              <n-select v-model:value="form.method" :options="methodOptions" />
            </n-form-item>
            <n-form-item label="URL" required>
              <n-input v-model:value="form.url" :placeholder="$t('apis.urlPlaceholder')" />
              <div class="form-hint">支持路径参数模板，如 /users/{id}</div>
            </n-form-item>
            <n-form-item :label="$t('apis.timeout')">
              <n-input-number v-model:value="form.timeout" :min="1000" :max="120000" :step="1000" style="width: 100%;" />
            </n-form-item>
          </div>

          <!-- Auth -->
          <div class="form-section">
            <h4 class="section-title">{{ $t('apis.auth') }}</h4>
            <n-form-item :label="$t('apis.authType')">
              <n-select v-model:value="form.authType" :options="authTypeOptions" />
            </n-form-item>
            <n-form-item v-if="form.authType === 'bearer'" label="Bearer Token">
              <n-input v-model:value="form.authToken" type="password" show-password-on="click" placeholder="Bearer token value" />
            </n-form-item>
            <n-form-item v-if="form.authType === 'api_key'">
              <n-space vertical style="width: 100%;">
                <n-input v-model:value="form.authHeaderName" placeholder="Header name (e.g. X-Api-Key)" />
                <n-input v-model:value="form.authHeaderValue" type="password" show-password-on="click" placeholder="Header value" />
              </n-space>
            </n-form-item>
            <n-form-item v-if="form.authType === 'basic'">
              <n-space vertical style="width: 100%;">
                <n-input v-model:value="form.authUsername" placeholder="Username" />
                <n-input v-model:value="form.authPassword" type="password" show-password-on="click" placeholder="Password" />
              </n-space>
            </n-form-item>
            <n-form-item v-if="form.authType === 'custom_header'">
              <n-space vertical style="width: 100%;">
                <n-input v-model:value="form.authHeaderName" placeholder="Header name" />
                <n-input v-model:value="form.authHeaderValue" type="password" show-password-on="click" placeholder="Header value" />
              </n-space>
            </n-form-item>
          </div>

          <!-- Parameters -->
          <div class="form-section">
            <div class="section-header">
              <h4 class="section-title">{{ $t('apis.params') }}</h4>
              <n-button size="tiny" ghost @click="addParam">
                <template #icon><n-icon :component="AddOutline" /></template>
                添加
              </n-button>
            </div>
            <div v-for="(p, i) in form.parameters" :key="i" class="param-row">
              <div class="param-fields">
                <n-input v-model:value="p.name" placeholder="参数名" size="small" style="width: 120px;" />
                <n-select v-model:value="p.in" :options="paramInOptions" size="small" style="width: 100px;" @update:value="onParamInChange(p)" />
                <n-select v-if="p.in !== 'file'" v-model:value="p.type" :options="paramTypeOptions" size="small" style="width: 100px;" />
                <span v-else class="type-badge file-badge">file</span>
                <n-checkbox v-model:checked="p.required" size="small">必填</n-checkbox>
                <n-button size="tiny" ghost type="error" @click="removeParam(i)">
                  <n-icon :component="TrashOutline" />
                </n-button>
              </div>
              <n-input v-model:value="p.description" placeholder="参数描述" size="small" style="margin-top: 4px;" />
              <div v-if="p.in === 'file'" class="file-fields">
                <n-input v-model:value="p.filename" placeholder="默认文件名 (可选)" size="small" style="width: 160px;" />
                <n-input v-model:value="p.content_type" placeholder="Content-Type (可选, 如 image/png)" size="small" style="flex: 1;" />
              </div>
            </div>
            <div v-if="!form.parameters.length" class="empty-hint">暂无参数，点击"添加"按钮创建</div>
          </div>

          <!-- Response -->
          <div class="form-section">
            <h4 class="section-title">{{ $t('apis.response') }}</h4>
            <n-form-item :label="$t('apis.extractPath')">
              <n-input v-model:value="form.extract" :placeholder="$t('apis.extractHint')" />
            </n-form-item>
          </div>

          <!-- Rate Limiting -->
          <div class="form-section">
            <h4 class="section-title">限流配置</h4>
            <n-space :size="12">
              <n-form-item label="每分钟请求数" style="flex:1">
                <n-input-number v-model:value="form.rateLimitRpm" :min="0" :step="10" placeholder="0 = 不限" style="width:100%" />
              </n-form-item>
              <n-form-item label="每天请求数" style="flex:1">
                <n-input-number v-model:value="form.rateLimitRpd" :min="0" :step="100" placeholder="0 = 不限" style="width:100%" />
              </n-form-item>
            </n-space>
            <p class="form-hint">设置为 0 表示不限制。限流按用户维度生效。</p>
          </div>

          <!-- Circuit Breaker -->
          <div class="form-section">
            <h4 class="section-title">熔断配置</h4>
            <n-space :size="12">
              <n-form-item label="失败率阈值 (%)" style="flex:1">
                <n-input-number v-model:value="form.cbFailureThreshold" :min="1" :max="100" :step="5" style="width:100%" />
              </n-form-item>
              <n-form-item label="恢复超时 (ms)" style="flex:1">
                <n-input-number v-model:value="form.cbRecoveryTimeout" :min="5000" :max="300000" :step="5000" style="width:100%" />
              </n-form-item>
            </n-space>
            <p class="form-hint">上游失败率达到阈值后自动熔断，恢复超时后尝试恢复。</p>
          </div>

          <!-- Access -->
          <div class="form-section">
            <h4 class="section-title">访问控制</h4>
            <n-form-item :label="$t('apis.roles')">
              <n-select v-model:value="form.roles" multiple :options="roleOptions" />
            </n-form-item>
            <n-form-item :label="$t('apis.tags')">
              <n-select v-model:value="form.tags" multiple filterable tag :options="[]" />
            </n-form-item>
            <n-form-item :label="$t('apis.category')">
              <n-input v-model:value="form.category" placeholder="如：Human Resources" />
            </n-form-item>
            <n-form-item :label="$t('apis.status')">
              <n-select v-model:value="form.status" :options="statusOptions" />
            </n-form-item>
          </div>
        </n-form>

        <template #footer>
          <n-space>
            <n-button @click="showDrawer = false">{{ $t('common.cancel') }}</n-button>
            <n-button type="primary" @click="handleSubmit" :loading="submitting">
              {{ editingApi ? $t('common.update') : $t('apis.registerApi') }}
            </n-button>
          </n-space>
        </template>
      </n-drawer-content>
    </n-drawer>

    <!-- Test Modal -->
    <n-modal v-model:show="showTestModal" preset="dialog" :title="`测试: ${testApiName}`" :style="{ maxWidth: '520px' }">
      <n-form label-placement="top">
        <!-- Non-file parameters -->
        <n-form-item v-if="testNonFileParams.length > 0" :label="$t('apis.testArgs')">
          <n-input
            v-model:value="testArgsJson"
            type="textarea"
            :rows="4"
            :placeholder="testArgsPlaceholder"
          />
        </n-form-item>
        <div v-else class="empty-hint">该 API 无非文件参数</div>

        <!-- File parameters -->
        <n-form-item v-for="p in testFileParams" :key="p.name" :label="`${p.name} (文件)`">
          <n-upload
            :max="1"
            :default-upload="false"
            :on-change="(opt) => onTestFileChange(p.name, opt)"
            :on-remove="() => onTestFileRemove(p.name)"
          >
            <n-button size="small">选择文件</n-button>
          </n-upload>
          <div class="form-hint">{{ p.description || '上传文件' }}</div>
        </n-form-item>

        <div v-if="testResult" class="test-result" :class="testResult.isError ? 'result-error' : 'result-success'">
          <pre>{{ JSON.stringify(testResult, null, 2) }}</pre>
        </div>
      </n-form>
      <template #action>
        <n-space>
          <n-button @click="showTestModal = false">{{ $t('common.cancel') }}</n-button>
          <n-button type="primary" @click="runTest" :loading="testing">
            {{ testing ? $t('apis.testing') : $t('apis.test') }}
          </n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  NIcon, NButton, NSpace, NDrawer, NDrawerContent, NModal, NForm, NFormItem,
  NInput, NInputNumber, NSelect, NCheckbox, NSpin, NUpload, useMessage,
} from 'naive-ui';
import {
  CodeSlashOutline, AddOutline, CreateOutline, TrashOutline, PlayOutline,
} from '@vicons/ionicons5';
import { getApis, registerApi, updateApi, deleteApi, testApi } from '../../api/index.js';

const { t } = useI18n();
const message = useMessage();
const apis = ref([]);
const loading = ref(true);
const showDrawer = ref(false);
const submitting = ref(false);
const editingApi = ref(null);

const showTestModal = ref(false);
const testApiName = ref('');
const testArgsJson = ref('{}');
const testResult = ref(null);
const testing = ref(false);
const testApiDef = ref(null);
const testFiles = reactive({});

const methodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' },
  { label: 'PUT', value: 'PUT' },
  { label: 'PATCH', value: 'PATCH' },
  { label: 'DELETE', value: 'DELETE' },
];

const authTypeOptions = [
  { label: '无认证', value: 'none' },
  { label: 'Bearer Token', value: 'bearer' },
  { label: 'API Key (Header)', value: 'api_key' },
  { label: 'Basic Auth', value: 'basic' },
  { label: '自定义 Header', value: 'custom_header' },
];

const paramInOptions = [
  { label: 'path', value: 'path' },
  { label: 'query', value: 'query' },
  { label: 'body', value: 'body' },
  { label: 'header', value: 'header' },
  { label: 'file', value: 'file' },
];

const paramTypeOptions = [
  { label: 'string', value: 'string' },
  { label: 'number', value: 'number' },
  { label: 'integer', value: 'integer' },
  { label: 'boolean', value: 'boolean' },
  { label: 'object', value: 'object' },
  { label: 'array', value: 'array' },
];

const roleOptions = [
  { label: 'admin', value: 'admin' },
  { label: 'developer', value: 'developer' },
];

const statusOptions = [
  { label: 'active', value: 'active' },
  { label: 'inactive', value: 'inactive' },
];

const defaultForm = () => ({
  name: '',
  display_name: '',
  description: '',
  method: 'GET',
  url: '',
  timeout: 30000,
  authType: 'none',
  authToken: '',
  authHeaderName: '',
  authHeaderValue: '',
  authUsername: '',
  authPassword: '',
  parameters: [],
  extract: '',
  rateLimitRpm: 0,
  rateLimitRpd: 0,
  cbFailureThreshold: 50,
  cbRecoveryTimeout: 30000,
  roles: ['developer'],
  tags: [],
  category: '',
  status: 'active',
});

const form = ref(defaultForm());

function authLabel(auth) {
  const map = { none: '无', bearer: 'Bearer', api_key: 'API Key', basic: 'Basic', custom_header: 'Custom' };
  return map[auth?.type] || '无';
}

function addParam() {
  form.value.parameters.push({
    name: '', in: 'query', type: 'string', required: false, description: '',
    filename: '', content_type: '',
  });
}

function onParamInChange(p) {
  // When switching to 'file', no type needed; when switching away, ensure default
  if (p.in === 'file') {
    p.type = 'file';
  } else if (p.type === 'file') {
    p.type = 'string';
  }
}

function removeParam(idx) {
  form.value.parameters.splice(idx, 1);
}

function buildPayload() {
  const f = form.value;
  const auth = { type: f.authType, config: {} };
  if (f.authType === 'bearer') auth.config = { token: f.authToken };
  if (f.authType === 'api_key') auth.config = { header_name: f.authHeaderName, value: f.authHeaderValue };
  if (f.authType === 'basic') auth.config = { username: f.authUsername, password: f.authPassword };
  if (f.authType === 'custom_header') auth.config = { header_name: f.authHeaderName, header_value: f.authHeaderValue };

  const parameters = f.parameters
    .filter((p) => p.name)
    .map((p) => {
      const schema = { type: p.type };
      if (p.in === 'file') {
        if (p.filename) schema.filename = p.filename;
        if (p.content_type) schema.content_type = p.content_type;
      }
      return {
        name: p.name,
        in: p.in,
        required: p.required,
        description: p.description || undefined,
        schema,
      };
    });

  return {
    name: f.name,
    display_name: f.display_name || undefined,
    description: f.description,
    endpoint: { url: f.url, method: f.method, timeout: f.timeout },
    auth,
    parameters,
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

function loadFormFromApi(api) {
  const f = defaultForm();
  f.name = api.name;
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
  }));
  f.extract = api.response?.extract || '';
  f.rateLimitRpm = api.rate_limit?.requests_per_minute || 0;
  f.rateLimitRpd = api.rate_limit?.requests_per_day || 0;
  f.cbFailureThreshold = api.circuit_breaker?.failure_threshold || 50;
  f.cbRecoveryTimeout = api.circuit_breaker?.recovery_timeout || 30000;
  f.roles = api.roles || ['developer'];
  f.tags = api.tags || [];
  f.category = api.category || '';
  f.status = api.status || 'active';
  form.value = f;
}

async function fetchApis() {
  loading.value = true;
  try {
    const { data } = await getApis();
    apis.value = data;
  } catch {
    message.error('Failed to load APIs');
  } finally {
    loading.value = false;
  }
}

function handleCreate() {
  editingApi.value = null;
  form.value = defaultForm();
  showDrawer.value = true;
}

function handleEdit(api) {
  editingApi.value = api;
  loadFormFromApi(api);
  showDrawer.value = true;
}

async function handleSubmit() {
  submitting.value = true;
  try {
    const payload = buildPayload();
    if (editingApi.value) {
      await updateApi(editingApi.value.name, payload);
      message.success(t('apis.apiUpdated'));
    } else {
      await registerApi(payload);
      message.success(t('apis.apiRegistered'));
    }
    showDrawer.value = false;
    await fetchApis();
  } catch (e) {
    message.error(e.response?.data?.error || 'Operation failed');
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(name) {
  try {
    await deleteApi(name);
    message.success(t('apis.apiRemoved'));
    await fetchApis();
  } catch {
    message.error('Delete failed');
  }
}

function handleTest(name) {
  testApiName.value = name;
  testApiDef.value = apis.value.find((a) => a.name === name);
  testArgsJson.value = '{}';
  testResult.value = null;
  // Clear testFiles
  for (const key of Object.keys(testFiles)) delete testFiles[key];
  showTestModal.value = true;
}

const testFileParams = computed(() => {
  return (testApiDef.value?.parameters || []).filter((p) => p.in === 'file');
});

const testNonFileParams = computed(() => {
  return (testApiDef.value?.parameters || []).filter((p) => p.in !== 'file');
});

const testArgsPlaceholder = computed(() => {
  const params = testNonFileParams.value;
  if (!params.length) return '{}';
  const example = {};
  for (const p of params) {
    if (p.in === 'path') example[p.name] = '<path value>';
    else if (p.in === 'query') example[p.name] = '<query value>';
    else if (p.in === 'body') example[p.name] = '<body value>';
    else if (p.in === 'header') example[p.name] = '<header value>';
  }
  return JSON.stringify(example, null, 2);
});

function onTestFileChange(paramName, { file }) {
  if (file) {
    testFiles[paramName] = file.file;
  }
}

function onTestFileRemove(paramName) {
  delete testFiles[paramName];
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      resolve({ data: base64, filename: file.name, content_type: file.type });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function runTest() {
  testing.value = true;
  testResult.value = null;
  try {
    let args = {};
    // Parse non-file params
    if (testNonFileParams.value.length > 0) {
      try {
        args = JSON.parse(testArgsJson.value);
      } catch {
        message.error('参数 JSON 格式错误');
        testing.value = false;
        return;
      }
    }

    // Convert file params to base64
    for (const [paramName, file] of Object.entries(testFiles)) {
      if (file) {
        args[paramName] = await fileToBase64(file);
      }
    }

    // Validate required file params
    for (const p of testFileParams.value) {
      if (p.required && !args[p.name]) {
        message.error(`缺少必填文件参数: ${p.name}`);
        testing.value = false;
        return;
      }
    }

    const { data } = await testApi(testApiName.value, { arguments: args });
    testResult.value = data.result;
    if (!data.result?.isError) {
      message.success(t('apis.testSuccess'));
    }
  } catch (e) {
    testResult.value = { isError: true, error: e.response?.data?.error || e.message };
    message.error(t('apis.testFailed'));
  } finally {
    testing.value = false;
  }
}

onMounted(fetchApis);
</script>

<style scoped>
.apis-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1400px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.page-heading {
  font-size: 24px;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.5px;
}

.page-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin: 4px 0 0;
}

.api-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 12px;
}

.api-card {
  background: var(--glass-bg);
  backdrop-filter: blur(16px);
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  overflow: hidden;
}

.api-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(135deg, rgba(34, 211, 238, 0.3), rgba(99, 102, 241, 0.1), transparent, transparent);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}

.api-card:hover {
  background: var(--glass-bg-hover);
  border-color: var(--glass-border-hover);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.api-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.api-name-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.api-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(34, 211, 238, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #22d3ee;
  flex-shrink: 0;
}

.api-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.api-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.api-tool-name {
  font-size: 11px;
  color: var(--text-muted);
  font-family: var(--font-mono, monospace);
}

.api-status {
  font-size: 11px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 20px;
  flex-shrink: 0;
}

.status-active { color: #10b981; background: rgba(16, 185, 129, 0.1); }
.status-inactive { color: #94a3b8; background: rgba(148, 163, 184, 0.1); }
.status-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
.status-dot--active { background: #10b981; box-shadow: 0 0 6px #10b981; }
.status-dot--inactive { background: #94a3b8; }

.api-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.api-endpoint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.04);
  border-radius: 6px;
  font-family: var(--font-mono, monospace);
  font-size: 12px;
}

.method-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  letter-spacing: 0.5px;
  flex-shrink: 0;
}

.method-get { background: rgba(16, 185, 129, 0.15); color: #10b981; }
.method-post { background: rgba(99, 102, 241, 0.15); color: #6366f1; }
.method-put { background: rgba(245, 158, 11, 0.15); color: #f59e0b; }
.method-patch { background: rgba(139, 92, 246, 0.15); color: #8b5cf6; }
.method-delete { background: rgba(244, 63, 94, 0.15); color: #f43f5e; }

.endpoint-url {
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.api-meta {
  display: flex;
  gap: 20px;
}

.meta-item { display: flex; flex-direction: column; gap: 2px; }
.meta-label { font-size: 10px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; }
.meta-value { font-size: 13px; color: var(--text-primary); font-weight: 500; }

.api-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(99, 102, 241, 0.08);
  color: #6366f1;
}

.role-tag {
  background: rgba(245, 158, 11, 0.1);
  color: #f59e0b;
}

.api-actions {
  display: flex;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--glass-border);
}

/* Drawer form */
.api-form .form-section {
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--glass-border);
}

.api-form .form-section:last-child {
  border-bottom: none;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 12px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.section-header .section-title {
  margin: 0;
}

.form-hint {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
}

.param-row {
  padding: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--glass-border);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.02);
}

.param-fields {
  display: flex;
  gap: 6px;
  align-items: center;
}

.empty-hint {
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
  padding: 12px;
}

.file-fields {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  align-items: center;
}

.file-fields .n-input {
  flex: 1;
}

.type-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 600;
  height: 28px;
  min-width: 100px;
  box-sizing: border-box;
}

.file-badge {
  background: rgba(139, 92, 246, 0.1);
  color: #8b5cf6;
  border: 1px solid rgba(139, 92, 246, 0.3);
}

/* Test result */
.test-result {
  margin-top: 12px;
  padding: 12px;
  border-radius: 8px;
  max-height: 300px;
  overflow: auto;
}

.test-result pre {
  margin: 0;
  font-size: 12px;
  font-family: var(--font-mono, monospace);
  white-space: pre-wrap;
  word-break: break-all;
}

.result-success {
  background: rgba(16, 185, 129, 0.08);
  border: 1px solid rgba(16, 185, 129, 0.2);
  color: #10b981;
}

.result-error {
  background: rgba(244, 63, 94, 0.08);
  border: 1px solid rgba(244, 63, 94, 0.2);
  color: #f43f5e;
}

/* Empty state */
.empty-state-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px;
  color: var(--text-muted);
  text-align: center;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: 12px;
}

.empty-state-wrap p {
  margin: 0;
  font-size: 14px;
}
</style>
