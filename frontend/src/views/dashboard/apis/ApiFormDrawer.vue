<template>
  <n-drawer
    :show="show"
    :width="560"
    placement="right"
    @update:show="
      (val) => {
        if (!val) $emit('close');
      }
    "
  >
    <n-drawer-content
      :title="editingApi ? $t('apis.editApi') : $t('apis.registerNew')"
      closable
    >
      <n-form :model="form" label-placement="top" class="api-form">
        <!-- Basic Info -->
        <div class="form-section">
          <h4 class="section-title">基本信息</h4>
          <n-form-item label="命名空间">
            <n-input
              v-model:value="form.namespace"
              placeholder="如 hr、finance、supply-chain（默认为 default）"
              :disabled="!!editingApi"
            />
            <div class="form-hint">
              按团队/领域划分，工具名将变为 namespace.name 格式。不填则为
              default（无前缀）。
            </div>
          </n-form-item>
          <n-form-item label="Tool Name" required>
            <n-input
              v-model:value="form.name"
              :placeholder="$t('apis.namePlaceholder')"
              :disabled="!!editingApi"
            />
            <div class="form-hint">snake_case，作为 MCP 工具名称，不可修改</div>
          </n-form-item>
          <n-form-item label="显示名称">
            <n-input
              v-model:value="form.display_name"
              :placeholder="$t('apis.displayNamePlaceholder')"
            />
          </n-form-item>
          <n-form-item :label="$t('apis.desc')" required>
            <n-input
              v-model:value="form.description"
              type="textarea"
              :rows="2"
              :placeholder="$t('apis.descPlaceholder')"
            />
          </n-form-item>
        </div>

        <!-- Endpoint -->
        <div class="form-section">
          <h4 class="section-title">端点配置</h4>
          <n-form-item :label="$t('apis.method')" required>
            <n-select v-model:value="form.method" :options="methodOptions" />
          </n-form-item>
          <n-form-item label="URL" required>
            <n-input
              v-model:value="form.url"
              :placeholder="$t('apis.urlPlaceholder')"
            />
            <div class="form-hint">支持路径参数模板，如 /users/{id}</div>
          </n-form-item>
          <n-form-item :label="$t('apis.timeout')">
            <n-input-number
              v-model:value="form.timeout"
              :min="1000"
              :max="120000"
              :step="1000"
              style="width: 100%"
            />
          </n-form-item>
        </div>

        <!-- Auth -->
        <div class="form-section">
          <h4 class="section-title">{{ $t("apis.auth") }}</h4>
          <n-form-item :label="$t('apis.authType')">
            <n-select
              v-model:value="form.authType"
              :options="authTypeOptions"
            />
          </n-form-item>
          <n-form-item v-if="form.authType === 'bearer'" label="Bearer Token">
            <n-input
              v-model:value="form.authToken"
              type="password"
              show-password-on="click"
              placeholder="Bearer token value"
            />
          </n-form-item>
          <n-form-item v-if="form.authType === 'api_key'">
            <n-space vertical style="width: 100%">
              <n-input
                v-model:value="form.authHeaderName"
                placeholder="Header name (e.g. X-Api-Key)"
              />
              <n-input
                v-model:value="form.authHeaderValue"
                type="password"
                show-password-on="click"
                placeholder="Header value"
              />
            </n-space>
          </n-form-item>
          <n-form-item v-if="form.authType === 'basic'">
            <n-space vertical style="width: 100%">
              <n-input
                v-model:value="form.authUsername"
                placeholder="Username"
              />
              <n-input
                v-model:value="form.authPassword"
                type="password"
                show-password-on="click"
                placeholder="Password"
              />
            </n-space>
          </n-form-item>
          <n-form-item v-if="form.authType === 'custom_header'">
            <n-space vertical style="width: 100%">
              <n-input
                v-model:value="form.authHeaderName"
                placeholder="Header name"
              />
              <n-input
                v-model:value="form.authHeaderValue"
                type="password"
                show-password-on="click"
                placeholder="Header value"
              />
            </n-space>
          </n-form-item>
        </div>

        <!-- Parameters -->
        <div class="form-section">
          <div class="section-header">
            <n-space :size="8">
              <h4 class="section-title">{{ $t("apis.params") }}</h4>
              <n-button
                v-if="form.paramMode === 'simple'"
                size="tiny"
                ghost
                @click="handleAddParam"
              >
                <template #icon><n-icon :component="AddOutline" /></template>
                添加
              </n-button>
            </n-space>
            <n-space :size="8">
              <n-radio-group v-model:value="form.paramMode" size="small">
                <n-radio-button value="simple">表单模式</n-radio-button>
                <n-radio-button value="schema">Schema 模式</n-radio-button>
              </n-radio-group>
            </n-space>
          </div>

          <!-- Simple mode -->
          <template v-if="form.paramMode === 'simple'">
            <div v-for="(p, i) in form.parameters" :key="i" class="param-row">
              <div class="param-fields">
                <n-input
                  v-model:value="p.name"
                  placeholder="参数名"
                  size="small"
                  style="width: 120px"
                />
                <n-select
                  v-model:value="p.in"
                  :options="paramInOptions"
                  size="small"
                  style="width: 100px"
                  @update:value="onParamInChange(p)"
                />
                <n-select
                  v-if="p.in !== 'file'"
                  v-model:value="p.type"
                  :options="paramTypeOptions"
                  size="small"
                  style="width: 100px"
                />
                <span v-else class="type-badge file-badge">file</span>
                <n-checkbox v-model:checked="p.required" size="small"
                  >必填</n-checkbox
                >
                <n-button
                  size="tiny"
                  ghost
                  type="error"
                  @click="handleRemoveParam(i)"
                >
                  <n-icon :component="TrashOutline" />
                </n-button>
              </div>
              <n-input
                v-model:value="p.description"
                placeholder="参数描述（LLM 可见，写清楚有助于模型准确传参）"
                size="small"
                style="margin-top: 4px"
              />
              <!-- Advanced schema fields -->
              <div class="param-advanced" v-if="p.in !== 'file'">
                <n-collapse :default-expanded-names="[]">
                  <n-collapse-item name="schema" title="高级 Schema（可选）">
                    <div class="advanced-fields">
                      <n-form-item
                        v-if="p.type === 'string'"
                        label="枚举值"
                        label-placement="left"
                        size="small"
                      >
                        <n-select
                          v-model:value="p.enum"
                          multiple
                          filterable
                          tag
                          :options="[]"
                          placeholder="输入枚举值后回车"
                          size="small"
                        />
                      </n-form-item>
                      <n-form-item
                        v-if="p.type === 'string'"
                        label="正则"
                        label-placement="left"
                        size="small"
                      >
                        <n-input
                          v-model:value="p.pattern"
                          placeholder="如 ^EMP-\\d{4}$"
                          size="small"
                        />
                      </n-form-item>
                      <n-form-item
                        v-if="p.type === 'number' || p.type === 'integer'"
                        label="最小值"
                        label-placement="left"
                        size="small"
                      >
                        <n-input-number
                          v-model:value="p.minimum"
                          size="small"
                          style="width: 100%"
                        />
                      </n-form-item>
                      <n-form-item
                        v-if="p.type === 'number' || p.type === 'integer'"
                        label="最大值"
                        label-placement="left"
                        size="small"
                      >
                        <n-input-number
                          v-model:value="p.maximum"
                          size="small"
                          style="width: 100%"
                        />
                      </n-form-item>
                      <n-form-item
                        label="示例值"
                        label-placement="left"
                        size="small"
                      >
                        <n-input
                          v-model:value="p.example"
                          placeholder="如 EMP-0042"
                          size="small"
                        />
                      </n-form-item>
                      <n-form-item
                        v-if="p.type === 'string'"
                        label="格式"
                        label-placement="left"
                        size="small"
                      >
                        <n-select
                          v-model:value="p.format"
                          :options="stringFormatOptions"
                          clearable
                          size="small"
                          placeholder="可选"
                        />
                      </n-form-item>
                    </div>
                  </n-collapse-item>
                </n-collapse>
              </div>
              <div v-if="p.in === 'file'" class="file-fields">
                <n-input
                  v-model:value="p.filename"
                  placeholder="默认文件名 (可选)"
                  size="small"
                  style="width: 160px"
                />
                <n-input
                  v-model:value="p.content_type"
                  placeholder="Content-Type (可选, 如 image/png)"
                  size="small"
                  style="flex: 1"
                />
              </div>
            </div>
            <div v-if="!form.parameters.length" class="empty-hint">
              暂无参数，点击"添加"按钮创建
            </div>
          </template>

          <!-- Schema mode -->
          <template v-else>
            <n-input
              v-model:value="form.rawSchema"
              type="textarea"
              :rows="12"
              placeholder='直接粘贴 JSON Schema，如：
{
  "type": "object",
  "properties": {
    "employee_id": {
      "type": "string",
      "description": "员工工号",
      "pattern": "^EMP-\\d{4}$"
    },
    "department": {
      "type": "string",
      "enum": ["engineering", "hr", "finance"]
    }
  },
  "required": ["employee_id"]
}'
              style="font-family: var(--font-mono, monospace); font-size: 12px"
            />
            <div class="form-hint">
              标准 JSON Schema 格式。顶层必须是 type: "object"。LLM 会看到所有
              description、enum、pattern 等约束信息。
            </div>
          </template>
        </div>

        <!-- Request Body Format -->
        <div class="form-section">
          <h4 class="section-title">请求体格式</h4>
          <n-form-item label="Content-Type">
            <n-select
              v-model:value="form.contentType"
              :options="contentTypeOptions"
            />
          </n-form-item>
          <div class="form-hint">
            决定调用上游 API 时发送 JSON 还是 FormData。
          </div>
        </div>

        <!-- Response -->
        <div class="form-section">
          <h4 class="section-title">{{ $t("apis.response") }}</h4>
          <n-form-item :label="$t('apis.extractPath')">
            <n-input
              v-model:value="form.extract"
              :placeholder="$t('apis.extractHint')"
            />
          </n-form-item>
        </div>

        <!-- Rate Limiting -->
        <div class="form-section">
          <h4 class="section-title">限流配置</h4>
          <n-space :size="12">
            <n-form-item label="每分钟请求数" style="flex: 1">
              <n-input-number
                v-model:value="form.rateLimitRpm"
                :min="0"
                :step="10"
                placeholder="0 = 不限"
                style="width: 100%"
              />
            </n-form-item>
            <n-form-item label="每天请求数" style="flex: 1">
              <n-input-number
                v-model:value="form.rateLimitRpd"
                :min="0"
                :step="100"
                placeholder="0 = 不限"
                style="width: 100%"
              />
            </n-form-item>
          </n-space>
          <p class="form-hint">设置为 0 表示不限制。限流按用户维度生效。</p>
        </div>

        <!-- Circuit Breaker -->
        <div class="form-section">
          <h4 class="section-title">熔断配置</h4>
          <n-space :size="12">
            <n-form-item label="失败率阈值 (%)" style="flex: 1">
              <n-input-number
                v-model:value="form.cbFailureThreshold"
                :min="1"
                :max="100"
                :step="5"
                style="width: 100%"
              />
            </n-form-item>
            <n-form-item label="恢复超时 (ms)" style="flex: 1">
              <n-input-number
                v-model:value="form.cbRecoveryTimeout"
                :min="5000"
                :max="300000"
                :step="5000"
                style="width: 100%"
              />
            </n-form-item>
          </n-space>
          <p class="form-hint">
            上游失败率达到阈值后自动熔断，恢复超时后尝试恢复。
          </p>
        </div>

        <!-- Access -->
        <div class="form-section">
          <h4 class="section-title">访问控制</h4>
          <n-form-item :label="$t('apis.roles')">
            <n-select
              v-model:value="form.roles"
              multiple
              :options="roleOptions"
            />
          </n-form-item>
          <n-form-item :label="$t('apis.tags')">
            <n-select
              v-model:value="form.tags"
              multiple
              filterable
              tag
              :options="[]"
            />
          </n-form-item>
          <n-form-item :label="$t('apis.category')">
            <n-input
              v-model:value="form.category"
              placeholder="如：Human Resources"
            />
          </n-form-item>
          <n-form-item :label="$t('apis.status')">
            <n-select v-model:value="form.status" :options="statusOptions" />
          </n-form-item>
        </div>
      </n-form>

      <template #footer>
        <n-space>
          <n-button @click="$emit('close')">{{ $t("common.cancel") }}</n-button>
          <n-button type="primary" @click="handleSubmit" :loading="submitting">
            {{ editingApi ? $t("common.update") : $t("apis.registerApi") }}
          </n-button>
        </n-space>
      </template>
    </n-drawer-content>
  </n-drawer>
