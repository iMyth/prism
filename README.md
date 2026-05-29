# AI Gateway

企业级 AI 透明代理网关，支持双协议输出（OpenAI 兼容 + Vercel AI SDK Data Stream）。

## 核心特性

- **双协议支持**：OpenAI 兼容接口 + Vercel AI SDK Data Stream（支持前端工具）
- **工具系统**：
  - Gateway Tools：服务端执行（MCP 注册 + OpenAPI 自动转换）
  - Client Tools：前端执行（仅限 Data Stream 协议）
- **安全防护**：DLP 拦截、PII 脱敏、速率限制、熔断器
- **可观测性**：Langfuse/OpenTelemetry 集成
- **访问控制**：API Key 作用域管理、工具默认激活配置
- **审计日志**：完整的请求追踪和调用记录

## 架构

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Request                        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Fastify Backend (5000)                     │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Auth → Rate Limit → DLP Check → PII Mask → Route     │  │
│  └──────────────────────────────────────────────────────┘  │
│                              │                              │
│           ┌──────────────────┼──────────────────┐          │
│           ▼                  ▼                  ▼          │
│    ┌─────────────┐   ┌─────────────┐   ┌─────────────┐    │
│    │  Chat Route │   │  MCP Route  │   │  Skills API │    │
│    │  (双协议)    │   │  (JSON-RPC) │   │             │    │
│    └──────┬──────┘   └──────┬──────┘   └─────────────┘    │
│           │                 │                              │
│           ▼                 ▼                              │
│    ┌─────────────────────────────────────────────┐         │
│    │         Vercel AI SDK (streamText)           │         │
│    │  - Gateway Tools (MCP + OpenAPI → AI SDK)    │         │
│    │  - Client Tools (Data Stream only)           │         │
│    └─────────────────────────────────────────────┘         │
└─────────────────────────────────────────────────────────────┘
         │              │              │              │
         ▼              ▼              ▼              ▼
   ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
   │ DashScope│  │ MongoDB  │  │  Redis   │  │ Langfuse │
   │   API    │  │  (审计)   │  │ (限流)   │  │ (追踪)   │
   └──────────┘  └──────────┘  └──────────┘  └──────────┘
```

## 技术栈

**Backend**
- Node.js + Fastify 5
- Vercel AI SDK 6 (`streamText` / `generateText`)
- MCP SDK (`@modelcontextprotocol/sdk`)
- OpenTelemetry + Langfuse
- MongoDB 7 + Redis 7

**Frontend**
- Vue 3 + Naive UI
- Vite

**部署**
- Docker Compose (MongoDB + Redis + Langfuse)

## 快速开始

```bash
# 1. 启动基础设施
docker compose up -d

# 2. 配置环境变量
cp backend/.env.example backend/.env
# 编辑 backend/.env: MODEL_API_KEY, MONGO_URI, REDIS_URL 等

# 3. 启动后端
cd backend
npm install
npm run dev

