export const BYTES_PER_GB = 1_000_000_000;
export const MICROS_PER_USD = 1_000_000;

export const SUBDOMAIN_MIN_LENGTH = 3;
export const SUBDOMAIN_MAX_LENGTH = 32;
export const SUBDOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/;

export const DEFAULT_ROOT_DOMAIN = "moddev.net";
export const DEFAULT_TUNNEL_DOMAIN = "tunnel.moddev.net";
export const DEFAULT_RELAY_URL = "wss://relay.moddev.net/ws";
export const CUSTOM_DOMAIN_TARGET = "customers.tunnel.moddev.net";

export const DEFAULT_COOLDOWN_HOURS = 12;
export const USAGE_RETENTION_DAYS = 30;

export const TTL_OPTIONS = [
  { hours: 24, label: "24 小时", hint: "临时演示" },
  { hours: 168, label: "7 天", hint: "推荐" },
  { hours: 720, label: "30 天", hint: "长期服务" },
] as const;

export const TOPUP_OPTIONS_MICROS = [5_000_000, 10_000_000, 25_000_000, 50_000_000] as const;
export const DEFAULT_MONTHLY_BUDGET_MICROS = 10_000_000;
export const MAX_TTL_HOURS = 24 * 90;
export const MAX_TUNNELS_TRIAL = 5;
export const MAX_TUNNELS_PRO = 25;

export const INFRA_RESERVED = [
  "www", "api", "admin", "blog", "tools", "assets", "mail", "ns", "dns", "tunnel",
  "docs", "status", "app", "dashboard", "cdn", "relay", "gateway", "ingress", "pay",
  "billing", "auth", "login", "signup", "support", "help", "about", "terms", "privacy",
  "security", "abuse", "root", "system", "internal", "staging", "dev", "test", "demo",
  "ftp", "smtp", "imap", "pop", "mx", "autodiscover", "wildcard", "custom", "edge",
  "ws", "wss", "tcp", "http", "https", "vpn", "proxy", "cname", "txt", "register",
  "registry", "console", "portal", "account", "accounts", "sso", "oauth", "webhook",
  "webhooks", "static", "img", "images", "video", "files", "download", "upload", "push",
  "notify", "notification", "monitor", "metrics", "grafana", "prometheus", "analytics",
  "logs", "trace", "sentry", "git", "github", "gitlab", "npm", "pypi", "docker", "packages",
  "repo", "ci", "cd", "build", "deploy", "preview", "sandbox", "beta", "alpha", "lab",
  "labs", "play", "playground", "example", "examples", "sample", "samples", "localhost",
  "invalid", "null", "undefined", "www2", "mta-sts", "autoconfig", "moddev", "modtunnel",
  "paypal", "stripe", "apple", "icloud", "google", "gmail", "microsoft", "outlook",
  "amazon", "cloudflare", "facebook", "instagram", "whatsapp", "netflix", "telegram",
  "discord", "binance", "coinbase", "metamask", "verify", "signin", "secure", "update",
  "invoice", "payment", "payments", "checkout", "bank", "official", "helpdesk", "webmail",
  "recovery", "password", "reset", "confirm", "wallet", "metamask",
] as const;

export const SENSITIVE_TOKENS = [
  "paypal", "stripe", "apple", "icloud", "google", "gmail", "microsoft", "outlook",
  "amazon", "cloudflare", "github", "gitlab", "facebook", "instagram", "whatsapp", "meta",
  "netflix", "telegram", "discord", "binance", "coinbase", "metamask", "wallet",
  "login", "signin", "sign-in", "verify", "verification", "secure", "security", "account",
  "accounts", "update", "support", "billing", "invoice", "payment", "payments", "checkout",
  "bank", "banking", "sso", "oauth", "auth", "admin", "administrator", "official",
  "helpdesk", "webmail", "recovery", "password", "reset", "confirm", "authentication",
] as const;

