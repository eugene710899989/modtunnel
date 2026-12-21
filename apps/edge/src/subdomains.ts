import {
  buildConnectCommand,
  findSensitiveReason,
  normalizeSubdomain,
  validateSubdomainSyntax,
  type CheckSubdomainResponse,
  type CreateTunnelRequest,
  type ReclaimResponse,
  type SubdomainAvailabilityReason,
} from "@modtunnel/shared";
import type { AppConfig, Env } from "./env";
import { getTunnel, type AccountRow, type SubdomainRow, type AuthContext, type JoinedTunnelRow } from "./db";
import { addHoursIso, ApiException, newId, newTunnelToken, randomString, sha256Hex } from "./http";

const ADJECTIVES = [
  "swift", "quiet", "cobalt", "amber", "lunar", "vivid", "north", "gentle",
  "bright", "hidden", "rapid", "silver", "mellow", "clever", "brisk", "steady",
  "nimble", "humble", "cosmic", "misty", "golden", "brave", "calm", "eager",
] as const;

const NOUNS = [
  "otter", "lynx", "fox", "heron", "panda", "falcon", "koala", "raven",
  "badger", "moth", "gecko", "bison", "crane", "dolphin", "finch", "hare",
  "ibex", "jaguar", "kiwi", "lemur", "marten", "newt", "orca", "puffin",
] as const;

function pick<T>(items: readonly T[]): T {
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return items[buf[0] % items.length];
}

export function generateRandomCandidate(): string {
  return `${pick(ADJECTIVES)}-${pick(NOUNS)}-${randomString(4).toLowerCase()}`;
}

interface Evaluation {
  available: boolean;
  reason: SubdomainAvailabilityReason;
  message: string;
  cooldownUntil?: string | null;
}

interface ReservedRow {
  subdomain: string;
  category: string;
  reason: string;
}

export async function evaluateSubdomain(
  env: Env,
  rawName: string,
  userId: string,
  now: Date = new Date(),
): Promise<Evaluation> {
  const name = normalizeSubdomain(rawName);
  const syntax = validateSubdomainSyntax(name);
  if (!syntax.ok) return { available: false, reason: "invalid", message: syntax.message };

  const reserved = await env.DB.prepare("SELECT subdomain, category, reason FROM reserved_subdomains WHERE subdomain = ?")
    .bind(name)
    .first<ReservedRow>();
  if (reserved) {
    return { available: false, reason: "reserved", message: `「${name}」是保留词，不能注册` };
  }

  const sensitive = findSensitiveReason(name);
  if (sensitive) {
    return { available: false, reason: "sensitive", message: `该名称${sensitive}，请更换前缀` };
  }

  const existing = await env.DB.prepare(
    "SELECT id, subdomain, user_id, status, cooldown_until FROM subdomains WHERE subdomain = ?",
  )
    .bind(name)
    .first<Pick<SubdomainRow, "id" | "subdomain" | "user_id" | "status" | "cooldown_until">>();

  if (!existing) return { available: true, reason: "available", message: "可用，尚未被注册" };

  if (existing.status === "active" || existing.status === "reserved") {
    return { available: false, reason: "taken", message: "已被占用" };
  }
  if (existing.status === "suspended") {
    return { available: false, reason: "suspended", message: "该子域名已被暂停使用" };
  }
  // expired
  const nowIso = now.toISOString();
  if (existing.user_id === userId) {
    return { available: true, reason: "available", message: "原到期子域名，可由你直接重新分配" };
  }
  if (existing.cooldown_until && existing.cooldown_until > nowIso) {
    return {
      available: false,
      reason: "cooldown",
      message: "刚被回收，12 小时冷却期内暂不可注册",
      cooldownUntil: existing.cooldown_until,
    };
  }
  return { available: true, reason: "available", message: "冷却期已结束，可以注册" };
}

function variantName(base: string, suffix: string): string {
  const maxBase = 32 - suffix.length - 1;
  let root = base.slice(0, maxBase).replace(/-+$/g, "");
  if (root.length < 3) root = generateRandomCandidate().slice(0, Math.max(3, maxBase));
  return `${root}-${suffix}`;
}

