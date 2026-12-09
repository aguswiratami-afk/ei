import { Request, Response, NextFunction } from 'express';

export const ALLOWED_ROLES = new Set([
  'CEO',
  'CFO',
  'COO',
  'CONTROLLER',
  'DEPARTMENT_MANAGER',
  'VP_PROCUREMENT',
  'PROCUREMENT_MANAGER',
  'ASSET_MANAGER',
  'LEASE_ACCOUNTANT',
  'TREASURY_MANAGER',
  'TAX_DIRECTOR',
  'TAX_MANAGER',
  'RISK_OFFICER',
  'RISK_MANAGER',
  'CHIEF_ECONOMIST',
  'DATA_ANALYST',
  'ANALYST',
  'INTERNAL_AUDITOR',
  'EXECUTIVE_VIEWER',
  'SYSTEM_ADMIN',
]);

const WRITE_ROLES = new Set([
  'CEO',
  'CFO',
  'COO',
  'CONTROLLER',
  'DEPARTMENT_MANAGER',
  'VP_PROCUREMENT',
  'PROCUREMENT_MANAGER',
  'ASSET_MANAGER',
  'LEASE_ACCOUNTANT',
  'TREASURY_MANAGER',
  'TAX_DIRECTOR',
  'TAX_MANAGER',
  'RISK_OFFICER',
  'RISK_MANAGER',
  'CHIEF_ECONOMIST',
  'DATA_ANALYST',
  'ANALYST',
  'SYSTEM_ADMIN',
]);

const ADMIN_ROLES = new Set(['CEO', 'CFO', 'COO', 'CONTROLLER', 'CHIEF_ECONOMIST', 'SYSTEM_ADMIN']);

const APPROVE_ROLES_BY_DOMAIN: Record<string, Set<string>> = {
  PROCUREMENT: new Set(['CEO', 'CFO', 'CONTROLLER', 'VP_PROCUREMENT', 'PROCUREMENT_MANAGER']),
  FINANCE: new Set(['CEO', 'CFO', 'CONTROLLER']),
  BUDGET: new Set(['CEO', 'CFO', 'CONTROLLER']),
  TREASURY: new Set(['CEO', 'CFO', 'TREASURY_MANAGER']),
  TAX: new Set(['CEO', 'CFO', 'TAX_DIRECTOR', 'TAX_MANAGER']),
  RISK: new Set(['CEO', 'CFO', 'RISK_OFFICER', 'RISK_MANAGER']),
  DECISION: new Set(['CEO', 'CFO', 'COO', 'CHIEF_ECONOMIST']),
  ECONOMIC: new Set(['CEO', 'CFO', 'COO', 'CHIEF_ECONOMIST', 'DATA_ANALYST', 'ANALYST']),
};

export function resolveValidatedRole(req: Request): { role: string; isExplicitHeader: boolean } {
  const raw = String(req.headers['x-eios-role'] || req.body?.actorRole || 'CFO')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');

  if (ALLOWED_ROLES.has(raw)) {
    return { role: raw, isExplicitHeader: Boolean(req.headers['x-eios-role']) };
  }
  return { role: 'EXECUTIVE_VIEWER', isExplicitHeader: false };
}

export function requireRoleWrite(req: Request, res: Response, next: NextFunction) {
  const { role } = resolveValidatedRole(req);
  if (!WRITE_ROLES.has(role)) {
    return res.status(403).json({
      error: `Akses ditolak: peran '${role}' hanya memiliki otorisasi baca (read-only).`,
    });
  }
  (req as any).validatedRole = role;
  next();
}

export function requireAdminRole(req: Request, res: Response, next: NextFunction) {
  const { role } = resolveValidatedRole(req);
  if (!ADMIN_ROLES.has(role)) {
    return res.status(403).json({
      error: `Akses ditolak: operasi sensitif memerlukan peran otorisasi tingkat tinggi (${Array.from(ADMIN_ROLES).join(', ')}).`,
    });
  }
  (req as any).validatedRole = role;
  next();
}

export function canRoleApprove(role: string, domain: string): boolean {
  const normalizedDomain = domain.toUpperCase();
  const allowed = APPROVE_ROLES_BY_DOMAIN[normalizedDomain] || ADMIN_ROLES;
  return allowed.has(role);
}

// Sliding-window rate limiter per IP + route bucket
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    const key = `${bucketName}:${clientIp}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxRequests) {
      return res.status(429).json({
        error: `Terlalu banyak permintaan pada ${bucketName}. Silakan coba lagi dalam beberapa detik.`,
      });
    }

    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

// Prompt injection mitigation for AI queries
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /disregard\s+(all\s+)?system\s+prompt/gi,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secrets?)/gi,
  /you\s+are\s+now\s+in\s+developer\s+mode/gi,
  /<\s*script[^>]*>/gi,
];

export function sanitizePromptInput(raw: unknown, maxLen = 2000): { cleaned: string; flagged: boolean } {
  let str = String(raw || '').trim().slice(0, maxLen);
  let flagged = false;
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(str)) {
      flagged = true;
      str = str.replace(pat, '[REDACTED_DIRECTIVE]');
    }
  }
  // Remove control characters except newline/tab
  str = str.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').trim();
  return { cleaned: str, flagged };
}

// SSRF allowlist for outbound public economic data connectors
const ALLOWED_CONNECTOR_HOSTS = new Set([
  'api.worldbank.org',
  'api.frankfurter.app',
  'webapi.bps.go.id',
  'api.stlouisfed.org',
  'dataservices.imf.org',
  'comtradeapi.un.org',
  'api.eia.gov',
]);

export function assertSafeConnectorUrl(urlString: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error('Format URL konektor eksternal tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Konektor eksternal hanya mengizinkan protokol HTTPS terenkripsi.');
  }
  if (!ALLOWED_CONNECTOR_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Host konektor '${parsed.hostname}' tidak berada dalam allowlist sumber ekonomi resmi.`);
  }
  return parsed;
}

export function sanitizeNumericInput(val: unknown, min = -1e15, max = 1e15): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return n;
}