export const SENSITIVE_BRAND_SUBSTRINGS = [
  "paypal", "stripe", "apple", "icloud", "google", "gmail", "microsoft", "outlook",
  "amazon", "cloudflare", "github", "gitlab", "facebook", "instagram", "whatsapp",
  "netflix", "telegram", "discord", "binance", "coinbase", "metamask",
] as const;

export type Protocol = "http" | "ws" | "tcp";
export type TunnelStatus = "online" | "offline" | "expired";
export type SubdomainStatus = "active" | "expired" | "reserved" | "suspended";
export type CustomDomainStatus = "none" | "pending" | "active" | "failed";
export type PlanId = "trial" | "pro";
export type AccountPlanId = PlanId;

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  pricePerMillionRequestsMicros: number;
  pricePerGbMicros: number;
  includedRequests: number;
  includedBytes: number;
  trialDays: number;
  maxTunnels: number;
  minTopupMicros: number;
}

export const PLANS: Record<PlanId, Plan> = {
  trial: {
    id: "trial",
    name: "Free Trial",
    tagline: "14 天免费试用，无需绑定支付方式",
    pricePerMillionRequestsMicros: 200_000,
    pricePerGbMicros: 50_000,
    includedRequests: 1_000_000,
    includedBytes: 10_000_000_000,
    trialDays: 14,
    maxTunnels: MAX_TUNNELS_TRIAL,
    minTopupMicros: 5_000_000,
  },
  pro: {
    id: "pro",
    name: "Pay as you go",
    tagline: "按真实用量计费，可设置预算硬上限",
    pricePerMillionRequestsMicros: 200_000,
    pricePerGbMicros: 50_000,
    includedRequests: 0,
    includedBytes: 0,
    trialDays: 0,
    maxTunnels: MAX_TUNNELS_PRO,
    minTopupMicros: 5_000_000,
  },
};

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  status: "active" | "suspended";
  createdAt: string;
}

export interface BillingAccountDTO {
  id: string;
  userId: string;
  planId: PlanId;
  trialRequestsLimit: number;
  trialBytesLimit: number;
  trialStartedAt: string;
  trialExpiresAt: string;
  balanceMicros: number;
  periodStart: string;
  periodEnd: string;
  periodRequests: number;
  periodIngressBytes: number;
  periodEgressBytes: number;
  periodCostMicros: number;
  monthlyBudgetMicros: number;
  hardCapEnabled: boolean;
  status: "active" | "paused";
  createdAt: string;
  updatedAt: string;
}

export type QuotaBlockedReason =
  | "TRIAL_EXPIRED"
  | "TRIAL_REQUESTS_EXHAUSTED"
  | "TRIAL_TRAFFIC_EXHAUSTED"
  | "BALANCE_EXHAUSTED"
  | "BUDGET_CAP_REACHED";

export interface QuotaState {
  planId: PlanId;
  periodStart: string;
  periodEnd: string;
  periodRequests: number;
  periodBytes: number;
  periodIngressBytes: number;
  periodEgressBytes: number;
  periodCostMicros: number;
  usedPct: number;
  status: "ok" | "warning" | "blocked";
  blocked: boolean;
  blockedReason: QuotaBlockedReason | null;
  trial: {
    requestsLimit: number;
    bytesLimit: number;
    requestsPct: number;
    bytesPct: number;
    timePct: number;
    remainingRequests: number;
    remainingBytes: number;
    expiresAt: string;
    expired: boolean;
    daysLeft: number;
  } | null;
  pro: {
    balanceMicros: number;
    monthlyBudgetMicros: number;
    hardCapEnabled: boolean;
    budgetPct: number;
    budgetRemainingMicros: number;
  } | null;
}

export interface SubdomainDTO {
  id: string;
  subdomain: string;
  status: SubdomainStatus;
  customDomain: string | null;
  customDomainStatus: CustomDomainStatus;
  customDomainToken: string | null;
  dnsError: string | null;
  createdAt: string;
  expiresAt: string | null;
  releasedAt: string | null;
  cooldownUntil: string | null;
}