export async function suggestSubdomains(
  env: Env,
  rawName: string,
  userId: string,
  now: Date = new Date(),
  count = 3,
): Promise<string[]> {
  const name = normalizeSubdomain(rawName);
  const suggestions: string[] = [];
  const seen = new Set<string>();

  const tryAdd = async (candidate: string) => {
    if (suggestions.length >= count || seen.has(candidate)) return;
    seen.add(candidate);
    const evaluation = await evaluateSubdomain(env, candidate, userId, now);
    if (evaluation.available) suggestions.push(candidate);
  };

  const syntax = validateSubdomainSyntax(name);
  const reservedBase = await env.DB.prepare("SELECT 1 AS x FROM reserved_subdomains WHERE subdomain = ?").bind(name).first();
  const sensitiveBase = findSensitiveReason(name);
  if (syntax.ok && !reservedBase && !sensitiveBase) {
    // Reserved / sensitive bases get fresh random suggestions instead of
    // "api-2"-style variants that still echo the blocked word.
    for (const suffix of ["2", "dev", "hq", "x"]) {
      await tryAdd(variantName(name, suffix));
    }
  }

  let guard = 0;
  while (suggestions.length < count && guard < 24) {
    guard++;
    await tryAdd(generateRandomCandidate());
  }
  return suggestions;
}

export async function checkSubdomain(
  env: Env,
  rawName: string,
  userId: string,
  now: Date = new Date(),
): Promise<CheckSubdomainResponse> {
  const subdomain = normalizeSubdomain(rawName);
  const evaluation = await evaluateSubdomain(env, subdomain, userId, now);
  const suggestions = evaluation.available ? [] : await suggestSubdomains(env, subdomain, userId, now, 3);
  return {
    subdomain,
    available: evaluation.available,
    reason: evaluation.reason,
    message: evaluation.message,
    suggestions,
    ...(evaluation.cooldownUntil ? { cooldownUntil: evaluation.cooldownUntil } : {}),
  };
}

export interface ClaimTunnelInput {
  subdomainId: string;
  subdomain: string;
  userId: string;
  tunnelId: string;
  tunnelName: string;
  tokenHash: string;
  tokenPrefix: string;
  protocol: "http" | "ws" | "tcp";
  localPort: number;
  targetIp: string;
  nowIso: string;
  expiresAtIso: string;
}

interface ClaimedRow {
  id: string;
  subdomain: string;
  user_id: string;
  tunnel_id: string;
  status: string;
  created_at: string;
  expires_at: string;
  custom_domain: string | null;
  custom_domain_status: string;
}

/**
 * The single atomic allocation primitive.
 *
 * One D1 batch (= one SQLite transaction) runs:
 *   1. snapshot the old lifecycle into subdomain_history when it is claimable,
 *   2. INSERT ... ON CONFLICT(subdomain) DO UPDATE ... WHERE <claimable> RETURNING ...,
 *   3. create the tunnel ONLY if the claim row now points at this tunnel id,
 *   4. write the audit event ONLY if the claim succeeded.
 *
 * Concurrency safety comes from the UNIQUE(subdomain) index plus the conditional
 * upsert. There is no read-then-write race window.
 */