</template>

<script setup>
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  NIcon,
  NButton,
  NSpace,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NSelect,
  NCheckbox,
  NCollapse,
  NCollapseItem,
  NRadioGroup,
  NRadioButton,
  useMessage,
} from "naive-ui";
import { AddOutline, TrashOutline } from "@vicons/ionicons5";
import {
  defaultForm,
  buildPayload,
  loadFormFromApi,
  addParam,
  removeParam,
  onParamInChange,
  methodOptions,
  authTypeOptions,
  paramInOptions,
  paramTypeOptions,
  roleOptions,
  statusOptions,
  stringFormatOptions,
  contentTypeOptions,
} from "../../../composables/useApiForm.js";

const props = defineProps({
  show: { type: Boolean, required: true },
  editingApi: { type: Object, default: null },
});

const emit = defineEmits(["submit", "close"]);

const { t } = useI18n();
const message = useMessage();
const form = ref(defaultForm());
const submitting = ref(false);

watch(
  () => props.show,
  (val) => {
    if (val) {
      if (props.editingApi) {
        form.value = loadFormFromApi(props.editingApi);
      } else {
        form.value = defaultForm();
      }
    }
  },
);

function handleAddParam() {
  addParam(form.value);
}

function handleRemoveParam(idx) {
  removeParam(form.value, idx);
}

async function handleSubmit() {
  submitting.value = true;
  try {
    const payload = buildPayload(form.value);
    emit("submit", payload);
  } catch (e) {
    message.error(e.message || "Payload build failed");
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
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

.param-advanced {
  margin-top: 4px;
}

.param-advanced :deep(.n-collapse-item__header) {
  font-size: 11px;
  color: var(--text-muted);
  padding: 4px 0;
}

.param-advanced :deep(.n-collapse-item__content-inner) {
  padding: 4px 0 0;
}

.advanced-fields {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.advanced-fields :deep(.n-form-item) {
  margin-bottom: 4px;
}

.advanced-fields :deep(.n-form-item-label) {
  font-size: 11px;
  width: 60px;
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
</style>
