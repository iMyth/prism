# Prism

Enterprise-grade AI transparent proxy gateway with dual-protocol output (OpenAI-compatible + Vercel AI SDK Data Stream Protocol).

## Features

- **Dual Protocol Support** — OpenAI-compatible API + Vercel AI SDK Data Stream (with client-side tool execution)
- **Tool System**
  - **Gateway Tools**: Server-side execution (MCP registry + OpenAPI auto-conversion)
  - **Client Tools**: Frontend-side execution (Data Stream protocol only)
- **Security Guardrails** — DLP interception, PII masking, rate limiting, circuit breaker
- **Observability** — Langfuse / OpenTelemetry integration
- **Access Control** — Fine-grained API Key scope management with per-key default tool activation
- **Audit Trail** — Full request tracing and invocation logging

## Architecture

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
│    │ (dual proto)│   │ (JSON-RPC)  │   │             │    │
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
   │   API    │  │ (audit)  │  │(rate lmt)│  │ (traces) │
   └──────────┘  └──────────┘  └──────────┘  └──────────┘
```

## Tech Stack

**Backend**
- Node.js + Fastify 5
- Vercel AI SDK 6 (`streamText` / `generateText`)
- MCP SDK (`@modelcontextprotocol/sdk`)
- OpenTelemetry + Langfuse
- MongoDB 7 + Redis 7

**Frontend**
- Vue 3 + Naive UI
- Vite

**Deployment**
- Docker Compose (MongoDB + Redis + Langfuse)

## Quick Start

```bash
# 1. Start infrastructure
docker compose up -d

# 2. Configure environment variables
cp backend/.env.example backend/.env
# Edit backend/.env: MODEL_API_KEY, MONGO_URI, REDIS_URL, etc.

# 3. Start backend
cd backend
npm install
npm run dev

# 4. Start frontend (in another terminal)
cd frontend
npm install
npm run dev
```

Visit http://localhost:5173 for the admin dashboard.

## Project Structure

```
├── backend/
│   ├── src/
│   │   ├── plugins/           # Fastify plugins
│   │   │   ├── auth.js        # API Key authentication
│   │   │   ├── rate-limiter.js
│   │   │   ├── circuit-breaker.js
│   │   │   ├── mongo.js       # MongoDB connection
│   │   │   └── redis.js
│   │   ├── routes/
│   │   │   ├── chat.ts        # Chat route (dual-protocol dispatch)
│   │   │   ├── chat/
│   │   │   │   ├── handlers.ts    # OpenAI SSE / Data Stream / Non-stream
│   │   │   │   ├── helpers.ts     # Tool conversion, message sanitization
│   │   │   │   └── sse-writers.ts # OpenAI SSE formatting
│   │   │   ├── mcp.js         # MCP JSON-RPC endpoint
│   │   │   ├── tools.ts       # OpenAPI import management
│   │   │   ├── keys.js        # API Key CRUD
│   │   │   └── skills.js      # Skill management
│   │   ├── services/
│   │   │   ├── tool-engine.ts     # OpenAPI → AI SDK Tools
│   │   │   ├── api-registry.js    # MCP registry
│   │   │   ├── audit-logger.js
│   │   │   └── token-stats.js
│   │   ├── middleware/
│   │   │   ├── dlp-interceptor.ts # DLP interceptor
│   │   │   └── pii-masker.js      # PII masking
│   │   ├── providers/
│   │   │   ├── dashscope.ts       # DashScope adapter
│   │   │   └── key-pool.ts        # API Key pool
│   │   └── observability/
│   │       └── langfuse.ts        # OpenTelemetry configuration
│   └── package.json
├── frontend/
│   └── src/
│       ├── views/dashboard/
│       │   ├── ApiKeysPage.vue    # API Key management
│       │   ├── ApisPage.vue       # API registration
│       │   └── ...
│       └── api/index.js
└── docker-compose.yml
```

## API Endpoints

### Chat Completions

```
POST /v1/chat/completions
```

**Dual Protocol Support**:

| Protocol | Trigger | Supported Tool Types |
|----------|---------|---------------------|
| OpenAI SSE | Default | Gateway Tools |
| AI SDK Data Stream | `?stream_protocol=data-stream` | Gateway + Client Tools |

**Example Request (OpenAI Protocol)**:

```bash
curl http://localhost:5000/v1/chat/completions \
  -H "Authorization: Bearer sk-xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen-plus",
    "messages": [{"role": "user", "content": "Look up user 123"}],
    "gateway_tools": ["*"]
  }'
```

**Example Request (Data Stream Protocol, with client-side tools)**:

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
      description: 'Display user profile card',
      parameters: z.object({ userId: z.string() }),
      execute: async ({ userId }) => {
        return await fetchUser(userId);
      }
    }
  }
});
```

### Tool Management

#### Gateway Tools (Server-side Execution)