export async function claimTunnelAtomically(
  env: Env,
  input: ClaimTunnelInput,
): Promise<{ claimed: boolean; subdomainId: string | null }> {
  const archiveStmt = env.DB.prepare(
    `INSERT INTO subdomain_history (
       id, original_subdomain_id, subdomain, user_id, tunnel_id, custom_domain,
       custom_domain_status, status, created_at, expires_at, released_at,
       cooldown_until, archived_at, archive_reason
     )
     SELECT ?, s.id, s.subdomain, s.user_id, s.tunnel_id, s.custom_domain,
            s.custom_domain_status, s.status, s.created_at, s.expires_at, s.released_at,
            s.cooldown_until, ?, 'reclaimed'
     FROM subdomains s
     WHERE s.subdomain = ?
       AND s.status = 'expired'
       AND (s.user_id = ? OR (s.cooldown_until IS NOT NULL AND s.cooldown_until <= ?))
       AND NOT EXISTS (SELECT 1 FROM reserved_subdomains r WHERE r.subdomain = s.subdomain)`,
  ).bind(newId("his"), input.nowIso, input.subdomain, input.userId, input.nowIso);

  const claimStmt = env.DB.prepare(
    `INSERT INTO subdomains (
       id, subdomain, user_id, tunnel_id, custom_domain, custom_domain_status,
       custom_domain_token, dns_error, status, created_at, expires_at,
       released_at, cooldown_until, updated_at
     )
     VALUES (?, ?, ?, ?, NULL, 'none', NULL, NULL, 'active', ?, ?, NULL, NULL, ?)
     ON CONFLICT(subdomain) DO UPDATE SET
       user_id = excluded.user_id,
       tunnel_id = excluded.tunnel_id,
       custom_domain = NULL,
       custom_domain_status = 'none',
       custom_domain_token = NULL,
       dns_error = NULL,
       status = 'active',
       created_at = excluded.created_at,
       expires_at = excluded.expires_at,
       released_at = NULL,
       cooldown_until = NULL,
       updated_at = excluded.updated_at
     WHERE subdomains.status = 'expired'
       AND (
         subdomains.user_id = excluded.user_id
         OR (subdomains.cooldown_until IS NOT NULL AND subdomains.cooldown_until <= excluded.created_at)
       )
       AND NOT EXISTS (SELECT 1 FROM reserved_subdomains r WHERE r.subdomain = excluded.subdomain)
     RETURNING id, subdomain, user_id, tunnel_id, status, created_at, expires_at,
               custom_domain, custom_domain_status`,
  ).bind(
    input.subdomainId,
    input.subdomain,
    input.userId,
    input.tunnelId,
    input.nowIso,
    input.expiresAtIso,
    input.nowIso,
  );

  const tunnelStmt = env.DB.prepare(
    `INSERT INTO tunnels (
       id, user_id, subdomain_id, name, token_hash, token_prefix, protocol,
       local_port, target_ip, enabled, status, created_at, updated_at
     )
     SELECT ?, ?, s.id, ?, ?, ?, ?, ?, ?, 1, 'offline', ?, ?
     FROM subdomains s
     WHERE s.tunnel_id = ? AND s.user_id = ? AND s.status = 'active'`,
  ).bind(
    input.tunnelId,
    input.userId,
    input.tunnelName,
    input.tokenHash,
    input.tokenPrefix,
    input.protocol,
    input.localPort,
    input.targetIp,
    input.nowIso,
    input.nowIso,
    input.tunnelId,
    input.userId,
  );

  const eventStmt = env.DB.prepare(
    `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
     SELECT ?, s.id, s.subdomain, s.user_id, 'allocated', ?, ?
     FROM subdomains s
     WHERE s.tunnel_id = ? AND s.user_id = ? AND s.status = 'active'`,
  ).bind(
    newId("evt"),
    JSON.stringify({ protocol: input.protocol, localPort: input.localPort, expiresAt: input.expiresAtIso }),
    input.nowIso,
    input.tunnelId,
    input.userId,
  );

  const results = await env.DB.batch([archiveStmt, claimStmt, tunnelStmt, eventStmt]);
  const claimResult = results[1] as D1Result<ClaimedRow>;
  const claimedRow = claimResult.results?.[0];
  if (!claimedRow) return { claimed: false, subdomainId: null };

  const tunnelChanges = results[2]?.meta?.changes ?? 0;
  if (tunnelChanges !== 1) {
    throw new ApiException("INTERNAL_ERROR", "子域名已分配，但隧道创建失败", 500);
  }
  return { claimed: true, subdomainId: claimedRow.id };
}

