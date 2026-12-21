import type { ApiErrorBody } from "@modtunnel/shared";
import { publicConfig } from "./config";

export class ApiClientError extends Error {
  code: string;
  status: number;
  suggestions: string[];
  details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    status: number,
    suggestions?: string[],
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.suggestions = suggestions || [];
    this.details = details;
  }
}

interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const hasBody = options.body !== undefined;
  let res: Response;
  try {
    res = await fetch(`${publicConfig.edgeBase}${path}`, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${publicConfig.apiKey}`,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiClientError(
      "UNAVAILABLE",
      "无法连接服务。请确认本地 Demo 已启动（npm run dev，端口 8787）。",
      0,
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new ApiClientError(
      "UNAVAILABLE",
      `服务返回了非 JSON 响应（HTTP ${res.status}）。请确认本地 Demo 已启动并完成数据初始化。`,
      res.status,
    );
  }

  const data = (await res.json().catch(() => null)) as T | ApiErrorBody | null;
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error;
    throw new ApiClientError(
      err?.code || "HTTP_ERROR",
      err?.message || `请求失败（HTTP ${res.status}）`,
      res.status,
      err?.suggestions,
      err?.details,
    );
  }
  return data as T;
}
