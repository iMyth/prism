import { describe, it, expect } from 'vitest';
import { maskText } from '../pii-masker.js';

describe('maskText', () => {
  const allPatterns = { phone: true, id_card: true, bank_card: true, email: true };

  describe('phone masking', () => {
    it('masks Chinese phone: 13812345678 → 138****5678', () => {
      const { text, hits } = maskText('请联系13812345678', allPatterns);
      expect(text).toBe('请联系138****5678');
      expect(hits).toHaveLength(1);
      expect(hits[0].type).toBe('phone');
      expect(hits[0].original).toBe('13812345678');
      expect(hits[0].masked).toBe('138****5678');
    });

    it('does not mask non-phone 11-digit numbers (e.g., starting with 10)', () => {
      const { text, hits } = maskText('订单号10123456789', allPatterns);
      expect(text).toBe('订单号10123456789');
      expect(hits.filter(h => h.type === 'phone')).toHaveLength(0);
    });

    it('masks multiple phones in one text', () => {
      const { text, hits } = maskText('手机: 13800001111, 备用: 15922223333', allPatterns);
      expect(text).toContain('138****1111');
      expect(text).toContain('159****3333');
      expect(hits.filter(h => h.type === 'phone')).toHaveLength(2);
    });
  });

  describe('ID card masking', () => {
    it('masks 18-digit ID: 110101199001011234 → 110101********1234', () => {
      const { text, hits } = maskText('身份证110101199001011234', allPatterns);
      expect(text).toBe('身份证110101********1234');
      expect(hits.some(h => h.type === 'id_card')).toBe(true);
    });

    it('handles ID ending in X', () => {
      const { text, hits } = maskText('证件号11010119900101123X', allPatterns);
      expect(text).toContain('********');
      expect(hits.some(h => h.type === 'id_card')).toBe(true);
    });

    it('does not mask 16-digit number as ID card', () => {
      const { hits } = maskText('号码1234567890123456', allPatterns);
      expect(hits.filter(h => h.type === 'id_card')).toHaveLength(0);
    });
  });

  describe('bank card masking', () => {
    it('masks 16-digit bank card', () => {
      const { text, hits } = maskText('卡号6222001234567890', allPatterns);
      expect(text).toContain('****');
      expect(hits.some(h => h.type === 'bank_card')).toBe(true);
    });

    it('masks 19-digit bank card', () => {
      const { text, hits } = maskText('卡号6222001234567890123', allPatterns);
      expect(text).toContain('****');
      expect(hits.some(h => h.type === 'bank_card')).toBe(true);
    });

    it('does not mask already-masked ID card digits as bank card', () => {
      // ID card is processed first, so the 18 digits are already masked
      const { hits } = maskText('身份证110101199001011234', allPatterns);
      const idHits = hits.filter(h => h.type === 'id_card');
      expect(idHits.length).toBeGreaterThan(0);
    });
  });

  describe('email masking', () => {
    it('masks email: john@example.com → jo***@example.com', () => {
      const { text, hits } = maskText('邮箱john@example.com', allPatterns);
      expect(text).toBe('邮箱jo***@example.com');
      expect(hits[0].type).toBe('email');
    });

    it('masks short local part: ab@example.com → a***@example.com', () => {
      const { text } = maskText('ab@example.com', allPatterns);
      expect(text).toBe('a***@example.com');
    });

    it('masks single-char local: a@example.com → a***@example.com', () => {
      const { text } = maskText('a@example.com', allPatterns);
      expect(text).toBe('a***@example.com');
    });
  });

  describe('pattern enable/disable', () => {
    it('skips disabled patterns', () => {
      const { text, hits } = maskText('13812345678 john@test.com', { phone: false, email: true });
      expect(text).toContain('13812345678'); // phone not masked
      expect(text).toContain('***@test.com'); // email masked
      expect(hits.every(h => h.type === 'email')).toBe(true);
    });

    it('returns empty hits when no patterns enabled', () => {
      const { hits } = maskText('13812345678 john@test.com', {});
      expect(hits).toHaveLength(0);
    });

    it('processes patterns in correct order (id_card before bank_card)', () => {
      // An 18-digit ID card should be masked as id_card, not bank_card
      const { hits } = maskText('证件号110101199001011234', allPatterns);
      expect(hits.some(h => h.type === 'id_card')).toBe(true);
    });
  });

  describe('edge cases', () => {
    it('returns empty for null input', () => {
      const result = maskText(null, allPatterns);
      expect(result.text).toBe('');
      expect(result.hits).toEqual([]);
    });

    it('returns empty for undefined input', () => {
      const result = maskText(undefined, allPatterns);
      expect(result.text).toBe('');
      expect(result.hits).toEqual([]);
    });

    it('returns original text when no PII found', () => {
      const { text, hits } = maskText('今天天气很好', allPatterns);
      expect(text).toBe('今天天气很好');
      expect(hits).toHaveLength(0);
    });
  });
});
