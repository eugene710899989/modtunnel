import { computeQuota, quotaBlockedMessage, type Protocol } from "@modtunnel/shared";
import type { AppConfig, Env } from "./env";
import { loadBilling } from "./db";
import { htmlResponse } from "./http";

interface EdgeRouteRow {
  subdomain_id: string;
  subdomain: string;
  subdomain_status: string;
  user_id: string;
  tunnel_id: string | null;
  protocol: Protocol | null;
  enabled: number | null;
  tunnel_status: string | null;
  local_port: number | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderStatusPage(opts: {
  status: number;
  code: string;
  title: string;
  message: string;
  hint?: string;
  portalUrl: string;
}): Response {
  const body = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(opts.code)} · ${escapeHtml(opts.title)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #08090b; color: #f4f5f7;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
  .wrap { width: 100%; max-width: 560px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 600; letter-spacing: -0.02em; margin-bottom: 28px; color: #f4f5f7; text-decoration: none; }
  .mark { width: 28px; height: 28px; border-radius: 8px; background: #101418; border: 1px solid rgba(255,255,255,.12); display: grid; place-items: center; color: #74f2c8; font-family: ui-monospace, monospace; font-size: 13px; }
  .card { background: #0e1014; border: 1px solid rgba(255,255,255,.08); border-radius: 16px; padding: 32px; box-shadow: 0 24px 80px rgba(0,0,0,.45); }
  .code { display: inline-flex; align-items: center; gap: 8px; font: 500 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #ffd166; background: rgba(255,209,102,.08); border: 1px solid rgba(255,209,102,.22); padding: 7px 10px; border-radius: 999px; }
  h1 { font-size: 26px; letter-spacing: -0.03em; margin: 18px 0 10px; }
  p { color: #989ea8; line-height: 1.65; margin: 0 0 8px; font-size: 15px; }
  .hint { margin-top: 18px; padding: 14px 16px; border-radius: 10px; background: #12151a; border: 1px solid rgba(255,255,255,.06); color: #b6bcc6; font-size: 13px; line-height: 1.6; }
  .actions { margin-top: 24px; display: flex; gap: 10px; flex-wrap: wrap; }
  a.btn { display: inline-flex; align-items: center; justify-content: center; padding: 10px 16px; border-radius: 9px; font-size: 14px; font-weight: 500; text-decoration: none; }
  .primary { background: #74f2c8; color: #05130e; }
  .ghost { border: 1px solid rgba(255,255,255,.12); color: #e7e9ee; }
  .foot { margin-top: 20px; color: #5f6672; font-size: 12px; text-align: center; }
</style>
</head>
<body>
  <main class="wrap">
    <a class="brand" href="${escapeHtml(opts.portalUrl)}"><span class="mark">M</span> modtunnel</a>
    <section class="card">
      <span class="code">${opts.status} · ${escapeHtml(opts.code)}</span>
      <h1>${escapeHtml(opts.title)}</h1>
      <p>${escapeHtml(opts.message)}</p>
      ${opts.hint ? `<div class="hint">${escapeHtml(opts.hint)}</div>` : ""}
      <div class="actions">
        <a class="btn primary" href="${escapeHtml(opts.portalUrl)}/dashboard">打开 Dashboard</a>
        <a class="btn ghost" href="${escapeHtml(opts.portalUrl)}/docs">查看文档</a>
      </div>
    </section>
    <div class="foot">ModTunnel · ${escapeHtml(opts.code)}</div>
  </main>
</body>
</html>`;
  return htmlResponse(body, opts.status, { "X-Modtunnel-Edge": "modtunnel" });
}

function extractSubdomain(hostname: string, tunnelDomain: string): string | null {
  const suffix = `.${tunnelDomain}`;
  if (!hostname.endsWith(suffix)) return null;
  const label = hostname.slice(0, -suffix.length);
  if (!label || label.includes(".")) return null;
  return label;
}

export async function handleProxy(request: Request, env: Env, config: AppConfig): Promise<Response> {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const portalUrl = `https://${config.tunnelDomain}`;

  if (host === "localhost" || host === "127.0.0.1" || host === config.tunnelDomain || host === `api.${config.rootDomain}` || host.endsWith(".workers.dev")) {
    return htmlResponse("Not found", 404, { "Content-Type": "text/plain; charset=utf-8" });
  }

  const subdomain = extractSubdomain(host, config.tunnelDomain);
  let route: EdgeRouteRow | null = null;
  if (subdomain) {
    route =
      (await env.DB.prepare(
        `SELECT s.id AS subdomain_id, s.subdomain, s.status AS subdomain_status, s.user_id,
                t.id AS tunnel_id, t.protocol, t.enabled, t.status AS tunnel_status, t.local_port
         FROM subdomains s
         LEFT JOIN tunnels t ON t.id = s.tunnel_id
         WHERE s.subdomain = ?`,
      )
        .bind(subdomain)
        .first<EdgeRouteRow>()) || null;
  } else {
    route =
      (await env.DB.prepare(
        `SELECT s.id AS subdomain_id, s.subdomain, s.status AS subdomain_status, s.user_id,
                t.id AS tunnel_id, t.protocol, t.enabled, t.status AS tunnel_status, t.local_port
         FROM subdomains s
         LEFT JOIN tunnels t ON t.id = s.tunnel_id
         WHERE s.custom_domain = ? AND s.custom_domain_status = 'active'`,
      )
        .bind(host)
        .first<EdgeRouteRow>()) || null;
  }

  if (!route) {
    return renderStatusPage({
      status: 404,
      code: "TUNNEL_NOT_FOUND",
      title: "这条隧道不存在",
      message: "没有找到对应的子域名记录。请检查地址是否拼写正确，或该隧道是否已经被删除。",
      hint: "子域名在到期回收后会先进入固定的 12 小时冷却期，冷却期结束且被他人重新分配后才会指向新的 Agent。",
      portalUrl,
    });
  }

  if (route.subdomain_status !== "active") {
    return renderStatusPage({
      status: 410,
      code: "SUBDOMAIN_EXPIRED",
      title: "子域名已停止服务",
      message: `子域名 ${route.subdomain}.${config.tunnelDomain} 当前状态为 ${route.subdomain_status}，公网入口不会转发流量。`,
      hint:
        route.subdomain_status === "expired"
          ? "原用户可在 12 小时冷却期内重新分配；冷却期结束后该名称可能被其他人注册。"
          : "如为误封，请登录 Dashboard 联系支持。",
      portalUrl,
    });
  }

  if (!route.tunnel_id || route.enabled !== 1 || route.tunnel_status === "expired") {
    return renderStatusPage({
      status: 503,
      code: "TUNNEL_DISABLED",
      title: "隧道已被停用",
      message: "该隧道当前处于停用或过期状态，公网入口已暂停转发。",
      hint: "隧道所有者可以在 Dashboard 的隧道详情页重新启用隧道。",
      portalUrl,
    });
  }

  if (route.tunnel_status !== "online") {
    return renderStatusPage({
      status: 530,
      code: "AGENT_OFFLINE",
      title: "Agent 当前不在线",
      message: "公网入口是正常的，但本机 Agent 尚未连接到中继网关，因此请求无法送达。",
      hint: "在运行本地服务的机器上执行 `npx tsx apps/agent/src/cli.ts connect --token <你的 Token> --gateway <中继地址>`，或到 Dashboard 重新生成连接命令。",
      portalUrl,
    });
  }

  const { account, plan } = await loadBilling(env, route.user_id);
  const quota = computeQuota(account, plan);
  if (quota.blocked) {
    return renderStatusPage({
      status: 402,
      code: "PAYMENT_REQUIRED",
      title: "转发已自动暂停",
      message: quotaBlockedMessage(quota.blockedReason),
      hint:
        quota.blockedReason === "BUDGET_CAP_REACHED"
          ? "预算硬上限保护已触发：不会继续产生费用，也不会出现天价账单。提高预算或充值后立即恢复。"
          : "这是额度保护而不是欠费惩罚：充值或升级后，下一个请求即可恢复转发。",
      portalUrl,
    });
  }

  if (!config.ingressOrigin) {
    return renderStatusPage({
      status: 503,
      code: "INGRESS_NOT_CONFIGURED",
      title: "公网入口暂未就绪",
      message: "服务已经解析到这条隧道，但转发入口尚未配置完成，请稍后重试。",
      hint: "如果持续出现，请联系服务管理员。",
      portalUrl,
    });
  }

  const target = new URL(config.ingressOrigin);
  const basePath = target.pathname.replace(/\/+$/, "");
  target.pathname = `${basePath}${url.pathname}`;
  target.search = url.search;

  const headers = new Headers();
  for (const [key, value] of request.headers.entries()) {
    const lower = key.toLowerCase();
    if (lower === "host" || lower.startsWith("x-modtunnel-") || lower === "cf-connecting-ip") continue;
    headers.append(key, value);
  }
  headers.set("X-Modtunnel-Subdomain", route.subdomain);
  headers.set("X-Modtunnel-Tunnel-Id", route.tunnel_id);
  headers.set("X-Modtunnel-User-Id", route.user_id);
  headers.set("X-Modtunnel-Internal-Secret", config.internalSecret);
  headers.set("X-Forwarded-Host", host);
  headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));

  const isWebSocket = (request.headers.get("upgrade") || "").toLowerCase() === "websocket";
  try {
    if (isWebSocket) {
      // Return the upstream 101 response directly so the WebSocket upgrade survives.
      const upstream = await fetch(new Request(target.toString(), { method: request.method, headers }));
      return upstream;
    }
    const init: RequestInit = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;
    const upstream = await fetch(new Request(target.toString(), init));
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set("X-Modtunnel-Edge", "modtunnel");
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    return renderStatusPage({
      status: 502,
      code: "BAD_GATEWAY",
      title: "服务暂时不可用",
      message: "公网入口暂时无法连接到转发网关，请稍后重试。",
      hint: "客户端会自动重试；如果持续出现，请联系服务管理员。",
      portalUrl,
    });
  }
}
