import { describe, it, expect } from 'vitest';
import { DlpTier1 } from '../dlp-tier1.js';

describe('DlpTier1', () => {
  describe('constructor', () => {
    it('initializes with default rules when no custom rules given', () => {
      const tier1 = new DlpTier1();
      const result = tier1.scan('-----BEGIN RSA PRIVATE KEY-----');
      expect(result.hits.length).toBeGreaterThan(0);
    });

    it('appends custom rules to default rules', () => {
      const custom = [{ name: 'custom_rule', pattern: /CUSTOM_SECRET_\w+/, severity: 'high' as const }];
      const tier1 = new DlpTier1(custom);
      const result = tier1.scan('CUSTOM_SECRET_abc123');
      expect(result.hits.some(h => h.rule === 'custom_rule')).toBe(true);
    });

    it('respects custom blockSeverities', () => {
      const tier1 = new DlpTier1([], ['high']); // only block high
      const result = tier1.scan('我的手机号是13812345678'); // medium severity
      expect(result.blocked).toBe(false);
      expect(result.hits.length).toBeGreaterThan(0);
    });
  });

  describe('scan — default rules', () => {
    const tier1 = new DlpTier1();

    it('detects SSH private key header', () => {
      const result = tier1.scan('-----BEGIN RSA PRIVATE KEY-----\nMIIE...');
      expect(result.hits.some(h => h.rule === 'ssh_private_key')).toBe(true);
    });

    it('detects AWS access key (AKIA...)', () => {
      const result = tier1.scan('My key is AKIAIOSFODNN7EXAMPLE');
      expect(result.hits.some(h => h.rule === 'aws_access_key')).toBe(true);
    });

    it('detects generic api_key=... patterns', () => {
      const result = tier1.scan('api_key = "skliveAbcdefghijklmnopqrst"');
      expect(result.hits.some(h => h.rule === 'generic_secret')).toBe(true);
    });

    it('detects Chinese ID card (18 digits)', () => {
      const result = tier1.scan('身份证号: 110101199001011234');
      expect(result.hits.some(h => h.rule === 'china_id_card')).toBe(true);
    });

    it('detects Chinese phone number (1[3-9]xxxxxxxxx)', () => {
      const result = tier1.scan('联系电话: 13812345678');
      expect(result.hits.some(h => h.rule === 'china_phone')).toBe(true);
    });

    it('detects Visa credit card (4xxx...)', () => {
      const result = tier1.scan('卡号: 4111111111111111');
      expect(result.hits.some(h => h.rule === 'credit_card')).toBe(true);
    });

    it('detects Mastercard (5[1-5]xx...)', () => {
      const result = tier1.scan('卡号: 5500000000000004');
      expect(result.hits.some(h => h.rule === 'credit_card')).toBe(true);
    });

    it('detects UnionPay bank card (62xx...)', () => {
      const result = tier1.scan('银行卡: 6222021234567890123');
      expect(result.hits.some(h => h.rule === 'bank_card') || result.hits.some(h => h.rule === 'credit_card')).toBe(true);
    });

    it('detects internal IP 10.x.x.x', () => {
      const result = tier1.scan('服务器地址: 10.0.1.100');
      expect(result.hits.some(h => h.rule === 'internal_ip')).toBe(true);
    });

    it('detects internal IP 172.16.x.x', () => {
      const result = tier1.scan('内网: 172.16.0.1');
      expect(result.hits.some(h => h.rule === 'internal_ip')).toBe(true);
    });

    it('detects internal IP 192.168.x.x', () => {
      const result = tier1.scan('网关: 192.168.1.1');
      expect(result.hits.some(h => h.rule === 'internal_ip')).toBe(true);
    });

    it('returns no hits for clean text', () => {
      const result = tier1.scan('今天天气真好，我们去公园散步吧');
      expect(result.hits).toEqual([]);
      expect(result.blocked).toBe(false);
    });
  });

  describe('scan — blocking logic', () => {
    it('blocks when high-severity hit found', () => {
      const tier1 = new DlpTier1();
      const result = tier1.scan('-----BEGIN RSA PRIVATE KEY-----');
      expect(result.blocked).toBe(true);
    });

    it('blocks when medium-severity hit found', () => {
      const tier1 = new DlpTier1();
      const result = tier1.scan('手机号13812345678');
      expect(result.blocked).toBe(true);
    });

    it('does NOT block on low-severity-only hits', () => {
      const tier1 = new DlpTier1();
      const result = tier1.scan('内网IP: 192.168.1.1');
      // internal_ip is low severity — should not block by default
      expect(result.hits.some(h => h.rule === 'internal_ip')).toBe(true);
      const hasBlockingHit = result.hits.some(h => h.severity === 'high' || h.severity === 'medium');
      if (!hasBlockingHit) {
        expect(result.blocked).toBe(false);
      }
    });

    it('respects custom blockSeverities (e.g., only high)', () => {
      const tier1 = new DlpTier1([], ['high']);
      const result = tier1.scan('手机号13812345678'); // medium
      expect(result.blocked).toBe(false);
    });
  });

  describe('scan — redaction', () => {
    it('redacts matched text in hits (first 4 + *** + last 4)', () => {
      const tier1 = new DlpTier1();
      const result = tier1.scan('-----BEGIN RSA PRIVATE KEY-----');
      const hit = result.hits.find(h => h.rule === 'ssh_private_key');
      expect(hit).toBeDefined();
      expect(hit!.match).toContain('***');
      // Original is 31 chars, so should be first4 + *** + last4
      expect(hit!.match.length).toBeLessThan(31);
    });

    it('returns "***" for short matches (<=8 chars)', () => {
      const tier1 = new DlpTier1([{ name: 'short', pattern: /abc/, severity: 'high' }]);
      const result = tier1.scan('test abc test');
      const hit = result.hits.find(h => h.rule === 'short');
      expect(hit!.match).toBe('***');
    });
  });

  describe('scan — custom rules', () => {
    it('applies custom regex rules in addition to defaults', () => {
      const custom = [{ name: 'employee_id', pattern: /EMP-\d{6}/, severity: 'medium' as const }];
      const tier1 = new DlpTier1(custom);
      const result = tier1.scan('My ID is EMP-123456');
      expect(result.hits.some(h => h.rule === 'employee_id')).toBe(true);
    });

    it('custom rule can trigger block if severity matches', () => {
      const custom = [{ name: 'critical', pattern: /TOP_SECRET/, severity: 'high' as const }];
      const tier1 = new DlpTier1(custom);
      const result = tier1.scan('This is TOP_SECRET info');
      expect(result.blocked).toBe(true);
    });
  });
});
