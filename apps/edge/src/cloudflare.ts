import type { AppConfig } from "./env";

const DOMAIN_REGEX = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeCustomDomain(raw: string): string {
  let value = raw.trim().toLowerCase();
  if (value.includes("://")) {
    try {
      value = new URL(value).hostname.toLowerCase();
    } catch {
      return "";
    }
  }
  return value.replace(/\.$/, "").replace(/\/.*$/, "");
}

export function validateCustomDomain(domain: string, tunnelDomain: string): { ok: true } | { ok: false; message: string } {
  if (!DOMAIN_REGEX.test(domain)) return { ok: false, message: "请输入完整域名，例如 app.example.com" };
  if (domain === tunnelDomain || domain.endsWith(`.${tunnelDomain}`)) {
    return { ok: false, message: `不能使用平台自身域名（*.${tunnelDomain}）作为自定义域名` };
  }
  if (domain === "localhost" || domain.endsWith(".local")) {
    return { ok: false, message: "不支持本地域名" };
  }
  return { ok: true };
}

export function verificationRecordName(domain: string): string {
  return `_modtunnel-verify.${domain}`;
}

export async function lookupTxtRecords(name: string): Promise<{ ok: true; values: string[] } | { ok: false; error: string }> {
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, {
      headers: { Accept: "application/dns-json" },
    });
    if (!res.ok) return { ok: false, error: `DNS 查询失败（HTTP ${res.status}）` };
    const data = (await res.json()) as { Answer?: Array<{ data?: string }> };
    const values = (data.Answer || [])
      .map((a) => (a.data || "").replace(/^"+|"+$/g, "").replace(/\\"/g, '"'))
      .filter(Boolean);
    return { ok: true, values };
  } catch (err) {
    return { ok: false, error: `DNS 查询异常：${err instanceof Error ? err.message : String(err)}` };
  }
}

export async function syncCustomHostname(
  config: AppConfig,
  domain: string,
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  if (!config.cfZoneId || !config.cfApiToken) {
    console.error("[custom-domain] certificate provider credentials are not configured");
    return {
      ok: false,
      error: "自定义域名证书签发服务暂不可用，请稍后重试或联系支持。",
    };
  }
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${config.cfZoneId}/custom_hostnames`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.cfApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        hostname: domain,
        ssl: {
          method: "txt",
          type: "dv",
          settings: { min_tls_version: "1.2", tls_1_3: "on" },
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      result?: { id?: string };
      errors?: Array<{ message?: string; code?: number }>;
    };
    if (!res.ok || !data.success) {
      const reason = data.errors?.map((e) => `${e.code ?? ""} ${e.message ?? ""}`.trim()).filter(Boolean).join("; ");
      console.error(`[custom-domain] certificate sync failed: HTTP ${res.status}${reason ? ` (${reason})` : ""}`);
      return { ok: false, error: "证书签发服务暂时不可用，请稍后重试。" };
    }
    return { ok: true, id: data.result?.id ?? null };
  } catch (err) {
    console.error(`[custom-domain] certificate sync error: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, error: "证书签发服务连接异常，请稍后重试。" };
  }
}

export async function removeCustomHostname(config: AppConfig, hostnameId: string): Promise<void> {
  if (!config.cfZoneId || !config.cfApiToken || !hostnameId) return;
  try {
    await fetch(`https://api.cloudflare.com/client/v4/zones/${config.cfZoneId}/custom_hostnames/${hostnameId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${config.cfApiToken}` },
    });
  } catch {
    // Best-effort cleanup; the DB state is the source of truth for routing.
  }
}