# 4. 启动前端（另一个终端）
cd frontend
npm install
npm run dev
```

访问 http://localhost:5173 查看管理界面。

## 项目结构

```
├── backend/
│   ├── src/
│   │   ├── plugins/           # Fastify 插件
│   │   │   ├── auth.js        # API Key 认证
│   │   │   ├── rate-limiter.js
│   │   │   ├── circuit-breaker.js
│   │   │   ├── mongo.js       # MongoDB 连接
│   │   │   └── redis.js
│   │   ├── routes/
│   │   │   ├── chat.ts        # Chat 路由（双协议分发）
│   │   │   ├── chat/
│   │   │   │   ├── handlers.ts    # OpenAI SSE / Data Stream / Non-stream
│   │   │   │   ├── helpers.ts     # 工具转换、消息清洗
│   │   │   │   └── sse-writers.ts # OpenAI SSE 格式化
│   │   │   ├── mcp.js         # MCP JSON-RPC 端点
│   │   │   ├── tools.ts       # OpenAPI 导入管理
│   │   │   ├── keys.js        # API Key CRUD
│   │   │   └── skills.js      # Skill 管理
│   │   ├── services/
│   │   │   ├── tool-engine.ts     # OpenAPI → AI SDK Tools
│   │   │   ├── api-registry.js    # MCP 注册表
│   │   │   ├── audit-logger.js
│   │   │   └── token-stats.js
│   │   ├── middleware/
│   │   │   ├── dlp-interceptor.ts # DLP 拦截器
│   │   │   └── pii-masker.js      # PII 脱敏
│   │   ├── providers/
│   │   │   ├── dashscope.ts       # DashScope 适配器
│   │   │   └── key-pool.ts        # API Key 池
│   │   └── observability/
│   │       └── langfuse.ts        # OpenTelemetry 配置
│   └── package.json
├── frontend/
│   └── src/
│       ├── views/dashboard/
│       │   ├── ApiKeysPage.vue    # API Key 管理（含详情预览、编辑）
│       │   ├── ApisPage.vue       # API 注册
│       │   └── ...
│       └── api/index.js
└── docker-compose.yml
```

## API 端点

### Chat Completions

```
POST /v1/chat/completions
```

**双协议支持**：

| 协议 | 触发方式 | 支持的工具类型 |
|------|---------|--------------|
| OpenAI SSE | 默认 | Gateway Tools |
| AI SDK Data Stream | `?stream_protocol=data-stream` | Gateway + Client Tools |

**请求示例（OpenAI 协议）**：

```bash
curl http://localhost:5000/v1/chat/completions \
  -H "Authorization: Bearer sk-xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen-plus",
    "messages": [{"role": "user", "content": "查询用户 123 的信息"}],
    "gateway_tools": ["*"]
  }'
```

**请求示例（Data Stream 协议，支持前端工具）**：

```typescript
import { useChat } from '@ai-sdk/react';

const { messages, input, handleSubmit } = useChat({
  api: 'http://localhost:5000/v1/chat/completions?stream_protocol=data-stream',
  body: {
    model: 'qwen-plus',
    gateway_tools: ['*']
  },
  tools: {
    showUserCard: {
      description: '显示用户卡片',
      parameters: z.object({ userId: z.string() }),
      execute: async ({ userId }) => {
        return await fetchUser(userId);
      }
    }
  }
});
```

### 工具管理

#### Gateway Tools（服务端执行）

```bash
# 注册 MCP 服务
POST /api/admin/mcp/register
{
  "name": "user-service",
  "endpoint": "http://localhost:8080/mcp",
  "scopes": ["read", "write"]
}

# 导入 OpenAPI 规范
POST /api/admin/tools/import
{
  "name": "legacy-api",
  "specUrl": "https://api.example.com/openapi.json"
}

# 列出所有 Gateway Tools
GET /api/admin/tools
```

#### Client Tools（前端执行）

仅在 Data Stream 协议下可用，通过 `tools` 字段在 Chat 请求中定义。

### API Key 管理

```bash
# 创建 API Key
POST /api/admin/keys
{
  "name": "Production App",
  "scopes": {
    "apis": ["user-service", "legacy-api"],  // 或 ["*"]
    "llm_proxy": true,
    "admin": false
  },
  "default_tools": ["user-service.getUser"],  // 默认激活的工具
  "expiresInDays": 30
}

# 编辑 API Key（仅 name 和 default_tools）
PATCH /api/admin/keys/:id
{
  "name": "Production App v2",
  "default_tools": ["*"]  // 激活所有可访问的工具
}

# 列出 API Keys
GET /api/admin/keys

# 撤销 API Key
DELETE /api/admin/keys/:id
```

**API Key 作用域**：
- `scopes.apis`：可访问的 Gateway Tools（`["*"]` 表示全部）
- `scopes.llm_proxy`：是否允许调用 Chat 接口
- `scopes.admin`：是否拥有管理员权限
- `default_tools`：Chat 请求时默认激活的工具列表

### MCP JSON-RPC

```bash
# 列出 MCP 工具
POST /api/mcp/rpc
{
  "jsonrpc": "2.0",
  "method": "tools/list",
  "id": 1
}

