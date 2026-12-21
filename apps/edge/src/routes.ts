import {
  buildConnectCommand,
  calculateCostMicros,
  computeQuota,
  isValidPort,
  isValidTargetHost,
  MAX_TTL_HOURS,
  quotaBlockedMessage,
  validateSubdomainSyntax,
  type BillingAccountDTO,
  type BillingResponse,
  type CreateTunnelRequest,
  type CustomDomainStatus,
  type DashboardResponse,
  type Diagnostic,
  type PaymentDTO,
  type Plan,
  type Protocol,
  type QuotaState,
  type ReclaimResponse,
  type SubdomainDTO,
  type SubdomainStatus,
  type TopupResponse,
  type TunnelDetailResponse,
  type TunnelDTO,
  type UsageBreakdownRow,
  type UsagePoint,
  type UserDTO,
} from "@modtunnel/shared";
import type { AppConfig, Env } from "./env";
import { getConfig } from "./env";
import {
  getTunnel,
  listTunnels,
  loadBilling,
  mapSubdomain,
  quotaFor,
  requireAuth,
  type AccountRow,
  type AuthContext,
  type SubdomainRow,
  type TunnelRow,
} from "./db";
import {
  addHoursIso,
  ApiException,
  corsHeaders,
  errorResponse,
  jsonResponse,
  newId,
  newTunnelToken,
  nowIso,
  randomString,
  readJson,
  requireInternal,
  sha256Hex,
} from "./http";
import {
  lookupTxtRecords,
  normalizeCustomDomain,
  removeCustomHostname,
  syncCustomHostname,
  validateCustomDomain,
  verificationRecordName,
} from "./cloudflare";
import {
  allocateTunnel,
  checkSubdomain,
  generateRandomCandidate,
  evaluateSubdomain,
  reclaimExpired,
  releaseSubdomain,
} from "./subdomains";
import {
  getUsageBreakdown,
  getUsageSeries,
  pruneUsageData,
  recordUsageBatch,
} from "./usage";

