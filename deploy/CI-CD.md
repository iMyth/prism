# CI/CD 部署指南

本文档描述 AI Gateway 前后端的持续集成与持续部署流程。

## 目录结构

```
deploy/
├── sit/                         # SIT 环境
│   ├── .env                     # 环境变量
│   └── docker-compose.yml       # 单节点编排（含基础设施）
├── production/                  # 生产环境
│   ├── .env                     # 环境变量
│   └── docker-compose.yml       # 生产编排（多副本、资源限制）
├── Jenkinsfile                  # 统一 Pipeline（前后端合并构建）
└── CI-CD.md                     # 本文档

# 根目录
Dockerfile                       # 统一镜像（前端 dist + 后端 node）
.dockerignore
```

### 构建策略

前端 `vite build` 产出的 `dist/` 是纯静态文件，直接打入后端镜像的 `public/` 目录，由 Fastify 通过 `@fastify/static` 提供服务。

**一个镜像 = 一个容器 = 完整应用**：

```
┌────────────────────────────────┐
│        ai-gateway:tag          │
│                                │
│  node dist/boot.js             │
│    ├─ /api/*  → Fastify 路由   │
│    ├─ /v1/*   → Chat/LLM 代理  │
│    └─ /*      → public/静态文件 │
│               (SPA fallback)   │
└────────────────────────────────┘
```

## 架构概览

```
                        ┌──────────────┐
                        │   Jenkins    │
                        └──────┬───────┘
                               │ (参数: DEPLOY_ENV)
               ┌───────────────┼───────────────┐
               ▼                               ▼
      Jenkinsfile.backend             Jenkinsfile.frontend
               │                               │
               ▼                               ▼
     docker build backend/           docker build frontend/
               │                               │
               ▼                               ▼
     push → registry                 push → registry
               │                               │
               ▼                               ▼
     deploy → target host            deploy → target host
     (--env-file sit.env)            (-e BACKEND_URL=xxx)
```

## 环境说明

| 环境 | 用途 | 分支策略 | DLP 模式 | 特有配置 |
|------|------|----------|----------|----------|
| SIT | 集成测试、联调 | develop / feature | fail-open | 含 Mongo/Redis 基础设施 |
| Production | 正式服务 | main / release tag | fail-closed | 多副本、资源限制、外接数据库 |

新增环境只需复制目录并修改配置：

```bash
cp -r deploy/sit deploy/uat
# 编辑 deploy/uat/.env 和 docker-compose.yml
# 在 Jenkinsfile 的 choices 中添加 'uat'
```

## 前置条件

### 目标服务器

1. 安装 Docker 20.10+
2. 创建 Docker network：
   ```bash
   docker network create ai-gateway
   ```
3. 创建配置目录：
   ```bash
   mkdir -p /opt/ai-gateway
   ```
4. 确保 MongoDB 和 Redis 可从容器内访问

### Jenkins 环境

- Jenkins 2.400+
- 插件：Docker Pipeline, SSH Agent, Credentials Binding
- Docker 已安装在 Jenkins agent 节点

## Jenkins Credentials 配置

在 Jenkins → Manage Jenkins → Credentials 中创建以下条目：

| Credential ID | 类型 | 说明 |
|---------------|------|------|
| `docker-registry-url` | Secret text | 镜像仓库地址，如 `registry.twyfordtile.com` |
| `docker-registry-creds` | Username/Password | 镜像仓库登录凭据 |
| `deploy-host-sit` | Secret text | SIT 部署主机 IP |
| `deploy-host-production` | Secret text | 生产部署主机 IP |
| `deploy-ssh-key-sit` | SSH Username with private key | SIT 部署 SSH 密钥 |
| `deploy-ssh-key-production` | SSH Username with private key | 生产部署 SSH 密钥 |

## Pipeline 创建

1. Jenkins → New Item → Pipeline
2. 名称：`ai-gateway`
3. Pipeline → Definition：Pipeline script from SCM
4. SCM：Git → 填入仓库地址
5. Script Path：`deploy/Jenkinsfile`
6. 构建时选择参数 `DEPLOY_ENV`（sit / production）

## 构建流程

```
Checkout → Build Unified Image → Push → Deploy (docker compose) → Health Check
```

1. **Build**：三阶段 Docker 构建（frontend vite build → backend tsc → production image）
2. **Push**：推送到内部 registry，tag 格式 `{BUILD_NUMBER}-{git_hash}` + `{env}-latest`
3. **Deploy**：SCP env + compose 到目标机器 → `docker compose up -d`
4. **Health Check**：`GET /api/health` 验证 MongoDB/Redis 连通性 + 前端可访问

