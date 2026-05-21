# AI Gateway

轻量级企业 AI 透明代理网关。直连百炼 (DashScope) 或任意 OpenAI 兼容端点，无 LiteLLM 依赖。

## Architecture

```
Client → Fastify Backend → Auth → DLP Check → fastify-reply-from → Model API (DashScope)
                                        │
                                 MongoDB Audit Log
                                 Redis Rate Limit / API Key Store
                                 MCP Skill Registry
```

## Tech Stack

- **Backend**: Node.js + Fastify + `@fastify/reply-from` (透明代理)
- **Frontend**: Vue3 + Naive UI
- **Storage**: MongoDB + Redis
- **Model**: 直连 DashScope / 标准 OpenAI 接口，无需 LiteLLM

## Quick Start

```bash
# 1. Start infrastructure
docker compose up -d

# 2. Configure environment
cp .env.example .env
# Edit .env: MODEL_API_KEY, MODEL_UPSTREAM

# 3. Install & start backend
cd backend && npm install && npm run dev

# 4. Install & start frontend
cd frontend && npm install && npm run dev
```

## Project Structure

```
├── backend/
│   ├── src/
│   │   ├── plugins/       # Fastify plugins (auth, mongo, redis)
│   │   ├── routes/        # API routes (chat proxy, skills)
│   │   ├── services/      # Business logic (audit logger)
│   │   ├── middleware/    # DLP interceptor (Opossum circuit breaker)
│   │   └── app.js         # Entry point (reply-from registered here)
│   └── .env
├── frontend/
│   ├── src/
│   │   ├── api/           # Axios wrappers
│   │   ├── views/         # Dashboard (Skill CRUD)
│   │   └── App.vue
│   └── package.json
├── docker-compose.yml     # MongoDB + Redis only
└── spec.md                # Technical specification
```

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/chat/completions` | 透明代理 (Auth → DLP → `reply.from(upstream)`) |
| GET | `/api/skills` | 列出启用的 MCP Skills |
| POST | `/api/admin/skills` | 注册新 MCP Server (连通性探针) |
| PUT | `/api/admin/skills/:id` | 更新 Skill |
| DELETE | `/api/admin/skills/:id` | 删除 Skill |

## Development Phases

1. **Phase 1 — 基础设施**: Fastify + MongoDB + `@fastify/reply-from` 透明代理
2. **Phase 2 — 安全管控**: DLP 拦截器 (Opossum 熔断) + 角色鉴权
3. **Phase 3 — 管理后台**: Vue3 Skill CRUD + 异步审计日志
