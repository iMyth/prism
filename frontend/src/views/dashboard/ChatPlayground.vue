<template>
  <div class="chat-page">
    <div class="page-header card-enter">
      <div>
        <h2 class="page-heading">Chat Playground</h2>
        <p class="page-desc">测试 /v1/chat/completions 接口，支持流式输出</p>
      </div>
      <n-button ghost size="small" @click="clearChat">
        <template #icon><n-icon :component="TrashOutline" /></template>
        清空对话
      </n-button>
    </div>

    <!-- Model selector -->
    <GlassCard class="card-enter model-bar" padding="12px 16px" style="animation-delay: 60ms">
      <div class="model-row">
        <span class="model-label">Model</span>
        <n-input
          v-model:value="model"
          size="small"
          placeholder="qwen-turbo"
          style="width: 180px;"
        />
        <span class="model-label" style="margin-left: 12px;">System</span>
        <n-input
          v-model:value="systemPrompt"
          size="small"
          placeholder="可选：系统提示词"
          style="flex: 1;"
        />
      </div>
    </GlassCard>

    <!-- Messages -->
    <GlassCard class="card-enter messages-card" style="animation-delay: 120ms" padding="0">
      <div ref="messagesEl" class="messages-container">
        <div v-if="messages.length === 0" class="empty-hint">
          发送消息开始对话
        </div>
        <div
          v-for="(msg, idx) in messages"
          :key="idx"
          class="message-row"
          :class="msg.role"
        >
          <div class="message-avatar" :class="msg.role">
            {{ msg.role === 'user' ? 'U' : 'AI' }}
          </div>
          <div class="message-bubble" :class="msg.role">
            <pre class="message-text">{{ msg.content }}<span v-if="msg.streaming" class="cursor">▌</span></pre>
          </div>
        </div>
      </div>
    </GlassCard>

    <!-- Input -->
    <GlassCard class="card-enter input-card" style="animation-delay: 180ms" padding="12px 16px">
      <div class="input-row">
        <n-input
          v-model:value="inputText"
          type="textarea"
          :autosize="{ minRows: 1, maxRows: 6 }"
          placeholder="输入消息… (Enter 发送，Shift+Enter 换行)"
          @keydown.enter.exact.prevent="sendMessage"
          :disabled="sending"
        />
        <n-button
          type="primary"
          @click="sendMessage"
          :loading="sending"
          :disabled="!inputText.trim() && !sending"
          style="align-self: flex-end; min-width: 72px;"
        >
          <template #icon><n-icon :component="SendOutline" /></template>
          {{ sending ? '…' : '发送' }}
        </n-button>
      </div>
    </GlassCard>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted } from 'vue';
import { NInput, NButton, NIcon, useMessage } from 'naive-ui';
import { SendOutline, TrashOutline } from '@vicons/ionicons5';
import GlassCard from '../../components/ui/GlassCard.vue';

const message = useMessage();
const messagesEl = ref(null);
const messages = ref([]);
const inputText = ref('');
const sending = ref(false);
const model = ref('qwen-turbo');
const systemPrompt = ref('');
const sessionId = ref('');

function newSessionId() {
  sessionId.value = crypto.randomUUID();
}

onMounted(newSessionId);

function scrollToBottom() {
  nextTick(() => {
    if (messagesEl.value) {
      messagesEl.value.scrollTop = messagesEl.value.scrollHeight;
    }
  });
}

function clearChat() {
  messages.value = [];
  newSessionId();
}

async function sendMessage() {
  if (sending.value) return;
  const text = inputText.value.trim();
  if (!text) return;

  const apiKey = localStorage.getItem('api_key');
  if (!apiKey) {
    message.error('未找到 API Key，请先登录');
    return;
  }

  // Add user message
  messages.value.push({ role: 'user', content: text });
  inputText.value = '';
  scrollToBottom();

  // Build messages payload
  const payload = [];
  if (systemPrompt.value.trim()) {
    payload.push({ role: 'system', content: systemPrompt.value.trim() });
  }
  for (const msg of messages.value) {
    if (!msg.streaming) {
      payload.push({ role: msg.role, content: msg.content });
    }
  }

  // Add assistant placeholder
  messages.value.push({ role: 'assistant', content: '', streaming: true });
  const assistantIdx = messages.value.length - 1;
  sending.value = true;

  try {
    const res = await fetch('/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'x-session-id': sessionId.value,
      },
      body: JSON.stringify({
        model: model.value || 'qwen-turbo',
        messages: payload,
        stream: true,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      messages.value[assistantIdx].content = `请求失败 (${res.status}): ${err}`;
      messages.value[assistantIdx].streaming = false;
      sending.value = false;
      scrollToBottom();
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') {
          messages.value[assistantIdx].streaming = false;
          sending.value = false;
          return;
        }
        try {
          const event = JSON.parse(data);
          const delta = event.choices?.[0]?.delta?.content ?? '';
          messages.value[assistantIdx].content += delta;
          scrollToBottom();
        } catch {
          // skip malformed events
        }
      }
    }

    messages.value[assistantIdx].streaming = false;
  } catch (err) {
    messages.value[assistantIdx].content = `网络错误: ${err.message}`;
    messages.value[assistantIdx].streaming = false;
  } finally {
    sending.value = false;
    scrollToBottom();
  }
}
</script>

<style scoped>
.chat-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 960px;
  height: 100%;
  min-height: 0;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-shrink: 0;
}

.page-heading {
  font-size: 24px;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.5px;
  color: var(--text-primary);
}

.page-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin: 4px 0 0;
}

.model-bar {
  flex-shrink: 0;
}

.model-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.model-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  flex-shrink: 0;
}

.messages-card {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.messages-container {
  height: 100%;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.empty-hint {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 14px;
}

.message-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.message-row.user {
  flex-direction: row-reverse;
}

.message-avatar {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: white;
  flex-shrink: 0;
}

.message-avatar.user {
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
}

.message-avatar.assistant {
  background: linear-gradient(135deg, #10b981, #34d399);
}

.message-bubble {
  max-width: 72%;
  padding: 10px 14px;
  border-radius: 14px;
  font-size: 14px;
  line-height: 1.6;
}

.message-bubble.user {
  background: rgba(99, 102, 241, 0.18);
  border: 1px solid rgba(99, 102, 241, 0.25);
  color: var(--text-primary);
  border-top-right-radius: 4px;
}

.message-bubble.assistant {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: var(--text-primary);
  border-top-left-radius: 4px;
}

.message-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}

.cursor {
  animation: blink 0.8s step-end infinite;
  color: var(--accent-cyan);
}

@keyframes blink {
  50% { opacity: 0; }
}

.input-card {
  flex-shrink: 0;
}

.input-row {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}
</style>
