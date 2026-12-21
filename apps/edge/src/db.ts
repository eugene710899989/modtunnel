import {
  buildPublicHost,
  buildPublicUrl,
  calculateCostMicros,
  computeQuota,
  PLANS,
  type BillingAccountDTO,
  type Plan,
  type PlanId,
  type Protocol,
  type QuotaState,
  type SubdomainDTO,
  type SubdomainStatus,
  type TunnelDTO,
  type TunnelStatus,
  type UsageTotals,
  type UserDTO,
  type CustomDomainStatus,
} from "@modtunnel/shared";
import type { Env, AppConfig } from "./env";
import { ApiException, sha256Hex } from "./http";

export interface UserRow {
  id: string;
  email: string;
  name: string;
  status: "active" | "suspended";
  created_at: string;
  updated_at: string;
}

export interface ApiKeyAuthRow {
  key_id: string;
  key_prefix: string;
  key_expires_at: string | null;
  key_revoked_at: string | null;
  id: string;
  email: string;
  name: string;
  status: "active" | "suspended";
  user_created_at: string;
}

export interface AccountRow {
  id: string;
  user_id: string;
  plan_id: PlanId;
  trial_requests_limit: number;
  trial_bytes_limit: number;
  trial_started_at: string;
  trial_expires_at: string;
  balance_micros: number;
  period_start: string;
  period_end: string;
  period_requests: number;
  period_ingress_bytes: number;
  period_egress_bytes: number;
  period_cost_micros: number;
  monthly_budget_micros: number;
  hard_cap_enabled: number;
  status: "active" | "paused";
  created_at: string;
  updated_at: string;
}

export interface PlanRow {
  id: PlanId;
  name: string;
  tagline: string;
  price_per_million_requests_micros: number;
  price_per_gb_micros: number;
  included_requests: number;
  included_bytes: number;
  trial_days: number;
  max_tunnels: number;
  min_topup_micros: number;
  active: number;
}

export interface SubdomainRow {
  id: string;
  subdomain: string;
  user_id: string;
  tunnel_id: string | null;
  custom_domain: string | null;
  custom_domain_status: CustomDomainStatus;
  custom_domain_token: string | null;
  dns_error: string | null;
  status: SubdomainStatus;
  created_at: string;
  expires_at: string | null;
  released_at: string | null;
  cooldown_until: string | null;
  updated_at: string;
}