## 镜像 Tag 策略

| Tag | 说明 | 示例 |
|-----|------|------|
| `{build}-{hash}` | 精确版本，用于回滚 | `42-a3f2c1b` |
| `{env}-latest` | 当前环境最新版本 | `sit-latest` |

## 手动部署（Docker Compose）

每个环境目录都是自包含的，可直接用 compose 启动：

```bash
# SIT — 包含 Mongo/Redis，一键启动全部
cd deploy/sit
docker compose up -d

# Production — 仅应用，需外部 Mongo/Redis
cd deploy/production
IMAGE_TAG=42-a3f2c1b docker compose up -d
```

### 本地构建并运行

```bash
# 从项目根目录构建统一镜像
docker build -t ai-gateway:dev .

# 运行（连接本地 Mongo/Redis）
docker run -d -p 3000:3000 --env-file backend/.env ai-gateway:dev
```

访问 `http://localhost:3000` 即可看到前端 + API 全部工作。

## 回滚

```bash
# 查看历史镜像
docker images | grep ai-gateway

# 回滚到指定版本
docker stop ai-gateway-backend && docker rm ai-gateway-backend
docker run -d \
  --name ai-gateway-backend \
  --restart unless-stopped \
  --network ai-gateway \
  -p 3000:3000 \
  --env-file /opt/ai-gateway/.env.backend \
  registry.twyfordtile.com/ai-gateway/backend:38-b7e4a2f
```

## 环境变量说明

### 后端关键配置

| 变量 | 说明 | SIT 推荐 | Production 推荐 |
|------|------|----------|-----------------|
| `LOG_LEVEL` | 日志级别 | `debug` | `warn` |
| `DLP_FAIL_MODE` | DLP 不可用时行为 | `open`（放行） | `closed`（拦截） |
| `DLP_TIER2_MODEL` | 语义审核模型 | `qwen-turbo` | `qwen-plus` |
| `MODEL_API_KEYS` | 多 key 负载均衡 | 1 个 key | 3+ 个 key |
| `MONGO_URI` | MongoDB 连接 | 单节点 | 副本集 |

### 前端配置

| 变量 | 说明 |
|------|------|
| `BACKEND_URL` | 后端内网地址（nginx 反代目标） |

### 环境特有文件

| 文件 | SIT | Production | 说明 |
|------|-----|-----------|------|
| `.env` | ✅ | ✅ | 环境变量 |
| `docker-compose.yml` | ✅ | ✅ | 编排配置（差异大） |

生产环境如需 CDN / 反向代理 / SSL，在容器前面放 Nginx 或云 LB，应用容器本身只暴露 3000 端口。

## 网络拓扑

```
Internet / Intranet
    │
    ▼ (port 3000, or behind LB/CDN on 80/443)
┌────────────────────────────────┐
│     ai-gateway container       │
│                                │
│  Fastify (node:3000)           │
│    ├─ /api/*   → 业务路由       │
│    ├─ /v1/*    → LLM 代理       │
│    └─ /*       → 静态文件        │
│                (SPA fallback)  │
└────────────────┬───────────────┘
                 │
    ┌────────────┼────────────┐
    ▼            ▼            ▼
  MongoDB     Redis       DashScope
```

如果生产需要 SSL/CDN，在容器前放一层：
- 云 LB（阿里 SLB / AWS ALB）
- 或独立 Nginx 做 SSL 终止 + CDN 回源

## 监控与告警

部署后建议检查：

1. **Health endpoint**：`GET /api/health` 返回所有 checks 为 `ok`
2. **Langfuse**：访问 Langfuse UI 确认 trace 数据正常流入
3. **日志**：`docker logs ai-gateway-backend --tail 50` 确认无错误
4. **DLP**：发送测试敏感信息确认拦截正常

## 常见问题

**Q: 构建失败 `pnpm install` 超时？**
A: Jenkins agent 配置 npm 镜像：在 Dockerfile 的 install 前加 `RUN pnpm config set registry https://registry.npmmirror.com`

**Q: 前端部署后 API 请求 502？**
A: 确认容器的 `public/` 目录存在 `index.html`，检查 `docker logs ai-gateway` 看是否有 static plugin 加载日志

**Q: 后端 Health Check 失败？**
A: 检查 MongoDB 和 Redis 是否可达，确认 env 文件中的连接字符串正确

**Q: 如何新增环境（如 UAT）？**
A: 复制整个目录 `cp -r deploy/sit deploy/uat`，修改 `.env` 和 `docker-compose.yml`，然后在 `deploy/Jenkinsfile` 的 `choices` 中添加 `'uat'`。