# 调用 MCP 工具
POST /api/mcp/rpc
{
  "jsonrpc": "2.0",
  "method": "tools/call",
  "params": {
    "name": "user-service.getUser",
    "arguments": { "userId": "123" }
  },
  "id": 2
}
```

### 其他接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/admin/audit` | 审计日志查询 |
| GET | `/api/admin/stats` | 使用统计 |
| GET | `/api/admin/health` | 健康检查 |

## 安全特性

### 认证与授权

- **API Key 认证**：所有请求需携带 `Authorization: Bearer sk-xxx`
- **作用域控制**：API Key 绑定可访问的 API 列表和权限
- **速率限制**：基于 Redis 的请求频率控制
- **熔断器**：上游服务故障时自动降级

### 数据防护

- **DLP 拦截**：检测并阻止敏感信息泄露（支持多级规则）
- **PII 脱敏**：自动掩码个人身份信息
- **请求体限制**：默认 1MB 大小限制

### 审计与追踪

- **完整日志**：记录所有 Chat 请求、工具调用、API Key 操作
- **OpenTelemetry**：分布式追踪和性能监控
- **Langfuse 集成**：LLM 调用可视化分析

## 配置

### 环境变量

```bash
# 模型 API
MODEL_API_KEY=sk-xxx
MODEL_NAME=qwen-plus
MODEL_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

# 数据库
MONGO_URI=mongodb://admin:password@localhost:27017
MONGO_DB=ai_gateway
REDIS_URL=redis://localhost:6379

# Langfuse（可选）
ENABLE_LANGFUSE=true
LANGFUSE_BASE_URL=http://localhost:3000
LANGFUSE_PUBLIC_KEY=pk-xxx
LANGFUSE_SECRET_KEY=sk-xxx

# 管理界面
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me

# 安全
API_KEY_SALT=your-random-salt
JWT_SECRET=your-jwt-secret

# DLP（可选）
DLP_ENABLED=true
DLP_TIER1_ENABLED=true
DLP_TIER2_ENABLED=true
```

### Docker Compose 配置

`docker-compose.yml` 包含三个服务：

- **MongoDB 7**：审计日志、API Key 存储
- **Redis 7**：速率限制、会话缓存
- **Langfuse**：LLM 可观测性平台

敏感配置通过环境变量注入，默认值仅用于开发环境。

## 开发指南

### 添加新的 Gateway Tool

1. **MCP 服务**：
   ```bash
   POST /api/admin/mcp/register
   {
     "name": "new-service",
     "endpoint": "http://localhost:9000/mcp"
   }
   ```

2. **OpenAPI 规范**：
   ```bash
   POST /api/admin/tools/import
   {
     "name": "legacy-api",
     "specUrl": "https://api.example.com/openapi.json"
   }
   ```

工具会自动转换为 AI SDK ToolSet，可在 Chat 请求中通过 `gateway_tools` 调用。

### 自定义 DLP 规则

编辑 `backend/src/middleware/dlp-interceptor.ts`，添加新的正则规则或调用外部 DLP 服务。

### 扩展可观测性

Langfuse 已集成，访问 http://localhost:3000 查看：
- LLM 调用追踪
- Token 使用统计
- 工具调用链路
- 延迟和错误分析

## 常见问题

**Q: 为什么 Chat 请求没有调用工具？**
A: 检查 `gateway_tools` 字段是否正确配置，默认为空数组（不激活任何工具）。

**Q: 前端工具不生效？**
A: 确保使用 Data Stream 协议（`?stream_protocol=data-stream`），OpenAI 协议不支持 Client Tools。

**Q: API Key 编辑后权限没变？**
A: 只能编辑 `name` 和 `default_tools`，修改 `scopes` 需要撤销并重新创建 Key。

**Q: Langfuse 没有数据？**
A: 检查 `ENABLE_LANGFUSE=true` 和 Langfuse 服务是否正常运行（`docker compose ps`）。

## License

MIT
