import type { AppConfig, Env } from "./env";
import { getConfig } from "./env";

const encoder = new TextEncoder();
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export class ApiException extends Error {
  code: string;
  status: number;
  suggestions?: string[];
  details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    status = 400,
    extra?: { suggestions?: string[]; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "ApiException";
    this.code = code;
    this.status = status;
    this.suggestions = extra?.suggestions;
    this.details = extra?.details;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function addHoursIso(hours: number, base: Date = new Date()): string {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

export function addDaysIso(days: number, base: Date = new Date()): string {
  return new Date(base.getTime() + days * 86_400_000).toISOString();
}

export function randomString(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += BASE62[bytes[i] % BASE62.length];
  return out;
}

export function randomHex(bytes: number): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newId(prefix: string): string {
  return `${prefix}_${randomHex(10)}`;
}

export function newTunnelToken(): { raw: string; prefix: string } {
  const raw = `mt_tun_${randomString(36)}`;
  return { raw, prefix: `${raw.slice(0, 11)}…` };
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function corsHeaders(config: AppConfig, request?: Request): Record<string, string> {
  const origin = request?.headers.get("Origin");
  let allowOrigin = config.webOrigin;
  if (config.webOrigin !== "*" && origin && origin === config.webOrigin) allowOrigin = origin;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function jsonResponse(
  data: unknown,
  status: number,
  env: Env,
  request?: Request,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(getConfig(env), request),
      ...extraHeaders,
    },
  });
}

export function errorResponse(err: ApiException, env: Env, request?: Request): Response {
  return jsonResponse(
    {
      error: {
        code: err.code,
        message: err.message,
        ...(err.suggestions?.length ? { suggestions: err.suggestions } : {}),
        ...(err.details ? { details: err.details } : {}),
      },
    },
    err.status,
    env,
    request,
  );
}

export function htmlResponse(html: string, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiException("VALIDATION_ERROR", "请求体必须是合法的 JSON", 400);
  }
}

export function requireInternal(request: Request, config: AppConfig): void {
  const provided = request.headers.get("x-internal-secret") || "";
  if (!config.internalSecret || provided !== config.internalSecret) {
    throw new ApiException("UNAUTHORIZED", "内部接口鉴权失败", 401);
  }
}