const ERROR_BY_REASON: Record<SubdomainAvailabilityReason, { code: string; status: number }> = {
  available: { code: "ALLOCATION_CONTENTION", status: 409 },
  invalid: { code: "SUBDOMAIN_INVALID", status: 422 },
  reserved: { code: "SUBDOMAIN_RESERVED", status: 409 },
  sensitive: { code: "SUBDOMAIN_SENSITIVE", status: 422 },
  taken: { code: "SUBDOMAIN_TAKEN", status: 409 },
  cooldown: { code: "SUBDOMAIN_COOLDOWN", status: 409 },
  suspended: { code: "SUBDOMAIN_SUSPENDED", status: 409 },
};

export interface AllocateResult {
  tunnelId: string;
  subdomain: string;
  token: string;
  command: string;
}

export async function allocateTunnel(
  env: Env,
  config: AppConfig,
  auth: AuthContext,
  body: CreateTunnelRequest,
  now: Date = new Date(),
): Promise<AllocateResult> {
  const nowIso = now.toISOString();
  const expiresAtIso = addHoursIso(body.ttlHours, now);
  const protocol = body.protocol;
  const localPort = body.localPort;
  const targetIp = body.targetHost || "127.0.0.1";
  const tunnelName = (body.name || "").trim() || `${protocol.toUpperCase()} · :${localPort}`;

  const attemptWithName = async (subdomain: string): Promise<AllocateResult | null> => {
    const { raw: token, prefix } = newTunnelToken();
    const tokenHash = await sha256Hex(token);
    const tunnelId = newId("tun");
    const result = await claimTunnelAtomically(env, {
      subdomainId: newId("sbd"),
      subdomain,
      userId: auth.user.id,
      tunnelId,
      tunnelName,
      tokenHash,
      tokenPrefix: prefix,
      protocol,
      localPort,
      targetIp,
      nowIso,
      expiresAtIso,
    });
    if (!result.claimed) return null;
    return {
      tunnelId,
      subdomain,
      token,
      command: buildConnectCommand(token, config.relayUrl),
    };
  };

  if (body.mode === "custom") {
    const subdomain = normalizeSubdomain(body.subdomain || "");
    const evaluation = await evaluateSubdomain(env, subdomain, auth.user.id, now);
    if (!evaluation.available) {
      const mapped = ERROR_BY_REASON[evaluation.reason];
      const suggestions = await suggestSubdomains(env, subdomain, auth.user.id, now, 3);
      throw new ApiException(mapped.code, evaluation.message, mapped.status, {
        suggestions,
        ...(evaluation.cooldownUntil ? { details: { cooldownUntil: evaluation.cooldownUntil } } : {}),
      });
    }

    const created = await attemptWithName(subdomain);
    if (created) return created;

    // Lost a race between the advisory check and the atomic claim: explain why.
    const after = await evaluateSubdomain(env, subdomain, auth.user.id, now);
    const mapped = ERROR_BY_REASON[after.reason];
    const suggestions = await suggestSubdomains(env, subdomain, auth.user.id, now, 3);
    throw new ApiException(mapped.code, after.message, mapped.status, {
      suggestions,
      ...(after.cooldownUntil ? { details: { cooldownUntil: after.cooldownUntil } } : {}),
    });
  }

  // Random mode: each attempt is an atomic claim; collisions simply move on.
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateRandomCandidate();
    const created = await attemptWithName(candidate);
    if (created) return created;
  }
  throw new ApiException("ALLOCATION_CONTENTION", "暂时无法分配可用子域名，请稍后重试", 503, {
    suggestions: await suggestSubdomains(env, "", auth.user.id, now, 3),
  });
}