export interface TunnelRow {
  id: string;
  user_id: string;
  subdomain_id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  protocol: Protocol;
  local_port: number;
  target_ip: string;
  client_info: string | null;
  latency_ms: number | null;
  enabled: number;
  status: TunnelStatus;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JoinedTunnelRow extends TunnelRow {
  s_subdomain: string;
  s_status: SubdomainStatus;
  s_custom_domain: string | null;
  s_custom_domain_status: CustomDomainStatus;
  s_custom_domain_token: string | null;
  s_dns_error: string | null;
  s_created_at: string;
  s_expires_at: string | null;
  s_released_at: string | null;
  s_cooldown_until: string | null;
  today_requests: number;
  today_ingress_bytes: number;
  today_egress_bytes: number;
  today_cost_micros: number;
}

export interface AuthContext {
  user: UserDTO;
  account: BillingAccountDTO;
  plan: Plan;
  apiKeyId: string;
}

export function mapUser(row: UserRow): UserDTO {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapAccount(row: AccountRow): BillingAccountDTO {
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.plan_id,
    trialRequestsLimit: row.trial_requests_limit,
    trialBytesLimit: row.trial_bytes_limit,
    trialStartedAt: row.trial_started_at,
    trialExpiresAt: row.trial_expires_at,
    balanceMicros: row.balance_micros,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    periodRequests: row.period_requests,
    periodIngressBytes: row.period_ingress_bytes,
    periodEgressBytes: row.period_egress_bytes,
    periodCostMicros: row.period_cost_micros,
    monthlyBudgetMicros: row.monthly_budget_micros,
    hardCapEnabled: row.hard_cap_enabled === 1,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapPlan(row: PlanRow): Plan {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    pricePerMillionRequestsMicros: row.price_per_million_requests_micros,
    pricePerGbMicros: row.price_per_gb_micros,
    includedRequests: row.included_requests,
    includedBytes: row.included_bytes,
    trialDays: row.trial_days,
    maxTunnels: row.max_tunnels,
    minTopupMicros: row.min_topup_micros,
  };
}

export function mapSubdomain(row: Pick<SubdomainRow, "id" | "subdomain" | "status" | "custom_domain" | "custom_domain_status" | "custom_domain_token" | "dns_error" | "created_at" | "expires_at" | "released_at" | "cooldown_until">): SubdomainDTO {
  return {
    id: row.id,
    subdomain: row.subdomain,
    status: row.status,
    customDomain: row.custom_domain,
    customDomainStatus: row.custom_domain_status,
    customDomainToken: row.custom_domain_token,
    dnsError: row.dns_error,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    releasedAt: row.released_at,
    cooldownUntil: row.cooldown_until,
  };
}

export function mapJoinedTunnel(row: JoinedTunnelRow, config: AppConfig): TunnelDTO {
  const protocol = row.protocol;
  const usageToday: UsageTotals = {
    requests: row.today_requests || 0,
    ingressBytes: row.today_ingress_bytes || 0,
    egressBytes: row.today_egress_bytes || 0,
    bytes: (row.today_ingress_bytes || 0) + (row.today_egress_bytes || 0),
    costMicros: row.today_cost_micros || 0,
  };
  return {
    id: row.id,
    name: row.name,
    protocol,
    localPort: row.local_port,
    targetHost: row.target_ip,
    enabled: row.enabled === 1,
    status: row.status,
    latencyMs: row.latency_ms,
    clientInfo: row.client_info,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tokenPreview: row.token_prefix || "mt_tun_••••",
    publicHost: buildPublicHost(row.s_subdomain, config.tunnelDomain),
    publicUrl: buildPublicUrl(row.s_subdomain, protocol, config.tunnelDomain),
    usageToday,
    subdomain: {
      id: row.subdomain_id,
      subdomain: row.s_subdomain,
      status: row.s_status,
      customDomain: row.s_custom_domain,
      customDomainStatus: row.s_custom_domain_status,
      customDomainToken: row.s_custom_domain_token,
      dnsError: row.s_dns_error,
      createdAt: row.s_created_at,
      expiresAt: row.s_expires_at,
      releasedAt: row.s_released_at,
      cooldownUntil: row.s_cooldown_until,
    },
  };
}

export async function loadPlan(env: Env, planId: PlanId): Promise<Plan> {
  const row = await env.DB.prepare("SELECT * FROM plans WHERE id = ?").bind(planId).first<PlanRow>();
  if (!row) return PLANS[planId];
  return mapPlan(row);
}

export async function loadBilling(env: Env, userId: string): Promise<{ account: BillingAccountDTO; plan: Plan }> {
  const accountRow = await env.DB.prepare("SELECT * FROM billing_accounts WHERE user_id = ?").bind(userId).first<AccountRow>();
  if (!accountRow) throw new ApiException("INTERNAL_ERROR", "计费账户不存在", 500);
  const plan = await loadPlan(env, accountRow.plan_id);
  return { account: mapAccount(accountRow), plan };
}

export async function requireAuth(request: Request, env: Env, ctx: ExecutionContext): Promise<AuthContext> {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    throw new ApiException("UNAUTHORIZED", "缺少 Authorization: Bearer <API Key> 请求头", 401);
  }
  const rawKey = match[1].trim();
  if (!rawKey) throw new ApiException("UNAUTHORIZED", "API Key 为空", 401);

  const keyHash = await sha256Hex(rawKey);
  const row = await env.DB.prepare(
    `SELECT k.id AS key_id, k.key_prefix, k.expires_at AS key_expires_at, k.revoked_at AS key_revoked_at,
            u.id, u.email, u.name, u.status, u.created_at AS user_created_at
     FROM api_keys k
     JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = ?`,
  )
    .bind(keyHash)
    .first<ApiKeyAuthRow>();

  if (!row) throw new ApiException("INVALID_API_KEY", "API Key 无效", 401);
  if (row.key_revoked_at) throw new ApiException("API_KEY_REVOKED", "API Key 已被吊销", 401);
  const now = new Date().toISOString();
  if (row.key_expires_at && row.key_expires_at <= now) {
    throw new ApiException("API_KEY_EXPIRED", "API Key 已过期", 401);
  }
  if (row.status !== "active") throw new ApiException("ACCOUNT_SUSPENDED", "账户已被暂停，请联系支持", 403);

  const { account, plan } = await loadBilling(env, row.id);
  ctx.waitUntil(
    env.DB.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?")
      .bind(now, row.key_id)
      .run()
      .catch(() => undefined),
  );

  return {
    user: mapUser({
      id: row.id,
      email: row.email,
      name: row.name,
      status: row.status,
      created_at: row.user_created_at,
      updated_at: row.user_created_at,
    }),
    account,
    plan,
    apiKeyId: row.key_id,
  };
}

const JOINED_TUNNEL_SELECT = `
  SELECT t.*,
         s.subdomain AS s_subdomain,
         s.status AS s_status,
         s.custom_domain AS s_custom_domain,
         s.custom_domain_status AS s_custom_domain_status,
         s.custom_domain_token AS s_custom_domain_token,
         s.dns_error AS s_dns_error,
         s.created_at AS s_created_at,
         s.expires_at AS s_expires_at,
         s.released_at AS s_released_at,
         s.cooldown_until AS s_cooldown_until,
         COALESCE(u.requests, 0) AS today_requests,
         COALESCE(u.ingress_bytes, 0) AS today_ingress_bytes,
         COALESCE(u.egress_bytes, 0) AS today_egress_bytes,
         COALESCE(u.cost_micros, 0) AS today_cost_micros
  FROM tunnels t
  JOIN subdomains s ON s.id = t.subdomain_id
  LEFT JOIN usage_daily u ON u.user_id = t.user_id AND u.tunnel_id = t.id AND u.day = ?
`;

export async function listTunnels(env: Env, config: AppConfig, userId: string, now: Date = new Date()): Promise<TunnelDTO[]> {
  const day = now.toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    `${JOINED_TUNNEL_SELECT}
     WHERE t.user_id = ? AND t.status IN ('online', 'offline')
     ORDER BY CASE t.status WHEN 'online' THEN 0 ELSE 1 END, t.created_at DESC`,
  )
    .bind(day, userId)
    .all<JoinedTunnelRow>();
  return results.map((row) => mapJoinedTunnel(row, config));
}

export async function getTunnel(env: Env, config: AppConfig, userId: string, tunnelId: string, now: Date = new Date()): Promise<TunnelDTO> {
  const day = now.toISOString().slice(0, 10);
  const row = await env.DB.prepare(
    `${JOINED_TUNNEL_SELECT}
     WHERE t.user_id = ? AND t.id = ? AND t.status IN ('online', 'offline')`,
  )
    .bind(day, userId, tunnelId)
    .first<JoinedTunnelRow>();
  if (!row) throw new ApiException("TUNNEL_NOT_FOUND", "隧道不存在或已删除", 404);
  return mapJoinedTunnel(row, config);
}

export function quotaFor(account: BillingAccountDTO, plan: Plan, now: Date = new Date()): QuotaState {
  return computeQuota(account, plan, now);
}

export function estimateAccountCost(account: BillingAccountDTO, plan: Plan): number {
  return calculateCostMicros(account.periodRequests, account.periodIngressBytes + account.periodEgressBytes, plan);
}
