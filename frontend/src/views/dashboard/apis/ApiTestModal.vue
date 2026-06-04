<template>
  <n-modal :show="show" preset="dialog" :title="`测试: ${apiName}`" :style="{ maxWidth: '560px' }" @update:show="(val) => { if (!val) $emit('close'); }">
    <n-form label-placement="top">
      <!-- Parameters input (works for both parameter-mode and schema-mode APIs) -->
      <n-form-item v-if="hasParams" :label="$t('apis.testArgs')">
        <n-input
          v-model:value="testArgsJson"
          type="textarea"
          :rows="schemaRows"
          :placeholder="testArgsPlaceholder"
          style="font-family: var(--font-mono, monospace); font-size: 12px;"
        />
        <div v-if="schemaHint" class="form-hint">{{ schemaHint }}</div>
      </n-form-item>
      <div v-else class="empty-hint">该 API 无参数</div>

      <!-- File parameters (only for parameter-mode APIs) -->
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
        <n-button @click="$emit('close')">{{ $t('common.cancel') }}</n-button>
        <n-button type="primary" @click="runTest" :loading="testing">
          {{ testing ? $t('apis.testing') : $t('apis.test') }}
        </n-button>
      </n-space>
    </template>
  </n-modal>
</template>

<script setup>
import { ref, computed, watch, reactive } from 'vue';
import { useI18n } from 'vue-i18n';
import { NModal, NForm, NFormItem, NInput, NButton, NSpace, NUpload, useMessage } from 'naive-ui';
import { testApi } from '../../../api/index.js';

const props = defineProps({
  show: { type: Boolean, required: true },
  apiName: { type: String, default: '' },
  apiDef: { type: Object, default: null },
});

defineEmits(['close']);

const { t } = useI18n();
const message = useMessage();

const testArgsJson = ref('{}');
const testResult = ref(null);
const testing = ref(false);
const testFiles = reactive({});

// Detect whether API uses schema mode or parameters mode
const isSchemaMode = computed(() => {
  const api = props.apiDef;
  if (!api) return false;
  return !api.parameters?.length && api.input_schema?.properties;
});

const hasParams = computed(() => {
  if (isSchemaMode.value) return true;
  return testNonFileParams.value.length > 0;
});

const schemaRows = computed(() => {
  if (isSchemaMode.value) {
    const propCount = Object.keys(props.apiDef?.input_schema?.properties || {}).length;
    return Math.min(Math.max(propCount * 2, 6), 14);
  }
  return 4;
});

const schemaHint = computed(() => {
  if (!isSchemaMode.value) return '';
  const schema = props.apiDef?.input_schema;
  const required = schema?.required || [];
  if (required.length) return `必填字段: ${required.join(', ')}`;
  return '';
});

watch(() => props.show, (val) => {
  if (val) {
    testArgsJson.value = generateInitialArgs();
    testResult.value = null;
    for (const key of Object.keys(testFiles)) delete testFiles[key];
  }
});

const testFileParams = computed(() => {
  return (props.apiDef?.parameters || []).filter((p) => p.in === 'file');
});

const testNonFileParams = computed(() => {
  return (props.apiDef?.parameters || []).filter((p) => p.in !== 'file');
});

const testArgsPlaceholder = computed(() => {
  if (isSchemaMode.value) {
    return generateSchemaPlaceholder(props.apiDef?.input_schema);
  }
  const params = testNonFileParams.value;
  if (!params.length) return '{}';
  const example = {};
  for (const p of params) {
    example[p.name] = generateExampleValue(p);
  }
  return JSON.stringify(example, null, 2);
});

/**
 * Generate initial args JSON from schema or parameters.
 * Pre-fills required fields with example/default values.
 */
function generateInitialArgs() {
  if (isSchemaMode.value) {
    const schema = props.apiDef?.input_schema;
    if (!schema?.properties) return '{}';
    const obj = {};
    const required = schema.required || [];
    for (const [key, prop] of Object.entries(schema.properties)) {
      if (required.includes(key)) {
        obj[key] = getSchemaExampleValue(prop);
      }
    }
    return JSON.stringify(obj, null, 2);
  }
  // Parameters mode: pre-fill required params
  const params = testNonFileParams.value;
  if (!params.length) return '{}';
  const obj = {};
  for (const p of params) {
    if (p.required) {
      obj[p.name] = generateExampleValue(p);
    }
  }
  return Object.keys(obj).length ? JSON.stringify(obj, null, 2) : '{}';
}

/**
 * Generate a placeholder showing all fields from JSON Schema.
 */
function generateSchemaPlaceholder(schema) {
  if (!schema?.properties) return '{}';
  const obj = {};
  const required = schema.required || [];
  for (const [key, prop] of Object.entries(schema.properties)) {
    const suffix = required.includes(key) ? ' (必填)' : '';
    obj[key] = `<${prop.description || prop.type || 'value'}${suffix}>`;
  }
  return JSON.stringify(obj, null, 2);
}

/**
 * Get a sensible example value from a JSON Schema property definition.
 */
function getSchemaExampleValue(prop) {
  if (!prop) return '';
  // Use examples if available
  if (prop.examples?.length) return prop.examples[0];
  // Use default if available
  if (prop.default !== undefined) return prop.default;
  // Use first enum value
  if (prop.enum?.length) return prop.enum[0];
  // Generate by type
  switch (prop.type) {
    case 'string':
      if (prop.format === 'date') return '2025-01-01';
      if (prop.format === 'date-time') return '2025-01-01T00:00:00Z';
      if (prop.format === 'email') return 'test@example.com';
      if (prop.format === 'uri') return 'https://example.com';
      if (prop.format === 'uuid') return '00000000-0000-0000-0000-000000000000';
      return '';
    case 'number':
    case 'integer':
      return prop.minimum ?? 0;
    case 'boolean':
      return false;
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return '';
  }
}

/**
 * Generate example value from a parameter definition (legacy mode).
 */
function generateExampleValue(p) {
  if (p.schema?.examples?.length) return p.schema.examples[0];
  if (p.schema?.default !== undefined) return p.schema.default;
  if (p.schema?.enum?.length) return p.schema.enum[0];
  const type = p.schema?.type || p.type || 'string';
  switch (type) {
    case 'number': case 'integer': return 0;
    case 'boolean': return false;
    case 'object': return {};
    case 'array': return [];
    default: return '';
  }
}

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
    if (hasParams.value) {
      try {
        args = JSON.parse(testArgsJson.value);
      } catch {
        message.error('参数 JSON 格式错误');
        testing.value = false;
        return;
      }
    }

    for (const [paramName, file] of Object.entries(testFiles)) {
      if (file) {
        args[paramName] = await fileToBase64(file);
      }
    }

    for (const p of testFileParams.value) {
      if (p.required && !args[p.name]) {
        message.error(`缺少必填文件参数: ${p.name}`);
        testing.value = false;
        return;
      }
    }

    const { data } = await testApi(props.apiName, { arguments: args });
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
</script>

<style scoped>
.empty-hint {
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
  padding: 12px;
}

.form-hint {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
}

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
</style>
