import type { Env } from "./env";
import { getConfig } from "./env";
import { handleApi } from "./routes";
import { handleProxy } from "./proxy";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/internal/")) {
        return await handleApi(request, env, ctx);
      }
      return await handleProxy(request, env, getConfig(env));
    } catch (err) {
      console.error("Worker fatal error", err);
      return new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "服务器内部错误" } }), {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
  },
} satisfies ExportedHandler<Env>;
