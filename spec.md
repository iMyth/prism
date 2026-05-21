这是一份为你的企业内部 AI 统一网关设计的 MVP 技术规格说明书 (Spec)。你可以根据此结构初始化项目。
1. 系统概览
• 后端：Node.js + Fastify (高性能 Web 框架)
• 前端：Vue3 + Naive UI (简约管理后台)
• 数据存储：MongoDB (审计日志、Skill 配置) + Redis (速率限制、Token 统计)
• 核心引擎：LiteLLM Proxy (模型统一网关)
2. 目录结构设计 (推荐)
/ai-gateway-project
├── /backend
│   ├── /src
│   │   ├── /plugins       # Fastify 插件 (auth, mongo, redis)
│   │   ├── /routes        # API 路由 (/v1/chat, /skills, /admin)
│   │   ├── /services      # 业务逻辑 (dlp, mcp-client, logger)
│   │   ├── /middleware    # 安全拦截器 (dlp-interceptor, auth-guard)
│   │   └── app.js         # 入口配置
│   ├── .env               # 环境变量 (DLP_ENDPOINT, MONGO_URI)
│   └── package.json
├── /frontend
│   ├── /src
│   │   ├── /api           # axios 请求封装
│   │   ├── /components    # SkillCard, PermissionSelector
│   │   └── /views         # Dashboard.vue (技能列表)
│   └── package.json
└── README.md

3. 关键接口与功能 Spec
A. 后端核心路由 (Fastify)
• POST /v1/chat/completions: 对外统一接口。 • 执行顺序：Auth -> DLP Check (Sync) -> Audit Log (Async) -> LiteLLM Proxy。
• GET /api/skills: 获取当前启用的 Skills 列表。
• POST /api/admin/skills: 注册新的 MCP Server (触发连通性探针)。
B. DLP 拦截器 Spec
• 输入：req.body.messages
• 逻辑： • 检查 process.env.ENABLE_DLP。 • 封装 Opossum 熔断器，调用 http://qwen-dlp-service/check。 • 失败策略：任何超时或 API 错误直接 403 Forbidden。
• 审计：无论拦截与否，记录 timestamp, user, model, input_len, status 到 MongoDB。
C. Skill 管理 (MCP Registry)
• 存储格式 (MongoDB)： {   "name": "string",   "url": "string",    "status": "online/offline",   "roles": ["admin", "developer"],   "last_probed": "timestamp" }
4. 协作逻辑流程图
5. MVP 开发优先级 (Roadmap)
1. 阶段一：基础设施 • 初始化 Fastify + MongoDB 连接。 • 跑通 LiteLLM Proxy 的接口代理，实现 /v1/chat/completions 到外部模型的转发。
2. 阶段二：安全与管控 • 实现 DLP 同步拦截器 (引入 opossum 熔断)。 • 集成 accesscontrol 进行角色校验。
3. 阶段三：管理后台与审计 • 开发 Vue3 简约版管理列表，实现 Skills 的 CRUD。 • 完善 MongoDB 的 onResponse 异步审计日志。
给你的行动建议
在开始代码初始化前，请确认：
1. 环境变量文件 (.env) 是否已包含所有服务的访问地址？
2. DLP 服务 的 API 定义是否已定稿（传入 messages 数组还是整段文本）？