export interface UsageTotals {
  requests: number;
  ingressBytes: number;
  egressBytes: number;
  bytes: number;
  costMicros: number;
}

export interface TunnelDTO {
  id: string;
  name: string;
  protocol: Protocol;
  localPort: number;
  targetHost: string;
  enabled: boolean;
  status: TunnelStatus;
  latencyMs: number | null;
  clientInfo: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  tokenPreview: string;
  publicHost: string;
  publicUrl: string;
  subdomain: SubdomainDTO;
  usageToday: UsageTotals;
}

export interface UsagePoint {
  bucket: string;
  label?: string;
  requests: number;
  ingressBytes: number;
  egressBytes: number;
  bytes: number;
  costMicros: number;
}

export interface Diagnostic {
  id: string;
  label: string;
  status: "ok" | "warn" | "error";
  detail: string;
}

export interface TunnelDetailResponse {
  tunnel: TunnelDTO;
  quota: QuotaState;
  diagnostics: Diagnostic[];
}

export interface DashboardResponse {
  user: UserDTO;
  account: BillingAccountDTO;
  plan: Plan;
  quota: QuotaState;
  metrics: {
    onlineTunnels: number;
    totalTunnels: number;
    monthRequests: number;
    monthBytes: number;
    monthCostMicros: number;
    todayRequests: number;
    todayBytes: number;
  };
  series: {
    hour: UsagePoint[];
    day: UsagePoint[];
  };
  tunnels: TunnelDTO[];
}

export type SubdomainAvailabilityReason =
  | "available"
  | "invalid"
  | "reserved"
  | "sensitive"
  | "taken"
  | "cooldown"
  | "suspended";

export interface CheckSubdomainResponse {
  subdomain: string;
  available: boolean;
  reason: SubdomainAvailabilityReason;
  message: string;
  suggestions: string[];
  cooldownUntil?: string | null;
}

export interface CreateTunnelRequest {
  mode: "random" | "custom";
  subdomain?: string;
  protocol: Protocol;
  localPort: number;
  targetHost?: string;
  ttlHours: number;
  name?: string;
}

export interface CreateTunnelResponse {
  tunnel: TunnelDTO;
  token: string;
  command: string;
  publicUrl: string;
  customDomainWarning?: string;
}

export interface RotateTokenResponse {
  tunnel: TunnelDTO;
  token: string;
  command: string;
}

export interface UsageBreakdownRow {
  day: string;
  tunnelId: string;
  tunnelName: string;
  subdomain: string;
  requests: number;
  ingressBytes: number;
  egressBytes: number;
  bytes: number;
  costMicros: number;
}

export interface BillingResponse {
  user: UserDTO;
  account: BillingAccountDTO;
  plan: Plan;
  quota: QuotaState;
  breakdown: UsageBreakdownRow[];
  payments: PaymentDTO[];
}

export interface PaymentDTO {
  id: string;
  provider: string;
  amountMicros: number;
  currency: string;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export interface TopupRequest {
  amountMicros: number;
  provider: "crypto" | "paypal" | "card";
}

export interface TopupResponse {
  account: BillingAccountDTO;
  plan: Plan;
  quota: QuotaState;
  payment: PaymentDTO;
}

export interface ReclaimResponse {
  checked: number;
  reclaimed: number;
  cooldownHours: number;
  subdomains: Array<{ id: string; subdomain: string; cooldownUntil: string }>;
  retention: {
    days: number;
    usageHourlyDeleted: number;
    usageDailyDeleted: number;
  };
  ranAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    suggestions?: string[];
    details?: Record<string, unknown>;
  };
}

