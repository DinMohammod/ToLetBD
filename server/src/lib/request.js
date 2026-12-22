import { sha256 } from './crypto.js';

/** Request context stored with audit entries. IPs are hashed to limit personal data kept. */
export function requestContext(req) {
  return {
    ipHash: req.ip ? sha256(req.ip).slice(0, 32) : undefined,
    userAgent: req.get?.('user-agent')?.slice(0, 200),
    requestId: req.id,
  };
}
