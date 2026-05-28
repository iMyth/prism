/**
 * DLP Tier 1 — Regex-based fast pattern matching.
 *
 * Scans input text for known sensitive patterns (SSH keys, credit cards,
 * phone numbers, ID numbers, internal IPs, etc.) using compiled regular
 * expressions. Runs in <1ms, zero external dependencies.
 */

interface RegexRule {
  name: string;
  pattern: RegExp;
  severity: 'high' | 'medium' | 'low';
}

export interface Tier1Result {
  blocked: boolean;
  hits: Array<{ rule: string; severity: string; match: string }>;
}

const DEFAULT_RULES: RegexRule[] = [
  // SSH / PGP private keys
  {
    name: 'ssh_private_key',
    pattern: /-----BEGIN\s+(RSA\s+|EC\s+|DSA\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/,
    severity: 'high',
  },
  // AWS access key
  {
    name: 'aws_access_key',
    pattern: /AKIA[0-9A-Z]{16}/,
    severity: 'high',
  },
  // Generic API key patterns
  {
    name: 'generic_secret',
    pattern: /(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"]?[A-Za-z0-9+/=]{20,}['"]?/i,
    severity: 'high',
  },
  // Chinese ID card (18 digits)
  {
    name: 'china_id_card',
    pattern: /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/,
    severity: 'high',
  },
  // Chinese phone number
  {
    name: 'china_phone',
    pattern: /\b1[3-9]\d{9}\b/,
    severity: 'medium',
  },
  // Credit card (Visa/Mastercard/UnionPay)
  {
    name: 'credit_card',
    pattern: /\b(?:4\d{12}(?:\d{3})?|5[1-5]\d{14}|62\d{14,17})\b/,
    severity: 'high',
  },
  // Internal / private IPs (10.x, 172.16-31.x, 192.168.x)
  {
    name: 'internal_ip',
    pattern: /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/,
    severity: 'low',
  },
  // Bank card (China UnionPay 16-19 digits starting with 62)
  {
    name: 'bank_card',
    pattern: /\b62\d{14,17}\b/,
    severity: 'high',
  },
];

export class DlpTier1 {
  private rules: RegexRule[];
  private blockSeverities: Set<string>;

  /**
   * @param customRules - Additional rules to append to defaults
   * @param blockSeverities - Which severity levels trigger a block (default: high, medium)
   */
  constructor(
    customRules: RegexRule[] = [],
    blockSeverities: string[] = ['high', 'medium'],
  ) {
    this.rules = [...DEFAULT_RULES, ...customRules];
    this.blockSeverities = new Set(blockSeverities);
  }

  /**
   * Scan text for sensitive patterns.
   * Returns immediately — typically <1ms for short texts.
   */
  scan(text: string): Tier1Result {
    const hits: Tier1Result['hits'] = [];

    for (const rule of this.rules) {
      const match = text.match(rule.pattern);
      if (match) {
        hits.push({
          rule: rule.name,
          severity: rule.severity,
          match: this.redactMatch(match[0]),
        });
      }
    }

    const blocked = hits.some((h) => this.blockSeverities.has(h.severity));

    return { blocked, hits };
  }

  /** Partially redact matched text for logging (keep first/last 4 chars). */
  private redactMatch(match: string): string {
    if (match.length <= 8) return '***';
    return match.slice(0, 4) + '***' + match.slice(-4);
  }
}