function paymentDto(row: {
  id: string;
  provider: string;
  amount_micros: number;
  currency: string;
  status: string;
  created_at: string;
  paid_at: string | null;
}): PaymentDTO {
  return {
    id: row.id,
    provider: row.provider,
    amountMicros: row.amount_micros,
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

function buildDiagnostics(
  tunnel: TunnelDTO,
  quota: QuotaState,
  config: AppConfig,
  now: Date,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const enabled = tunnel.enabled;
  const expiresMs = tunnel.subdomain.expiresAt ? Date.parse(tunnel.subdomain.expiresAt) : null;
  const hoursToExpiry = expiresMs !== null ? (expiresMs - now.getTime()) / 3_600_000 : null;

  if (!enabled) {
    diagnostics.push({
      id: "agent",
      label: "Agent 连接",
      status: "warn",
      detail: "隧道已被手动停用。重新启用后，在本机再次运行 connect 命令即可恢复。",
    });
  } else if (tunnel.status === "online") {
    diagnostics.push({
      id: "agent",
      label: "Agent 连接",
      status: "ok",
      detail: `Agent 在线${tunnel.clientInfo ? `（${tunnel.clientInfo}）` : ""}，心跳正常。`,
    });
  } else {
    diagnostics.push({
      id: "agent",
      label: "Agent 连接",
      status: "error",
      detail: "Agent 离线。请确认本机服务已启动，并重新运行隧道连接命令；旧 Token 被轮换后也会导致离线。",
    });
  }

  if (tunnel.subdomain.status === "active") {
    diagnostics.push({
      id: "dns",
      label: "路由 / DNS",
      status: "ok",
      detail: `通配符 *.${config.tunnelDomain} 已接管，访问域名会路由到隧道 ${tunnel.id}。`,
    });
  } else {
    diagnostics.push({
      id: "dns",
      label: "路由 / DNS",
      status: "error",
      detail: `子域名状态为 ${tunnel.subdomain.status}，公网入口不会转发流量。`,
    });
  }

  if (tunnel.protocol === "http" || tunnel.protocol === "ws") {
    diagnostics.push({
      id: "tls",
      label: "TLS 证书",
      status: "ok",
      detail: "TLS 证书自动签发与续期，本地服务无需配置证书。",
    });
  } else {
    diagnostics.push({
      id: "tls",
      label: "TCP 转发",
      status: "ok",
      detail: "TCP 通过独立端口 + TLS/SNI 分流到网关，Agent 端仍为明文本地连接。",
    });
  }

  if (quota.blocked) {
    diagnostics.push({
      id: "quota",
      label: "计费额度",
      status: "error",
      detail: `${quotaBlockedMessage(quota.blockedReason)} 转发已自动暂停，不会产生超额账单。`,
    });
  } else if (quota.status === "warning") {
    diagnostics.push({
      id: "quota",
      label: "计费额度",
      status: "warn",
      detail: "当前计费周期用量已超过 80%，请留意额度或在计费页设置预算硬上限。",
    });
  } else {
    diagnostics.push({
      id: "quota",
      label: "计费额度",
      status: "ok",
      detail: quota.planId === "trial" ? "免费试用额度充足。" : "余额与预算硬上限状态正常。",
    });
  }

  if (hoursToExpiry !== null && tunnel.subdomain.status === "active" && hoursToExpiry <= 48) {
    diagnostics.push({
      id: "expiry",
      label: "子域名有效期",
      status: hoursToExpiry <= 0 ? "error" : "warn",
      detail:
        hoursToExpiry <= 0
          ? "子域名已到期，等待下次自动回收任务将其置为 expired 并进入 12 小时冷却期。"
          : `子域名将在约 ${Math.ceil(hoursToExpiry)} 小时后到期，到期后由自动回收任务进入 12 小时冷却期。`,
    });
  }

  if (tunnel.subdomain.customDomain) {
    const domain = tunnel.subdomain.customDomain;
    if (tunnel.subdomain.customDomainStatus === "active") {
      diagnostics.push({
        id: "custom-domain",
        label: "自定义域名",
        status: "ok",
        detail: `${domain} 已验证并启用 HTTPS 证书。`,
      });
    } else if (tunnel.subdomain.customDomainStatus === "failed") {
      diagnostics.push({
        id: "custom-domain",
        label: "自定义域名",
        status: "error",
        detail: tunnel.subdomain.dnsError || `${domain} 的证书签发失败，请检查 DNS 后重试。`,
      });
    } else {
      diagnostics.push({
        id: "custom-domain",
        label: "自定义域名",
        status: "warn",
        detail: `${domain} 等待 TXT 所有权验证与 CNAME 生效（CNAME → ${config.customDomainTarget}）。`,
      });
    }
  }

  return diagnostics;
}

async function getBillingPayload(env: Env, auth: AuthContext, now: Date = new Date()): Promise<BillingResponse> {
  const breakdown = await getUsageBreakdown(env, auth.user.id, 30, now);
  const { results: paymentRows } = await env.DB.prepare(
    `SELECT id, provider, amount_micros, currency, status, created_at, paid_at
     FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
  )
    .bind(auth.user.id)
    .all<{
      id: string;
      provider: string;
      amount_micros: number;
      currency: string;
      status: string;
      created_at: string;
      paid_at: string | null;
    }>();
  return {
    user: auth.user,
    account: auth.account,
    plan: auth.plan,
    quota: quotaFor(auth.account, auth.plan, now),
    breakdown,
    payments: paymentRows.map(paymentDto),
  };
}

interface AgentTunnelRow extends TunnelRow {
  s_status: SubdomainStatus;
  s_subdomain: string;
  s_expires_at: string | null;
}

interface CustomDomainRow extends SubdomainRow {
  custom_hostname_id: string | null;
}

async function handleInternal(request: Request, env: Env, config: AppConfig, path: string): Promise<Response> {
  requireInternal(request, config);

  if (path === "/internal/reclaim" && request.method === "POST") {
    const result = await reclaimExpired(env, config);
    const retention = await pruneUsageData(env);
    const payload: ReclaimResponse = { ...result, retention };
    return jsonResponse(payload, 200, env, request);
  }

  if (path === "/internal/usage" && request.method === "POST") {
    const body = await readJson<{ tunnelId?: string; events?: unknown[] }>(request);
    if (!body.tunnelId || !Array.isArray(body.events)) {
      throw new ApiException("VALIDATION_ERROR", "需要 tunnelId 与 events 数组", 400);
    }
    const tunnel = await env.DB.prepare("SELECT * FROM tunnels WHERE id = ?")
      .bind(body.tunnelId)
      .first<TunnelRow>();
    if (!tunnel) throw new ApiException("TUNNEL_NOT_FOUND", "隧道不存在", 404);
    const { plan } = await loadBilling(env, tunnel.user_id);
    const result = await recordUsageBatch(
      env,
      plan,
      { userId: tunnel.user_id, tunnelId: tunnel.id, subdomainId: tunnel.subdomain_id },
      body.events as Parameters<typeof recordUsageBatch>[3],
    );
    return jsonResponse({ accepted: result.accepted }, 200, env, request);
  }

  if (path === "/internal/agent/register" && request.method === "POST") {
    // Gateway -> control plane: token is the only credential the agent supplies.
    // The opaque token is hashed and looked up; tunnelId is never trusted from the agent.
    const body = await readJson<{
      token?: string;
      latencyMs?: number;
      clientInfo?: string;
    }>(request);
    if (!body.token) throw new ApiException("VALIDATION_ERROR", "需要 token", 400);
    const hash = await sha256Hex(body.token);
    const row = await env.DB.prepare(
      `SELECT t.*, s.status AS s_status, s.subdomain AS s_subdomain, s.expires_at AS s_expires_at
       FROM tunnels t JOIN subdomains s ON s.id = t.subdomain_id
       WHERE t.token_hash = ?`,
    )
      .bind(hash)
      .first<AgentTunnelRow>();
    if (!row) throw new ApiException("INVALID_TUNNEL_TOKEN", "隧道 Token 无效或已轮换", 401);

    const nowIsoStr = nowIso();
    if (row.status === "expired" || row.s_status !== "active" || row.enabled !== 1) {
      await env.DB.prepare("UPDATE tunnels SET status = 'offline', latency_ms = NULL, updated_at = ? WHERE id = ?")
        .bind(nowIsoStr, row.id)
        .run();
      return jsonResponse(
        { allowed: false, reason: "TUNNEL_DISABLED", message: "隧道已停用、到期或已删除" },
        200,
        env,
        request,
      );
    }
    const latency =
      typeof body.latencyMs === "number" && Number.isFinite(body.latencyMs)
        ? Math.max(0, Math.min(600_000, Math.round(body.latencyMs)))
        : row.latency_ms;
    const clientInfo = body.clientInfo ? body.clientInfo.slice(0, 120) : row.client_info;
    await env.DB.prepare(
      `UPDATE tunnels SET status = 'online', last_seen_at = ?, latency_ms = ?, client_info = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(nowIsoStr, latency, clientInfo, nowIsoStr, row.id)
      .run();
    return jsonResponse(
      {
        allowed: true,
        tunnelId: row.id,
        subdomain: row.s_subdomain,
        protocol: row.protocol,
        localPort: row.local_port,
        targetHost: row.target_ip,
        expiresAt: row.s_expires_at,
      },
      200,
      env,
      request,
    );
  }

  if (path === "/internal/agent/disconnect" && request.method === "POST") {
    const body = await readJson<{ tunnelId?: string }>(request);
    if (!body.tunnelId) throw new ApiException("VALIDATION_ERROR", "需要 tunnelId", 400);
    await env.DB.prepare(
      "UPDATE tunnels SET status = 'offline', latency_ms = NULL, updated_at = ? WHERE id = ? AND status = 'online'",
    )
      .bind(nowIso(), body.tunnelId)
      .run();
    return jsonResponse({ ok: true }, 200, env, request);
  }

  throw new ApiException("NOT_FOUND", "内部接口不存在", 404);
}

export async function handleApi(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const config = getConfig(env);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  try {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { ...corsHeaders(config, request), "Access-Control-Max-Age": "86400" },
      });
    }

    if (path === "/api/health" && method === "GET") {
      return jsonResponse(
        {
          ok: true,
          service: "modtunnel-edge",
          version: "0.1.0",
          demoMode: config.demoMode,
          rootDomain: config.rootDomain,
          tunnelDomain: config.tunnelDomain,
          relayUrl: config.relayUrl,
          time: nowIso(),
        },
        200,
        env,
        request,
      );
    }

    if (path.startsWith("/internal/")) {
      return await handleInternal(request, env, config, path);
    }

    if (!path.startsWith("/api/")) {
      throw new ApiException("NOT_FOUND", "接口不存在", 404);
    }

    // Public availability check does not strictly need auth, but keeping it behind
    // auth gives us per-user cooldown semantics ("your own expired name").
    if (path === "/api/subdomains/check" && method === "POST") {
      const auth = await requireAuth(request, env, ctx);
      const body = await readJson<{ subdomain?: string }>(request);
      const result = await checkSubdomain(env, body.subdomain || "", auth.user.id);
      return jsonResponse(result, 200, env, request);
    }

    if (path === "/api/subdomains/random" && method === "GET") {
      const auth = await requireAuth(request, env, ctx);
      for (let i = 0; i < 16; i++) {
        const candidate = generateRandomCandidate();
        const evaluation = await evaluateSubdomain(env, candidate, auth.user.id);
        if (evaluation.available) {
          return jsonResponse(
            { subdomain: candidate, available: true, reason: "available", message: "随机生成，可直接分配" },
            200,
            env,
            request,
          );
        }
      }
      throw new ApiException("ALLOCATION_CONTENTION", "暂时无法生成可用子域名，请重试", 503);
    }

    const auth = await requireAuth(request, env, ctx);

    if (path === "/api/me" && method === "GET") {
      return jsonResponse(
        { user: auth.user, account: auth.account, plan: auth.plan, quota: quotaFor(auth.account, auth.plan) },
        200,
        env,
        request,
      );
    }

    if (path === "/api/dashboard" && method === "GET") {
      const now = new Date();
      const tunnels = await listTunnels(env, config, auth.user.id, now);
      const [hour, day] = await Promise.all([
        getUsageSeries(env, auth.user.id, "hour", now),
        getUsageSeries(env, auth.user.id, "day", now),
      ]);
      const quota = quotaFor(auth.account, auth.plan, now);
      const monthBytes = auth.account.periodIngressBytes + auth.account.periodEgressBytes;
      const payload: DashboardResponse = {
        user: auth.user,
        account: auth.account,
        plan: auth.plan,
        quota,
        metrics: {
          onlineTunnels: tunnels.filter((t) => t.status === "online" && t.enabled).length,
          totalTunnels: tunnels.length,
          monthRequests: auth.account.periodRequests,
          monthBytes,
          monthCostMicros: calculateCostMicros(auth.account.periodRequests, monthBytes, auth.plan),
          todayRequests: tunnels.reduce((sum, t) => sum + t.usageToday.requests, 0),
          todayBytes: tunnels.reduce((sum, t) => sum + t.usageToday.bytes, 0),
        },
        series: { hour, day },
        tunnels,
      };
      return jsonResponse(payload, 200, env, request);
    }

    if (path === "/api/tunnels" && method === "GET") {
      const tunnels = await listTunnels(env, config, auth.user.id);
      return jsonResponse({ tunnels }, 200, env, request);
    }

    if (path === "/api/tunnels" && method === "POST") {
      const body = await readJson<Partial<CreateTunnelRequest>>(request);
      if (body.mode !== "random" && body.mode !== "custom") {
        throw new ApiException("VALIDATION_ERROR", "mode 必须是 random 或 custom", 422);
      }
      if (body.protocol !== "http" && body.protocol !== "ws" && body.protocol !== "tcp") {
        throw new ApiException("VALIDATION_ERROR", "protocol 必须是 http、ws 或 tcp", 422);
      }
      if (typeof body.localPort !== "number" || !isValidPort(body.localPort)) {
        throw new ApiException("VALIDATION_ERROR", "localPort 必须是 1–65535 的整数", 422);
      }
      const ttlHours = Number(body.ttlHours);
      if (!Number.isInteger(ttlHours) || ttlHours < 1 || ttlHours > MAX_TTL_HOURS) {
        throw new ApiException("VALIDATION_ERROR", `ttlHours 必须是 1–${MAX_TTL_HOURS} 的整数`, 422);
      }
      const targetHost = (body.targetHost || "127.0.0.1").trim();
      if (!isValidTargetHost(targetHost)) {
        throw new ApiException("VALIDATION_ERROR", "targetHost 格式不正确（仅支持主机名或 IP，不含协议与路径）", 422);
      }
      if (body.mode === "custom") {
        const name = (body.subdomain || "").trim().toLowerCase();
        const syntax = validateSubdomainSyntax(name);
        if (!syntax.ok) throw new ApiException("SUBDOMAIN_INVALID", syntax.message, 422);
      }
      if (body.name && body.name.length > 60) {
        throw new ApiException("VALIDATION_ERROR", "隧道名称不能超过 60 个字符", 422);
      }
      if (auth.account.status !== "active") {
        throw new ApiException("BILLING_BLOCKED", "账户已被暂停，无法创建新隧道", 402);
      }
      const createQuota = quotaFor(auth.account, auth.plan);
      if (createQuota.blocked) {
        throw new ApiException("BILLING_BLOCKED", quotaBlockedMessage(createQuota.blockedReason), 402, {
          details: { reason: createQuota.blockedReason },
        });
      }

      const activeCountRow = await env.DB.prepare(
        "SELECT COUNT(*) AS count FROM tunnels WHERE user_id = ? AND status IN ('online', 'offline')",
      )
        .bind(auth.user.id)
        .first<{ count: number }>();
      if ((activeCountRow?.count || 0) >= auth.plan.maxTunnels) {
        throw new ApiException(
          "TUNNEL_LIMIT_REACHED",
          `当前套餐最多允许 ${auth.plan.maxTunnels} 条活跃隧道，请删除旧隧道或升级套餐`,
          409,
        );
      }

      const result = await allocateTunnel(env, config, auth, {
        mode: body.mode,
        subdomain: body.subdomain,
        protocol: body.protocol as Protocol,
        localPort: body.localPort,
        targetHost,
        ttlHours,
        name: body.name,
      });
      const tunnel = await getTunnel(env, config, auth.user.id, result.tunnelId);
      return jsonResponse(
        {
          tunnel,
          token: result.token,
          command: result.command,
          publicUrl: tunnel.publicUrl,
        },
        201,
        env,
        request,
      );
    }

    const tunnelMatch = /^\/api\/tunnels\/([^/]+)(?:\/(rotate-token|simulate))?$/.exec(path);
    if (tunnelMatch) {
      const tunnelId = decodeURIComponent(tunnelMatch[1]);
      const sub = tunnelMatch[2];

      if (!sub && method === "GET") {
        const now = new Date();
        const tunnel = await getTunnel(env, config, auth.user.id, tunnelId, now);
        const quota = quotaFor(auth.account, auth.plan, now);
        const payload: TunnelDetailResponse = {
          tunnel,
          quota,
          diagnostics: buildDiagnostics(tunnel, quota, config, now),
        };
        return jsonResponse(payload, 200, env, request);
      }

      if (!sub && method === "PATCH") {
        const body = await readJson<{ enabled?: boolean }>(request);
        if (typeof body.enabled !== "boolean") {
          throw new ApiException("VALIDATION_ERROR", "enabled 必须是布尔值", 422);
        }
        const nowStr = nowIso();
        const result = await env.DB.prepare(
          `UPDATE tunnels
           SET enabled = ?, status = CASE WHEN ? = 0 THEN 'offline' ELSE status END,
               latency_ms = CASE WHEN ? = 0 THEN NULL ELSE latency_ms END, updated_at = ?
           WHERE id = ? AND user_id = ? AND status IN ('online', 'offline')`,
        )
          .bind(body.enabled ? 1 : 0, body.enabled ? 1 : 0, body.enabled ? 1 : 0, nowStr, tunnelId, auth.user.id)
          .run();
        if ((result.meta?.changes ?? 0) === 0) {
          throw new ApiException("TUNNEL_NOT_FOUND", "隧道不存在或已删除", 404);
        }
        const now = new Date();
        const tunnel = await getTunnel(env, config, auth.user.id, tunnelId, now);
        const quota = quotaFor(auth.account, auth.plan, now);
        return jsonResponse({ tunnel, quota, diagnostics: buildDiagnostics(tunnel, quota, config, now) }, 200, env, request);
      }

      if (!sub && method === "DELETE") {
        const tunnel = await getTunnel(env, config, auth.user.id, tunnelId);
        const { cooldownUntil } = await releaseSubdomain(env, config, tunnel.subdomain.id, "deleted");
        return jsonResponse(
          { ok: true, cooldownUntil, message: `隧道已删除，子域名 ${tunnel.subdomain.subdomain} 进入 ${config.cooldownHours} 小时冷却期` },
          200,
          env,
          request,
        );
      }

      if (sub === "rotate-token" && method === "POST") {
        const tunnel = await getTunnel(env, config, auth.user.id, tunnelId);
        const { raw: token, prefix } = newTunnelToken();
        const tokenHash = await sha256Hex(token);
        const nowStr = nowIso();
        const result = await env.DB.prepare(
          `UPDATE tunnels SET token_hash = ?, token_prefix = ?, status = 'offline', latency_ms = NULL, updated_at = ?
           WHERE id = ? AND user_id = ? AND status IN ('online', 'offline')`,
        )
          .bind(tokenHash, prefix, nowStr, tunnelId, auth.user.id)
          .run();
        if ((result.meta?.changes ?? 0) === 0) {
          throw new ApiException("TUNNEL_NOT_FOUND", "隧道不存在或已删除", 404);
        }
        const updated = await getTunnel(env, config, auth.user.id, tunnelId);
        return jsonResponse(
          { tunnel: updated, token, command: buildConnectCommand(token, config.relayUrl) },
          200,
          env,
          request,
        );
      }

      if (sub === "simulate" && method === "POST") {
        if (!config.demoMode) throw new ApiException("NOT_IMPLEMENTED", "仅演示模式可模拟用量", 501);
        const tunnel = await getTunnel(env, config, auth.user.id, tunnelId);
        const event =
          tunnel.protocol === "ws"
            ? {
                ingressBytes: 600 + Math.floor(Math.random() * 800),
                egressBytes: 2400 + Math.floor(Math.random() * 3600),
                ts: nowIso(),
              }
            : tunnel.protocol === "tcp"
              ? {
                  ingressBytes: 1200 + Math.floor(Math.random() * 2000),
                  egressBytes: 3000 + Math.floor(Math.random() * 5000),
                  ts: nowIso(),
                }
              : {
                  ingressBytes: 320 + Math.floor(Math.random() * 1600),
                  egressBytes: 640 + Math.floor(Math.random() * 120_000),
                  ts: nowIso(),
                };
        await recordUsageBatch(env, auth.plan, { userId: auth.user.id, tunnelId: tunnel.id, subdomainId: tunnel.subdomain.id }, [event]);
        return jsonResponse({ ok: true, simulated: event }, 200, env, request);
      }
    }

    if (path === "/api/usage/series" && method === "GET") {
      const granularity = url.searchParams.get("granularity") === "day" ? "day" : "hour";
      const points: UsagePoint[] = await getUsageSeries(env, auth.user.id, granularity);
      return jsonResponse({ granularity, points }, 200, env, request);
    }

    if (path === "/api/usage/breakdown" && method === "GET") {
      const daysRaw = Number.parseInt(url.searchParams.get("days") || "30", 10);
      const days = Number.isFinite(daysRaw) ? Math.max(1, Math.min(90, daysRaw)) : 30;
      const rows: UsageBreakdownRow[] = await getUsageBreakdown(env, auth.user.id, days);
      return jsonResponse({ rows }, 200, env, request);
    }

    if (path === "/api/billing" && method === "GET") {
      return jsonResponse(await getBillingPayload(env, auth), 200, env, request);
    }

    if (path === "/api/billing/budget" && method === "PATCH") {
      const body = await readJson<{ monthlyBudgetMicros?: number; hardCapEnabled?: boolean }>(request);
      const hasBudget = body.monthlyBudgetMicros !== undefined;
      const hasToggle = body.hardCapEnabled !== undefined;
      if (!hasBudget && !hasToggle) throw new ApiException("VALIDATION_ERROR", "至少提供 monthlyBudgetMicros 或 hardCapEnabled", 422);
      if (hasBudget) {
        const budget = Number(body.monthlyBudgetMicros);
        if (!Number.isFinite(budget) || !Number.isInteger(budget) || budget < 1_000_000 || budget > 1_000_000_000_000) {
          throw new ApiException("VALIDATION_ERROR", "月预算需在 $1.00 – $1,000,000.00 之间", 422);
        }
      }
      if (hasToggle && typeof body.hardCapEnabled !== "boolean") {
        throw new ApiException("VALIDATION_ERROR", "hardCapEnabled 必须是布尔值", 422);
      }
      const nowStr = nowIso();
      await env.DB.prepare(
        `UPDATE billing_accounts SET
           monthly_budget_micros = COALESCE(?, monthly_budget_micros),
           hard_cap_enabled = COALESCE(?, hard_cap_enabled),
           updated_at = ?
         WHERE user_id = ?`,
      )
        .bind(
          hasBudget ? Math.round(Number(body.monthlyBudgetMicros)) : null,
          hasToggle ? (body.hardCapEnabled ? 1 : 0) : null,
          nowStr,
          auth.user.id,
        )
        .run();
      const { account, plan } = await loadBilling(env, auth.user.id);
      return jsonResponse({ account, plan, quota: quotaFor(account, plan) }, 200, env, request);
    }

    if (path === "/api/billing/topup" && method === "POST") {
      if (!config.demoMode) {
        throw new ApiException("NOT_IMPLEMENTED", "真实支付尚未接入：请通过支付提供商 Webhook 入账（见文档「支付方式设计」）", 501);
      }
      const body = await readJson<{ amountMicros?: number; provider?: string }>(request);
      const amount = Number(body.amountMicros);
      if (!Number.isInteger(amount) || amount < auth.plan.minTopupMicros || amount > 100_000_000) {
        throw new ApiException("VALIDATION_ERROR", "充值金额需为 $5 – $100 的整数微美元金额", 422);
      }
      const provider = body.provider;
      if (provider !== "crypto" && provider !== "paypal" && provider !== "card") {
        throw new ApiException("VALIDATION_ERROR", "provider 必须是 crypto、paypal 或 card", 422);
      }

      const now = new Date();
      const nowStr = now.toISOString();
      const paymentId = newId("pay");
      const upgrading = auth.account.planId === "trial";
      const periodEnd = addHoursIso(24 * 30, now);
      const newBalance = auth.account.balanceMicros + amount;

      const updateSql = upgrading
        ? `UPDATE billing_accounts SET
             plan_id = 'pro', balance_micros = ?, period_start = ?, period_end = ?,
             period_requests = 0, period_ingress_bytes = 0, period_egress_bytes = 0,
             period_cost_micros = 0, status = 'active', updated_at = ?
           WHERE user_id = ?`
        : `UPDATE billing_accounts SET
             balance_micros = balance_micros + ?, status = 'active', updated_at = ?
           WHERE user_id = ?`;
      const updateStmt = upgrading
        ? env.DB.prepare(updateSql).bind(newBalance, nowStr, periodEnd, nowStr, auth.user.id)
        : env.DB.prepare(updateSql).bind(amount, nowStr, auth.user.id);

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO payments (id, user_id, provider, provider_ref, amount_micros, currency, status, metadata, created_at, paid_at)
           VALUES (?, ?, ?, ?, ?, 'USD', 'paid', ?, ?, ?)`,
        ).bind(paymentId, auth.user.id, provider, `demo_${randomString(16)}`, amount, JSON.stringify({ mock: true }), nowStr, nowStr),
        updateStmt,
      ]);

      const { account, plan } = await loadBilling(env, auth.user.id);
      const payload: TopupResponse = {
        account,
        plan,
        quota: computeQuota(account, plan, now),
        payment: {
          id: paymentId,
          provider,
          amountMicros: amount,
          currency: "USD",
          status: "paid",
          createdAt: nowStr,
          paidAt: nowStr,
        },
      };
      return jsonResponse(payload, 200, env, request);
    }

    // ---- Custom domain lifecycle -------------------------------------------
    const customDomainMatch = /^\/api\/subdomains\/([^/]+)\/custom-domain(?:\/(verify))?$/.exec(path);
    if (customDomainMatch) {
      const subdomainId = decodeURIComponent(customDomainMatch[1]);
      const verify = Boolean(customDomainMatch[2]);
      const subRow = await env.DB.prepare("SELECT * FROM subdomains WHERE id = ? AND user_id = ?")
        .bind(subdomainId, auth.user.id)
        .first<CustomDomainRow>();
      if (!subRow) throw new ApiException("TUNNEL_NOT_FOUND", "子域名记录不存在", 404);

      if (!verify && method === "POST") {
        if (subRow.status !== "active") throw new ApiException("VALIDATION_ERROR", "只能为活跃子域名绑定自定义域名", 409);
        const body = await readJson<{ domain?: string }>(request);
        const domain = normalizeCustomDomain(body.domain || "");
        const validation = validateCustomDomain(domain, config.tunnelDomain);
        if (!validation.ok) throw new ApiException("VALIDATION_ERROR", validation.message, 422);
        const used = await env.DB.prepare("SELECT id FROM subdomains WHERE custom_domain = ? AND id <> ?")
          .bind(domain, subdomainId)
          .first<{ id: string }>();
        if (used) throw new ApiException("CUSTOM_DOMAIN_TAKEN", "该自定义域名已绑定到其他隧道", 409);

        const nowStr = nowIso();
        const token =
          subRow.custom_domain === domain && subRow.custom_domain_token ? subRow.custom_domain_token : `mtv_${randomString(24)}`;
        await env.DB.prepare(
          `UPDATE subdomains SET custom_domain = ?, custom_domain_status = 'pending', custom_domain_token = ?,
             custom_hostname_id = NULL, dns_error = NULL, updated_at = ? WHERE id = ?`,
        )
          .bind(domain, token, nowStr, subdomainId)
          .run();

        const sync = await syncCustomHostname(config, domain);
        if (!sync.ok) {
          await env.DB.batch([
            env.DB.prepare(
              "UPDATE subdomains SET custom_domain_status = 'failed', dns_error = ?, updated_at = ? WHERE id = ?",
            ).bind(sync.error, nowStr, subdomainId),
            env.DB.prepare(
              `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
               VALUES (?, ?, ?, ?, 'custom_domain_failed', ?, ?)`,
            ).bind(newId("evt"), subdomainId, subRow.subdomain, auth.user.id, JSON.stringify({ domain, error: sync.error }), nowStr),
          ]);
          throw new ApiException("DNS_SYNC_FAILED", sync.error, 502, { details: { domain, status: "failed" } });
        }
        await env.DB.batch([
          env.DB.prepare("UPDATE subdomains SET custom_hostname_id = ?, dns_error = NULL, updated_at = ? WHERE id = ?").bind(
            sync.id,
            nowStr,
            subdomainId,
          ),
          env.DB.prepare(
            `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
             VALUES (?, ?, ?, ?, 'custom_domain_provisioned', ?, ?)`,
          ).bind(newId("evt"), subdomainId, subRow.subdomain, auth.user.id, JSON.stringify({ domain }), nowStr),
        ]);
        const updated = await env.DB.prepare("SELECT * FROM subdomains WHERE id = ?").bind(subdomainId).first<SubdomainRow>();
        return jsonResponse(
          {
            subdomain: mapSubdomain(updated!),
            verification: {
              recordName: verificationRecordName(domain),
              recordType: "TXT",
              recordValue: token,
              cnameTarget: config.customDomainTarget,
            },
          },
          201,
          env,
          request,
        );
      }

      if (verify && method === "POST") {
        if (!subRow.custom_domain || !subRow.custom_domain_token) {
          throw new ApiException("VALIDATION_ERROR", "请先添加自定义域名", 409);
        }
        const domain = subRow.custom_domain;
        const nowStr = nowIso();
        const txt = await lookupTxtRecords(verificationRecordName(domain));
        if (!txt.ok) throw new ApiException("DNS_LOOKUP_FAILED", txt.error, 502);
        if (!txt.values.includes(subRow.custom_domain_token)) {
          const error = `未在 ${verificationRecordName(domain)} 检测到匹配的 TXT 值。请添加 TXT 记录后等待 DNS 生效再重试。`;
          await env.DB.prepare("UPDATE subdomains SET dns_error = ?, updated_at = ? WHERE id = ?").bind(error, nowStr, subdomainId).run();
          throw new ApiException("CUSTOM_DOMAIN_VERIFY_PENDING", error, 409, {
            details: {
              recordName: verificationRecordName(domain),
              recordType: "TXT",
              recordValue: subRow.custom_domain_token,
              cnameTarget: config.customDomainTarget,
            },
          });
        }

        let hostnameId = subRow.custom_hostname_id;
        if (!hostnameId) {
          const sync = await syncCustomHostname(config, domain);
          if (!sync.ok) {
            await env.DB.batch([
              env.DB.prepare(
                "UPDATE subdomains SET custom_domain_status = 'failed', dns_error = ?, updated_at = ? WHERE id = ?",
              ).bind(sync.error, nowStr, subdomainId),
              env.DB.prepare(
                `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
                 VALUES (?, ?, ?, ?, 'custom_domain_failed', ?, ?)`,
              ).bind(newId("evt"), subdomainId, subRow.subdomain, auth.user.id, JSON.stringify({ domain, error: sync.error }), nowStr),
            ]);
            throw new ApiException("DNS_SYNC_FAILED", sync.error, 502);
          }
          hostnameId = sync.id;
        }
        await env.DB.batch([
          env.DB.prepare(
            `UPDATE subdomains SET custom_domain_status = 'active', custom_hostname_id = ?, dns_error = NULL, updated_at = ?
             WHERE id = ?`,
          ).bind(hostnameId, nowStr, subdomainId),
          env.DB.prepare(
            `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
             VALUES (?, ?, ?, ?, 'custom_domain_verified', ?, ?)`,
          ).bind(newId("evt"), subdomainId, subRow.subdomain, auth.user.id, JSON.stringify({ domain }), nowStr),
        ]);
        const updated = await env.DB.prepare("SELECT * FROM subdomains WHERE id = ?").bind(subdomainId).first<SubdomainRow>();
        return jsonResponse({ subdomain: mapSubdomain(updated!), verification: null }, 200, env, request);
      }

      if (!verify && method === "DELETE") {
        if (subRow.custom_hostname_id) await removeCustomHostname(config, subRow.custom_hostname_id);
        const nowStr = nowIso();
        await env.DB.batch([
          env.DB.prepare(
            `UPDATE subdomains SET custom_domain = NULL, custom_domain_status = 'none', custom_domain_token = NULL,
               custom_hostname_id = NULL, dns_error = NULL, updated_at = ? WHERE id = ?`,
          ).bind(nowStr, subdomainId),
          env.DB.prepare(
            `INSERT INTO subdomain_events (id, subdomain_id, subdomain, user_id, event, metadata, created_at)
             VALUES (?, ?, ?, ?, 'custom_domain_removed', ?, ?)`,
          ).bind(newId("evt"), subdomainId, subRow.subdomain, auth.user.id, JSON.stringify({ domain: subRow.custom_domain }), nowStr),
        ]);
        return jsonResponse({ ok: true }, 200, env, request);
      }
    }

    throw new ApiException("NOT_FOUND", `接口不存在：${method} ${path}`, 404);
  } catch (err) {
    if (err instanceof ApiException) return errorResponse(err, env, request);
    console.error("Unhandled API error", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return errorResponse(new ApiException("INTERNAL_ERROR", `服务器内部错误：${message}`, 500), env, request);
  }
}
