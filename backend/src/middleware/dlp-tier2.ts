/**
 * DLP Tier 2 — Semantic LLM probe using DashScope external model.
 *
 * Sends the user prompt to DashScope (default: qwen-turbo) for semantic
 * analysis. The model returns structured JSON indicating whether the
 * content is safe and, if not, the reason.
 *
 * This catches context-dependent sensitive content that regex can't:
 * - "My salary is 35k per month" (regex won't flag "35k")
 * - "The CEO's email is ceo@company.com" (context-dependent)
 * - Internal business discussions about unreleased products
 */
import { generateText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';

export interface Tier2Result {
  safe: boolean;
  reason?: string;
  riskCategories?: string[];
}

const DLP_SYSTEM_PROMPT = `你是一个数据安全审核助手。你的任务是判断用户消息中是否包含敏感信息。

需要拦截的敏感信息类型：
- 财务数据：销售额、利润、营收、成本等具体金额
- 个人信息：身份证号、手机号、银行卡号
- 内部信息：内网 IP、内部系统 URL、员工工号
- 产品编号：包含具体金额的内部编号
- 商业机密：未公开的合同、招标信息
- 薪资信息：工资、奖金、期权等

判断标准：
- 包含具体金额的销售/财务数据 → 不安全
- 包含完整的个人身份信息 → 不安全
- 包含内部产品编号和对应金额 → 不安全
- 包含薪资、薪酬信息 → 不安全
- 普通技术讨论、一般业务描述 → 安全

你必须且只能返回 JSON 格式，不要任何其他文字：
安全: {"safe": true}
不安全: {"safe": false, "reason": "简要说明原因", "riskCategories": ["类别1"]}`;

export class DlpTier2 {
  private model: ReturnType<ReturnType<typeof createOpenAI>>;

  /**
   * @param endpoint - OpenAI-compatible endpoint URL (default: DashScope)
   * @param modelName - Model name served by the endpoint (default: qwen3.5-plus)
   * @param apiKey - API key (defaults to MODEL_API_KEY env for DashScope)
   */
  constructor(
    endpoint: string = process.env.DLP_TIER2_ENDPOINT || 'http://localhost:8000/v1',
    modelName: string = process.env.DLP_TIER2_MODEL || 'qwen-dlp',
    apiKey: string = process.env.MODEL_API_KEY || 'not-needed',
  ) {
    const provider = createOpenAI({
      baseURL: endpoint,
      apiKey,
    });
    // Use .chat() for Chat Completions API — DashScope doesn't support Responses API
    this.model = provider.chat(modelName) as any;
  }

  /**
   * Analyze text for semantic sensitive content.
   * Target latency: <80ms (GPU) / <500ms (CPU) for 200-token prompts.
   */
  async analyze(text: string): Promise<Tier2Result> {
    try {
      const { text: responseText } = await generateText({
        model: this.model,
        system: DLP_SYSTEM_PROMPT,
        prompt: text,
        temperature: 0,
        maxOutputTokens: 200,
      });

      // Parse JSON response from model
      try {
        const parsed = JSON.parse(responseText);
        return {
          safe: parsed.safe === true,
          reason: parsed.reason,
          riskCategories: parsed.riskCategories,
        };
      } catch {
        // If parsing fails, check fail mode
        const failMode = process.env.DLP_FAIL_MODE || 'open';
        if (failMode === 'closed') {
          return { safe: false, reason: `Tier 2 response parse failed: ${responseText.slice(0, 100)}` };
        }
        return { safe: true, reason: 'Tier 2 解析失败，已放行' };
      }
    } catch (err: any) {
      // On failure, check fail mode
      const failMode = process.env.DLP_FAIL_MODE || 'open';
      if (failMode === 'closed') {
        return { safe: false, reason: `Tier 2 unavailable: ${err.message}` };
      }
      return { safe: true, reason: `Tier 2 不可用，已放行: ${err.message}` };
    }
  }
}
