/**
 * PiiMasker — detects and masks PII (Personally Identifiable Information)
 * in user messages before they are sent to upstream LLM.
 *
 * Runs as a preHandler in the chat pipeline, after DLP check.
 * Masked values stay masked (no unmasking in response).
 */

// PII patterns: order matters — ID card before bank card (ID is 18 digits, bank is 16-19)
const PII_PATTERNS = {
  phone: {
    name: '手机号',
    re: /1[3-9]\d{9}/g,
    mask: (m) => m.slice(0, 3) + '****' + m.slice(-4),
  },
  id_card: {
    name: '身份证',
    re: /[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]/g,
    mask: (m) => m.slice(0, 6) + '********' + m.slice(-4),
  },
  bank_card: {
    name: '银行卡',
    re: /(?<!\d)\d{16,19}(?!\d)/g,
    mask: (m) => m.slice(0, 4) + '****' + m.slice(-4),
  },
  email: {
    name: '邮箱',
    re: /([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
    mask: (m, local, domain) => {
      if (local.length <= 2) return local[0] + '***@' + domain;
      return local.slice(0, 2) + '***@' + domain;
    },
  },
};

/**
 * Pure function: detect and mask PII in text.
 * @param {string} text
 * @param {object} enabledPatterns - { phone: true, id_card: true, ... }
 * @returns {{ text: string, hits: Array<{type: string, original: string, masked: string}> }}
 */
export function maskText(text, enabledPatterns = {}) {
  if (!text || typeof text !== 'string') return { text: text || '', hits: [] };

  const hits = [];
  let result = text;

  // Process in order: id_card first (18 digits), then bank_card (16-19), phone, email
  const order = ['id_card', 'phone', 'bank_card', 'email'];

  for (const key of order) {
    if (!enabledPatterns[key]) continue;

    const pattern = PII_PATTERNS[key];
    // Reset regex state
    pattern.re.lastIndex = 0;

    result = result.replace(pattern.re, (match, ...args) => {
      // For email, args include capture groups
      const masked = typeof pattern.mask === 'function'
        ? pattern.mask(match, ...args)
        : match;

      hits.push({
        type: key,
        typeName: pattern.name,
        original: match,
        masked,
      });

      return masked;
    });
  }

  return { text: result, hits };
}

export default class PiiMasker {
  constructor(fastify) {
    this.fastify = fastify;
    this.log = fastify.log;
    this.enabled = process.env.ENABLE_PII_MASKING === 'true';
    this.enabledPatterns = {
      phone: process.env.PII_MASK_PHONE !== 'false',
      id_card: process.env.PII_MASK_ID_CARD !== 'false',
      bank_card: process.env.PII_MASK_BANK_CARD !== 'false',
      email: process.env.PII_MASK_EMAIL !== 'false',
    };

    if (this.enabled) {
      const active = Object.entries(this.enabledPatterns)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join(', ');
      this.log.info(`[PiiMasker] enabled, patterns: ${active}`);
    }
  }

  /**
   * preHandler: scan user messages and mask PII in-place.
   * Attaches request.piiHits for audit logging.
   */
  async mask(request, reply) {
    if (!this.enabled) return;

    const messages = request.body?.messages ?? [];
    if (!messages.length) return;

    const allHits = [];

    for (const msg of messages) {
      if (msg.role !== 'user') continue;
      if (typeof msg.content !== 'string') continue;

      const { text, hits } = maskText(msg.content, this.enabledPatterns);
      if (hits.length > 0) {
        msg.content = text;
        allHits.push(...hits);
      }
    }

    request.piiHits = allHits;

    if (allHits.length > 0) {
      const summary = allHits.map(h => h.typeName).join(', ');
      this.log.info(`[PiiMasker] masked ${allHits.length} PII hits: ${summary}`);
    }
  }
}
