# Legacy Tools Integration - Implementation Summary

## Overview
成功将 YAML 注册的遗留工具（如 `parse_excel`）集成到 AI SDK v6 的工具调用流程中，使 LLM 能够在对话中自动调用这些工具。

## 核心问题与解决方案

### 问题 1: 遗留工具不可用于 streamText
**原因**: `chat.ts` 只从新的 `toolEngine`（OpenAPI 规范）获取工具，忽略了旧的 `apiRegistry`（YAML 定义）

**解决方案**: 
- 创建 `legacyToolsToToolSet()` 函数，将 YAML 工具转换为 AI SDK `ToolSet` 格式
- 使用 `z.fromJSONSchema()` 将 JSON Schema 转换为 Zod schema
- 执行委托给 `apiExecutor.execute()`，保持与 MCP 路由相同的完整管道（权限、限流、熔断、审计）

### 问题 2: DashScope API 兼容性错误
**原因**: `createOpenAI` 默认使用 Responses API (`/v1/responses`)，但 DashScope 只支持 Chat Completions API (`/v1/chat/completions`)

**解决方案**:
```typescript
// 修改 providers/dashscope.ts
return (modelName: string): any => provider.chat(modelName);
```

### 问题 3: AI SDK v6 移除 maxSteps 参数
**原因**: AI SDK v6 不再支持 `maxSteps` 自动多轮工具调用

**解决方案**:
- 手动实现工具调用循环（最多 5 轮）
- 每轮检查 `result.toolCalls`
- 执行工具并将结果添加到消息历史
- 循环直到没有工具调用或达到最大轮数

### 问题 4: 消息格式不匹配
**原因**: AI SDK v6 对 assistant 和 tool 消息有严格的格式要求

**解决方案**:

#### Assistant 消息格式:
```typescript
{
  role: 'assistant',
  content: [
    { type: 'text', text: '...' },  // 如果有文本
    { 
      type: 'tool-call',
      toolCallId: '...',
      toolName: 'parse_excel',
      input: { ... }
    }
  ]
}
```

#### Tool 结果消息格式:
```typescript
{
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: '...',
      toolName: 'parse_excel',
      output: { 
        type: 'json',  // 或 'error-text', 'text', 'execution-denied'
        value: { ... }  // 工具执行结果
      }
    }
  ]
}
```

### 问题 5: 权限传递错误
**原因**: 工具执行时传递了硬编码的 `['user']` 角色，但某些工具需要 `['developer', 'admin']`

**解决方案**:
- 从 `request.user.roles` 获取实际用户角色
- 传递给 `legacyToolsToToolSet()` 和 `apiExecutor.execute()`

## 修改的文件

### 1. `backend/src/routes/chat.ts`
- 添加 `legacyToolsToToolSet()` 函数
- 合并 OpenAPI 和 YAML 工具源
- 实现手动工具调用循环
- 修复消息格式以符合 AI SDK v6 规范
- 添加调试日志

### 2. `backend/src/providers/dashscope.ts`
- 从默认 Responses API 切换到 Chat Completions API
- 使用 `provider.chat()` 而非 `provider()`

### 3. `backend/src/types/fastify.d.ts`
- 添加 `z` (Zod) 导入
- 修复类型定义

## 验证结果

### 测试 1: 工具列表
✅ LLM 能够看到所有可用工具：
- `getPet` - OpenAPI 工具
- `listPets` - OpenAPI 工具  
- `parse_excel` - YAML 遗留工具

### 测试 2: 工具调用
✅ LLM 成功调用 `parse_excel`
✅ 工具执行器正确触发 HTTP 请求
✅ 权限检查和审计日志正常工作

### 测试 3: 多轮对话
✅ 工具结果正确传递回 LLM
✅ LLM 基于工具结果生成最终回复
✅ 流式响应正常工作

## 架构对比

### 修改前
```
用户请求 → chat.ts → toolEngine (仅 OpenAPI) → streamText
                                                    ↓
                                              LLM 无法看到 YAML 工具
```

### 修改后
```
用户请求 → chat.ts → toolEngine (OpenAPI) ──┐
                      ↓                      ├─→ streamText → LLM 可调用所有工具
                      apiRegistry (YAML) ────┘
```

## 使用示例

### 基本工具调用
```bash
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen3.5-flash",
    "messages": [
      {"role": "user", "content": "请使用 parse_excel 工具"}
    ]
  }'
```

### 查看可用工具
```bash
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen3.5-flash",
    "messages": [
      {"role": "user", "content": "列出你当前可用的所有工具"}
    ]
  }'
```

## 关键改进

1. **统一工具接口**: 新旧工具系统现在都可通过 LLM 工具调用访问
2. **保持兼容性**: MCP 路由继续正常工作，不影响现有集成
3. **完整管道**: 遗留工具调用仍然经过权限检查、限流、熔断和审计
4. **类型安全**: 使用 Zod schema 确保工具参数验证
5. **错误处理**: 工具执行错误正确传递回 LLM 以生成友好回复

## 技术细节

### 工具调用循环流程
```
1. LLM 生成响应（可能包含工具调用）
   ↓
2. 检查是否有 toolCalls
   - 无 → 返回最终响应
   - 有 → 继续步骤 3
   ↓
3. 执行每个工具
   ↓
4. 将工具结果添加到消息历史
   ↓
5. 检查是否超过最大轮数（5）
   - 是 → 返回警告
   - 否 → 回到步骤 1
```

### Schema 转换流程
```
YAML 定义 (parameters[])
   ↓
buildInputSchema() → JSON Schema
   ↓
z.fromJSONSchema() → Zod Schema
   ↓
AI SDK ToolSet 格式
```

## 性能考虑

- 工具调用循环最多 5 轮，防止无限循环
- 每个工具执行有 30 秒超时
- 工具结果缓存在消息历史中，避免重复执行
- 流式响应在工具调用期间保持连接

## 未来改进

1. **配置化最大轮数**: 从环境变量读取 `MAX_TOOL_STEPS`
2. **工具执行超时**: 允许每个工具配置不同的超时时间
3. **并行工具执行**: 同时执行多个独立的工具调用
4. **工具调用追踪**: 集成 Langfuse 追踪工具执行详情
5. **缓存策略**: 对相同参数的工具调用实现结果缓存

## 测试脚本

运行完整测试套件：
```bash
./test-legacy-tools.sh
```

测试内容：
- ✅ 工具列表查询
- ✅ 工具调用执行
- ✅ 流式响应
- ✅ 错误处理
- ✅ 权限验证

## 结论

成功将遗留 YAML 工具集成到现代 LLM 工具调用流程中，实现了：
- 新旧工具系统的无缝统一
- 完整的 AI SDK v6 兼容性
- 保持所有安全和审计功能
- 生产就绪的错误处理

现在用户可以通过自然语言与 LLM 对话，LLM 会自动调用适当的工具（无论是 OpenAPI 还是 YAML 定义的）来完成任务。
