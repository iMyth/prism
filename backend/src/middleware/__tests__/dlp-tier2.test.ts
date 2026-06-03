import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('ai', () => ({
  generateText: vi.fn(),
}));

vi.mock('@ai-sdk/openai', () => ({
  createOpenAI: vi.fn(() => {
    const provider = vi.fn(() => ({}));
    provider.chat = vi.fn(() => ({}));
    return provider;
  }),
}));

import { generateText } from 'ai';
import { DlpTier2 } from '../dlp-tier2.js';

describe('DlpTier2', () => {
  let dlp: DlpTier2;

  beforeEach(() => {
    vi.clearAllMocks();
    dlp = new DlpTier2();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('analyze — successful responses', () => {
    it('returns safe=true when model says content is safe', async () => {
      (generateText as any).mockResolvedValue({
        text: JSON.stringify({ safe: true }),
      });

      const result = await dlp.analyze('普通的技术讨论');

      expect(result.safe).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it('returns safe=false with reason when model detects sensitive content', async () => {
      (generateText as any).mockResolvedValue({
        text: JSON.stringify({
          safe: false,
          reason: '包含薪资信息',
          riskCategories: ['salary'],
        }),
      });

      const result = await dlp.analyze('我的月薪是35000元');

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('包含薪资信息');
    });

    it('returns riskCategories from model response', async () => {
      (generateText as any).mockResolvedValue({
        text: JSON.stringify({
          safe: false,
          reason: '包含财务数据',
          riskCategories: ['financial', 'internal'],
        }),
      });

      const result = await dlp.analyze('公司今年营收5000万');

      expect(result.riskCategories).toEqual(['financial', 'internal']);
    });

    it('safe is false only when parsed.safe is strictly true', async () => {
      (generateText as any).mockResolvedValue({
        text: JSON.stringify({ safe: 'yes' }),
      });

      const result = await dlp.analyze('test');

      expect(result.safe).toBe(false);
    });
  });

  describe('analyze — JSON parse errors', () => {
    it('fails open when DLP_FAIL_MODE=open and JSON parse fails', async () => {
      vi.stubEnv('DLP_FAIL_MODE', 'open');
      (generateText as any).mockResolvedValue({
        text: 'This is not JSON at all',
      });

      const result = await dlp.analyze('test text');

      expect(result.safe).toBe(true);
      expect(result.reason).toContain('解析失败');
    });

    it('fails closed when DLP_FAIL_MODE=closed and JSON parse fails', async () => {
      vi.stubEnv('DLP_FAIL_MODE', 'closed');
      (generateText as any).mockResolvedValue({
        text: 'Invalid JSON response',
      });

      const result = await dlp.analyze('test text');

      expect(result.safe).toBe(false);
      expect(result.reason).toContain('parse failed');
    });
  });

  describe('analyze — generateText throws', () => {
    it('fails open when DLP_FAIL_MODE=open and generateText throws', async () => {
      vi.stubEnv('DLP_FAIL_MODE', 'open');
      (generateText as any).mockRejectedValue(new Error('Model timeout'));

      const result = await dlp.analyze('test text');

      expect(result.safe).toBe(true);
      expect(result.reason).toContain('不可用');
      expect(result.reason).toContain('Model timeout');
    });

    it('fails closed when DLP_FAIL_MODE=closed and generateText throws', async () => {
      vi.stubEnv('DLP_FAIL_MODE', 'closed');
      (generateText as any).mockRejectedValue(new Error('Connection refused'));

      const result = await dlp.analyze('test text');

      expect(result.safe).toBe(false);
      expect(result.reason).toContain('unavailable');
      expect(result.reason).toContain('Connection refused');
    });
  });

  describe('analyze — default fail mode', () => {
    it('defaults to fail-open when DLP_FAIL_MODE is not set', async () => {
      // Ensure DLP_FAIL_MODE is not set
      vi.stubEnv('DLP_FAIL_MODE', '');
      (generateText as any).mockRejectedValue(new Error('Network error'));

      const result = await dlp.analyze('test');

      // Empty string is falsy, so defaults to 'open'
      expect(result.safe).toBe(true);
    });
  });

  describe('analyze — calls generateText correctly', () => {
    it('passes system prompt and user text to generateText', async () => {
      (generateText as any).mockResolvedValue({
        text: JSON.stringify({ safe: true }),
      });

      await dlp.analyze('用户消息内容');

      expect(generateText).toHaveBeenCalledTimes(1);
      const callArgs = (generateText as any).mock.calls[0][0];
      expect(callArgs.prompt).toBe('用户消息内容');
      expect(callArgs.system).toContain('数据安全审核');
      expect(callArgs.temperature).toBe(0);
      expect(callArgs.maxOutputTokens).toBe(200);
    });
  });
});