```bash
# Register an MCP service
POST /api/admin/mcp/register
{
  "name": "user-service",
  "endpoint": "http://localhost:8080/mcp",
  "scopes": ["read", "write"]
}

# Import an OpenAPI spec
POST /api/admin/tools/import
{
  "name": "legacy-api",
  "specUrl": "https://api.example.com/openapi.json"
}

# List all Gateway Tools
GET /api/admin/tools
```

#### Client Tools (Frontend-side Execution)

Only available under the Data Stream protocol. Define via the `tools` field in the Chat request body.

### API Key Management

```bash
# Create an API Key
POST /api/admin/keys
{
  "name": "Production App",
  "scopes": {
    "apis": ["user-service", "legacy-api"],  // or ["*"]
    "llm_proxy": true,
    "admin": false
  },
  "default_tools": ["user-service.getUser"],
  "expiresInDays": 30
}

# Update an API Key (name and default_tools only)
PATCH /api/admin/keys/:id
{
  "name": "Production App v2",
  "default_tools": ["*"]
}

# List API Keys
GET /api/admin/keys

# Revoke an API Key
DELETE /api/admin/keys/:id
```

**API Key Scopes**:
- `scopes.apis` — Accessible Gateway Tools (`["*"]` for all)
- `scopes.llm_proxy` — Whether the key can call Chat endpoints
- `scopes.admin` — Whether the key has admin privileges
- `default_tools` — Tools activated by default in Chat requests

### MCP JSON-RPC

```bash
# List MCP tools
POST /api/mcp/rpc
{
  "jsonrpc": "2.0",
  "method": "tools/list",
  "id": 1
}

# Call an MCP tool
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

### Other Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/audit` | Query audit logs |
| GET | `/api/admin/stats` | Usage statistics |
| GET | `/api/admin/health` | Health check |

## Security

### Authentication & Authorization

- **API Key Auth** — All requests require `Authorization: Bearer sk-xxx`
- **Scope Control** — API Keys are bound to specific API access lists and permissions
- **Rate Limiting** — Redis-backed request frequency control
- **Circuit Breaker** — Automatic degradation when upstream services are unhealthy

### Data Protection

- **DLP Interception** — Detect and block sensitive data leakage (multi-tier rules)
- **PII Masking** — Automatic masking of personally identifiable information
- **Request Size Limit** — 1MB default payload size limit

### Audit & Tracing

- **Full Logging** — Record all Chat requests, tool invocations, API Key operations
- **OpenTelemetry** — Distributed tracing and performance monitoring
- **Langfuse Integration** — LLM call visualization and analysis

## Configuration

### Environment Variables

```bash
# Model API
MODEL_API_KEY=sk-xxx
MODEL_NAME=qwen-plus
MODEL_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

# Database
MONGO_URI=mongodb://admin:password@localhost:27017
MONGO_DB=prism
REDIS_URL=redis://localhost:6379

# Langfuse (optional)
ENABLE_LANGFUSE=true
LANGFUSE_BASE_URL=http://localhost:3000
LANGFUSE_PUBLIC_KEY=pk-xxx
LANGFUSE_SECRET_KEY=sk-xxx

# Admin Dashboard
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me

# Security
API_KEY_SALT=your-random-salt
JWT_SECRET=your-jwt-secret

# DLP (optional)
DLP_ENABLED=true
DLP_TIER1_ENABLED=true
DLP_TIER2_ENABLED=true
```

### Docker Compose

`docker-compose.yml` includes three services:

- **MongoDB 7** — Audit logs, API Key storage
- **Redis 7** — Rate limiting, session cache
- **Langfuse** — LLM observability platform

Sensitive config is injected via environment variables. Defaults are for development only.

## Development

### Adding a New Gateway Tool

1. **MCP Service**:
   ```bash
   POST /api/admin/mcp/register
   {
     "name": "new-service",
     "endpoint": "http://localhost:9000/mcp"
   }
   ```

2. **OpenAPI Spec**:
   ```bash
   POST /api/admin/tools/import
   {
     "name": "legacy-api",
     "specUrl": "https://api.example.com/openapi.json"
   }
   ```

Tools are automatically converted to AI SDK ToolSet and can be invoked via `gateway_tools` in Chat requests.

### Custom DLP Rules

Edit `backend/src/middleware/dlp-interceptor.ts` to add new regex patterns or integrate an external DLP service.

### Extending Observability

Langfuse is built-in. Visit http://localhost:3000 to view:
- LLM call traces
- Token usage statistics
- Tool invocation chains
- Latency and error analysis

## FAQ

**Q: Why aren't tools being called in Chat requests?**
A: Check that `gateway_tools` is configured correctly. It defaults to an empty array (no tools activated).

**Q: Client-side tools aren't working?**
A: Make sure you're using the Data Stream protocol (`?stream_protocol=data-stream`). The OpenAI protocol does not support Client Tools.

**Q: API Key permissions didn't change after editing?**
A: Only `name` and `default_tools` can be edited. To change `scopes`, revoke the key and create a new one.

**Q: No data in Langfuse?**
A: Verify `ENABLE_LANGFUSE=true` is set and the Langfuse service is running (`docker compose ps`).

## License

MIT