export function normalizeSubdomain(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateSubdomainSyntax(name: string): { ok: true } | { ok: false; message: string } {
  if (name.length < SUBDOMAIN_MIN_LENGTH || name.length > SUBDOMAIN_MAX_LENGTH) {
    return { ok: false, message: `长度需为 ${SUBDOMAIN_MIN_LENGTH}–${SUBDOMAIN_MAX_LENGTH} 个字符` };
  }
  if (!/^[a-z0-9-]+$/.test(name)) {
    return { ok: false, message: "只能包含小写字母、数字和连字符" };
  }
  if (name.startsWith("-") || name.endsWith("-")) {
    return { ok: false, message: "不能以连字符开头或结尾" };
  }
  if (!SUBDOMAIN_REGEX.test(name)) {
    return { ok: false, message: "子域名格式不正确" };
  }
  return { ok: true };
}

export function findSensitiveReason(name: string): string | null {
  if (name.startsWith("xn--")) return "不支持 Punycode 前缀";
  const tokens = name.split("-");
  for (const token of tokens) {
    if ((SENSITIVE_TOKENS as readonly string[]).includes(token)) {
      return `包含受保护关键词「${token}」`;
    }
  }
  for (const brand of SENSITIVE_BRAND_SUBSTRINGS) {
    if (name.includes(brand)) return `包含受保护品牌词「${brand}」`;
  }
  return null;
}

export function buildPublicHost(subdomain: string, tunnelDomain = DEFAULT_TUNNEL_DOMAIN): string {
  return `${subdomain}.${tunnelDomain}`;
}

export function buildPublicUrl(subdomain: string, protocol: Protocol, tunnelDomain = DEFAULT_TUNNEL_DOMAIN): string {
  const scheme = protocol === "http" || protocol === "ws" ? (protocol === "ws" ? "wss" : "https") : "tcp";
  return scheme === "tcp" ? `tcp://${subdomain}.${tunnelDomain}:443` : `${scheme}://${subdomain}.${tunnelDomain}`;
}

export function buildConnectCommand(token: string, relayUrl = DEFAULT_RELAY_URL): string {
  return `npx tsx apps/agent/src/cli.ts connect --token ${token} --gateway ${relayUrl}`;
}

export function calculateCostMicros(requests: number, bytes: number, plan: Pick<Plan, "pricePerMillionRequestsMicros" | "pricePerGbMicros">): number {
  const requestCost = (requests / 1_000_000) * plan.pricePerMillionRequestsMicros;
  const trafficCost = (bytes / BYTES_PER_GB) * plan.pricePerGbMicros;
  return Math.round(requestCost + trafficCost);
}

export function computeQuota(account: BillingAccountDTO, plan: Plan, now: Date = new Date()): QuotaState {
  const periodBytes = account.periodIngressBytes + account.periodEgressBytes;
  const base = {
    planId: account.planId,
    periodStart: account.periodStart,
    periodEnd: account.periodEnd,
    periodRequests: account.periodRequests,
    periodBytes,
    periodIngressBytes: account.periodIngressBytes,
    periodEgressBytes: account.periodEgressBytes,
    periodCostMicros: account.periodCostMicros,
  };

  if (account.planId === "trial") {
    const requestsPct = account.trialRequestsLimit > 0 ? (account.periodRequests / account.trialRequestsLimit) * 100 : 0;
    const bytesPct = account.trialBytesLimit > 0 ? (periodBytes / account.trialBytesLimit) * 100 : 0;
    const startMs = Date.parse(account.trialStartedAt);
    const endMs = Date.parse(account.trialExpiresAt);
    const nowMs = now.getTime();
    const timePct = endMs > startMs ? Math.min(100, Math.max(0, ((nowMs - startMs) / (endMs - startMs)) * 100)) : 100;
    const expired = nowMs >= endMs;
    const daysLeft = Math.max(0, Math.ceil((endMs - nowMs) / 86_400_000));
    const blockedReason: QuotaBlockedReason | null = expired
      ? "TRIAL_EXPIRED"
      : account.periodRequests >= account.trialRequestsLimit
        ? "TRIAL_REQUESTS_EXHAUSTED"
        : periodBytes >= account.trialBytesLimit
          ? "TRIAL_TRAFFIC_EXHAUSTED"
          : null;
    const usedPct = Math.max(requestsPct, bytesPct);
    return {
      ...base,
      usedPct,
      status: blockedReason ? "blocked" : usedPct >= 80 || timePct >= 90 ? "warning" : "ok",
      blocked: Boolean(blockedReason),
      blockedReason,
      trial: {
        requestsLimit: account.trialRequestsLimit,
        bytesLimit: account.trialBytesLimit,
        requestsPct,
        bytesPct,
        timePct,
        remainingRequests: Math.max(0, account.trialRequestsLimit - account.periodRequests),
        remainingBytes: Math.max(0, account.trialBytesLimit - periodBytes),
        expiresAt: account.trialExpiresAt,
        expired,
        daysLeft,
      },
      pro: null,
    };
  }

  const budgetPct = account.monthlyBudgetMicros > 0 ? (account.periodCostMicros / account.monthlyBudgetMicros) * 100 : 0;
  const budgetBlocked = account.hardCapEnabled && account.monthlyBudgetMicros > 0 && account.periodCostMicros >= account.monthlyBudgetMicros;
  const balanceBlocked = account.balanceMicros <= 0;
  const blockedReason: QuotaBlockedReason | null = balanceBlocked
    ? "BALANCE_EXHAUSTED"
    : budgetBlocked
      ? "BUDGET_CAP_REACHED"
      : null;
  return {
    ...base,
    usedPct: budgetPct,
    status: blockedReason ? "blocked" : budgetPct >= 80 ? "warning" : "ok",
    blocked: Boolean(blockedReason),
    blockedReason,
    trial: null,
    pro: {
      balanceMicros: account.balanceMicros,
      monthlyBudgetMicros: account.monthlyBudgetMicros,
      hardCapEnabled: account.hardCapEnabled,
      budgetPct,
      budgetRemainingMicros: Math.max(0, account.monthlyBudgetMicros - account.periodCostMicros),
    },
  };
}

export function quotaBlockedMessage(reason: QuotaBlockedReason | null): string {
  switch (reason) {
    case "TRIAL_EXPIRED":
      return "免费试用已到期，请充值后继续使用。";
    case "TRIAL_REQUESTS_EXHAUSTED":
      return "免费试用请求额度已用完，请充值后继续使用。";
    case "TRIAL_TRAFFIC_EXHAUSTED":
      return "免费试用流量额度已用完，请充值后继续使用。";
    case "BALANCE_EXHAUSTED":
      return "账户余额已用完，请充值后继续使用。";
    case "BUDGET_CAP_REACHED":
      return "已达到本月预算硬上限，转发已自动暂停。";
    default:
      return "当前账户无法继续转发流量。";
  }
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1000)), units.length - 1);
  const value = bytes / 1000 ** index;
  const fixed = index === 0 ? 0 : value >= 100 ? 0 : digits;
  return `${value.toFixed(fixed)} ${units[index]}`;
}

export function formatRequests(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${m >= 100 ? m.toFixed(0) : m.toFixed(2)}M`;
  }
  if (value >= 1_000) {
    const k = value / 1_000;
    return `${k >= 100 ? k.toFixed(0) : k.toFixed(1)}K`;
  }
  return String(Math.round(value));
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value || 0));
}

export function formatUsdMicros(micros: number, precise = false): string {
  const value = (micros || 0) / MICROS_PER_USD;
  const small = Math.abs(value) > 0 && Math.abs(value) < 0.01;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: precise || small ? 4 : 2,
    maximumFractionDigits: precise || small ? 4 : 2,
  }).format(value);
}

export function formatPriceMicros(micros: number): string {
  return formatUsdMicros(micros);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(d) + " UTC";
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
}

export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "从未";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "从未";
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < 10) return "刚刚";
  if (seconds < 60) return `${seconds} 秒前`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

export function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isValidTargetHost(host: string): boolean {
  if (!host || host.length > 253) return false;
  return /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/.test(host);
}

export function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}