export async function releaseSubdomain(
  env: Env,
  config: AppConfig,
  subdomainId: string,
  reason: "deleted" | "released",
  now: Date = new Date(),
): Promise<{ cooldownUntil: string }> {
  const nowIso = now.toISOString();
  const cooldownUntil = addHoursIso(config.cooldownHours, now);
  const subdomain = await env.DB.prepare("SELECT id, subdomain, user_id FROM subdomains WHERE id = ?")
    .bind(subdomainId)
    .first<Pick<SubdomainRow, "id" | "subdomain" | "user_id">>();
  if (!subdomain) throw new ApiException("TUNNEL_NOT_FOUND", "子域名记录不存在", 404);

  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tunnels
       SET status = 'expired', enabled = 0, token_hash = 'revoked:' || id, updated_at = ?
       WHERE subdomain_id = ? AND status IN ('online', 'offline')`,
    ).bind(nowIso, subdomainId),
    env.DB.prepare(
      `UPDATE subdomains
       SET status = 'expired', released_at = ?, cooldown_until = ?, updated_at = ?
       WHERE id = ? AND status = 'active'`,
    ).bind(nowIso, cooldownUntil, nowIso, subdomainId),
    env.DB.prepare(
      `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
       SELECT ?, s.id, s.subdomain, s.user_id, ?, ?, ?
       FROM subdomains s
       WHERE s.id = ? AND s.status = 'expired' AND s.released_at = ?`,
    ).bind(newId("evt"), reason, JSON.stringify({ cooldownUntil }), nowIso, subdomainId, nowIso),
  ]);

  const changed = results[1]?.meta?.changes ?? 0;
  if (changed !== 1) {
    // Already expired (e.g. reclaim ran first). Make sure live tunnels are gone and report cooldown.
    const row = await env.DB.prepare("SELECT cooldown_until FROM subdomains WHERE id = ?")
      .bind(subdomainId)
      .first<{ cooldown_until: string | null }>();
    return { cooldownUntil: row?.cooldown_until || cooldownUntil };
  }
  return { cooldownUntil };
}

/**
 * Expiry sweep, intended to be called by a local cron / launchd job rather than
 * inline on every request. Active -> expired(+cooldown). During cooldown only the
 * original owner may reclaim; afterwards the row can be atomically claimed by anyone.
 */
export async function reclaimExpired(
  env: Env,
  config: AppConfig,
  now: Date = new Date(),
): Promise<Omit<ReclaimResponse, "retention">> {
  const nowIso = now.toISOString();
  const cooldownUntil = addHoursIso(config.cooldownHours, now);
  const { results: candidates } = await env.DB.prepare(
    `SELECT id, subdomain, user_id
     FROM subdomains
     WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?
     ORDER BY expires_at ASC
     LIMIT 500`,
  )
    .bind(nowIso)
    .all<Pick<SubdomainRow, "id" | "subdomain" | "user_id">>();

  const reclaimed: Array<{ id: string; subdomain: string; cooldownUntil: string }> = [];

  for (const candidate of candidates) {
    const results = await env.DB.batch([
      env.DB.prepare(
        `UPDATE tunnels
         SET status = 'expired', enabled = 0, token_hash = 'revoked:' || id, updated_at = ?
         WHERE subdomain_id = ? AND status IN ('online', 'offline')`,
      ).bind(nowIso, candidate.id),
      env.DB.prepare(
        `UPDATE subdomains
         SET status = 'expired', released_at = ?, cooldown_until = ?, updated_at = ?
         WHERE id = ? AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?`,
      ).bind(nowIso, cooldownUntil, nowIso, candidate.id, nowIso),
      env.DB.prepare(
        `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
         SELECT ?, s.id, s.subdomain, s.user_id, 'expired', ?, ?
         FROM subdomains s
         WHERE s.id = ? AND s.status = 'expired' AND s.released_at = ?`,
      ).bind(
        newId("evt"),
        JSON.stringify({ cooldownUntil, cooldownHours: config.cooldownHours }),
        nowIso,
        candidate.id,
        nowIso,
      ),
    ]);
    if ((results[1]?.meta?.changes ?? 0) === 1) {
      reclaimed.push({ id: candidate.id, subdomain: candidate.subdomain, cooldownUntil });
    }
  }

  return {
    checked: candidates.length,
    reclaimed: reclaimed.length,
    cooldownHours: config.cooldownHours,
    subdomains: reclaimed,
    ranAt: nowIso,
  };
}

export async function loadTunnelForUsage(env: Env, config: AppConfig, userId: string, tunnelId: string, now: Date = new Date()) {
  return getTunnel(env, config, userId, tunnelId, now);
}

export type { AccountRow, JoinedTunnelRow };
