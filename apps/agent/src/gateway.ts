import http from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  HOP_BY_HOP_HEADERS,
  isResponseMsg,
  type AgentToGateway,
  type ErrorMsg,
  type GatewayToAgent,
  type RegisterMsg,
  type RegisteredMsg,
  type RequestMsg,
  type ResponseMsg,
} from "./protocol.ts";

const PORT = Number(process.env.GATEWAY_PORT || 8788);
const CONTROL_PLANE = (process.env.CONTROL_PLANE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || "dev-internal-secret";
const LOCAL_DEV = /^(1|true)$/i.test(process.env.GATEWAY_LOCAL_DEV || "");
const MAX_BODY_BYTES = 20 * 1024 * 1024;

interface PendingRequest {
  resolve: (res: ResponseMsg) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface AgentConnection {
  tunnelId: string;
  subdomain: string;
  protocol: "http" | "ws" | "tcp";
  localPort: number;
  targetHost: string;
  ws: WebSocket;
  pending: Map<string, PendingRequest>;
  lastSeenAt: number;
  rttMs: number | null;
}

const connections = new Map<string, AgentConnection>();

function log(scope: string, message: string): void {
  console.log(`[gateway] ${new Date().toLocaleTimeString()} ${scope} ${message}`);
}

async function controlPlane(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const res = await fetch(`${CONTROL_PLANE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-secret": INTERNAL_SECRET },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

function reportUsage(tunnelId: string, event: Record<string, unknown>): void {
  void controlPlane("/internal/usage", { tunnelId, events: [event] }).catch(() => undefined);
}

function sendToAgent(ws: WebSocket, msg: GatewayToAgent): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function sendError(ws: WebSocket, code: string, message: string): void {
  sendToAgent(ws, { type: "error", code, message } satisfies ErrorMsg);
}

function closeAgentConnection(conn: AgentConnection, code: number, reason: string): void {
  for (const [id, pending] of conn.pending) {
    clearTimeout(pending.timer);
    pending.reject(new Error(`agent disconnected: ${reason}`));
    conn.pending.delete(id);
  }
  try {
    conn.ws.close(code, reason);
  } catch {
    conn.ws.terminate();
  }
}

function sendRequest(conn: AgentConnection, msg: RequestMsg, timeoutMs = 30_000): Promise<ResponseMsg> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      conn.pending.delete(msg.id);
      reject(new Error("agent response timeout"));
    }, timeoutMs);
    conn.pending.set(msg.id, { resolve, reject, timer });
    if (conn.ws.readyState !== WebSocket.OPEN) {
      clearTimeout(timer);
      conn.pending.delete(msg.id);
      reject(new Error("agent socket is not open"));
      return;
    }
    conn.ws.send(JSON.stringify(msg));
  });
}

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error("BODY_TOO_LARGE");
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function writeJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": body.length });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  if (url.pathname === "/health" && req.method === "GET") {
    writeJson(res, 200, {
      ok: true,
      mode: LOCAL_DEV ? "local-dev" : "control-plane",
      tunnels: [...connections.values()].map((c) => ({
        tunnelId: c.tunnelId,
        subdomain: c.subdomain,
        protocol: c.protocol,
        localTarget: `${c.targetHost}:${c.localPort}`,
        rttMs: c.rttMs,
        lastSeenAt: new Date(c.lastSeenAt).toISOString(),
      })),
    });
    return;
  }

  if (req.headers["x-modtunnel-internal-secret"] !== INTERNAL_SECRET) {
    writeJson(res, 401, { error: { code: "UNAUTHORIZED", message: "invalid x-modtunnel-internal-secret" } });
    return;
  }

  const tunnelId = String(req.headers["x-modtunnel-tunnel-id"] || "");
  const conn = tunnelId ? connections.get(tunnelId) : undefined;
  if (!conn) {
    writeJson(res, 530, { error: { code: "AGENT_OFFLINE", message: `no agent connected for tunnel ${tunnelId || "(missing header)"}` } });
    return;
  }
  if (conn.protocol === "tcp") {
    writeJson(res, 501, {
      error: {
        code: "TCP_LISTENER_NOT_IMPLEMENTED",
        message: "minimal reference gateway only forwards HTTP request/response; TCP uses the separate SNI listener described in docs",
      },
    });
    return;
  }

  const startedAt = Date.now();
  let body: Buffer;
  try {
    body = await readRequestBody(req);
  } catch (err) {
    writeJson(res, 413, { error: { code: "PAYLOAD_TOO_LARGE", message: err instanceof Error ? err.message : "body error" } });
    return;
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || lower.startsWith("x-modtunnel-") || lower === "cf-connecting-ip") continue;
    if (Array.isArray(value)) headers[lower] = value.join(", ");
    else if (typeof value === "string") headers[lower] = value;
  }

  const msg: RequestMsg = {
    type: "request",
    id: randomUUID(),
    method: req.method || "GET",
    path: `${url.pathname}${url.search}`,
    headers,
    bodyBase64: body.toString("base64"),
  };

  try {
    const agentRes = await sendRequest(conn, msg);
    const resBody = Buffer.from(agentRes.bodyBase64 || "", "base64");
    const responseHeaders: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(agentRes.headers || {})) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower) || lower === "content-encoding") continue;
      responseHeaders[lower] = value;
    }
    responseHeaders["content-length"] = resBody.length;
    responseHeaders["x-modtunnel-gateway"] = "modtunnel";
    res.writeHead(agentRes.status || 502, responseHeaders);
    res.end(resBody);

    const latencyMs = Date.now() - startedAt;
    log(
      "fwd",
      `${conn.subdomain} ${msg.method} ${url.pathname} -> ${agentRes.status} ${latencyMs}ms ${body.length}B/${resBody.length}B`,
    );
    reportUsage(conn.tunnelId, {
      method: msg.method,
      path: `${url.pathname}${url.search}`,
      statusCode: agentRes.status || 502,
      latencyMs,
      ingressBytes: body.length,
      egressBytes: resBody.length,
      ts: new Date().toISOString(),
      country: typeof req.headers["cf-ipcountry"] === "string" ? req.headers["cf-ipcountry"] : null,
      errorCode: agentRes.status >= 500 ? "LOCAL_UPSTREAM_ERROR" : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("err", `${conn.subdomain} ${msg.method} ${url.pathname} failed: ${message}`);
    writeJson(res, 502, { error: { code: "TUNNEL_FORWARD_FAILED", message } });
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws: WebSocket) => {
  let conn: AgentConnection | null = null;
  let token = "";
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let controlTimer: NodeJS.Timeout | null = null;
  let pingTimer: NodeJS.Timeout | null = null;
  let pingSentAt = 0;
  const registered = { value: false };

  const registerTimeout = setTimeout(() => {
    if (!registered.value) {
      sendError(ws, "REGISTER_TIMEOUT", "register message not received in time");
      ws.close(4000, "register timeout");
    }
  }, 10_000);

  const cleanup = () => {
    clearTimeout(registerTimeout);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (controlTimer) clearInterval(controlTimer);
    if (pingTimer) clearInterval(pingTimer);
    if (conn) {
      for (const [id, pending] of conn.pending) {
        clearTimeout(pending.timer);
        pending.reject(new Error("agent disconnected"));
        conn.pending.delete(id);
      }
      if (connections.get(conn.tunnelId) === conn) connections.delete(conn.tunnelId);
      if (!LOCAL_DEV) {
        void controlPlane("/internal/agent/disconnect", { tunnelId: conn.tunnelId }).catch(() => undefined);
      }
    }
  };

  ws.on("pong", () => {
    if (conn) {
      conn.lastSeenAt = Date.now();
      if (pingSentAt > 0) conn.rttMs = Date.now() - pingSentAt;
    }
  });

  ws.on("message", async (raw) => {
    let msg: AgentToGateway;
    try {
      msg = JSON.parse(raw.toString()) as AgentToGateway;
    } catch {
      return;
    }

    if (!registered.value) {
      if (msg.type !== "register") return;
      const reg = msg as RegisterMsg;
      token = reg.token;
      try {
        let config: { tunnelId: string; subdomain: string; protocol: "http" | "ws" | "tcp"; localPort: number; targetHost: string };

        if (LOCAL_DEV) {
          const tunnelId = reg.tunnelId || "tun_local";
          config = {
            tunnelId,
            subdomain: reg.subdomain || tunnelId,
            protocol: reg.protocol || "http",
            localPort: Number.isInteger(reg.localPort) ? Number(reg.localPort) : 3000,
            targetHost: reg.localHost || "127.0.0.1",
          };
        } else {
          const result = await controlPlane("/internal/agent/register", { token: reg.token, clientInfo: reg.clientInfo });
          const data = result.data as Partial<RegisteredMsg> & { allowed?: boolean; message?: string; reason?: string } | null;
          if (result.status !== 200 || !data?.allowed) {
            const code = result.status === 401 ? "INVALID_TUNNEL_TOKEN" : data?.reason || "TUNNEL_REJECTED";
            sendError(ws, code, data?.message || `control plane rejected registration (HTTP ${result.status})`);
            ws.close(result.status === 401 ? 4001 : 4003, "registration rejected");
            return;
          }
          config = {
            tunnelId: String(data.tunnelId),
            subdomain: String(data.subdomain),
            protocol: (data.protocol as "http" | "ws" | "tcp") || "http",
            localPort: Number(data.localPort) || 80,
            targetHost: String(data.targetHost || "127.0.0.1"),
          };
        }

        const previous = connections.get(config.tunnelId);
        if (previous && previous.ws !== ws) {
          closeAgentConnection(previous, 4002, "replaced by a newer agent connection");
          connections.delete(config.tunnelId);
        }

        conn = {
          ...config,
          ws,
          pending: new Map(),
          lastSeenAt: Date.now(),
          rttMs: null,
        };
        connections.set(config.tunnelId, conn);
        registered.value = true;
        clearTimeout(registerTimeout);
        log("reg", `${config.tunnelId} (${config.subdomain}) registered -> ${config.targetHost}:${config.localPort} ${config.protocol}`);

        sendToAgent(ws, {
          type: "registered",
          tunnelId: config.tunnelId,
          subdomain: config.subdomain,
          protocol: config.protocol,
          localPort: config.localPort,
          targetHost: config.targetHost,
        } satisfies RegisteredMsg);

        // Application heartbeat watchdog + RTT probe.
        heartbeatTimer = setInterval(() => {
          if (!conn) return;
          if (Date.now() - conn.lastSeenAt > 45_000) {
            log("hb", `${conn.tunnelId} heartbeat timeout`);
            ws.terminate();
            return;
          }
          pingSentAt = Date.now();
          try {
            ws.ping();
          } catch {
            // ignore
          }
        }, 15_000);

        // Keep control plane's tunnel status/last_seen fresh (production mode).
        if (!LOCAL_DEV) {
          const heartbeat = async () => {
            if (!conn) return;
            try {
              const result = await controlPlane("/internal/agent/register", {
                token,
                latencyMs: conn.rttMs,
                clientInfo: reg.clientInfo,
              });
              const data = result.data as { allowed?: boolean } | null;
              if (result.status !== 200 || !data?.allowed) {
                sendError(ws, "TUNNEL_DISABLED", "tunnel was disabled, expired or token rotated");
                ws.close(4003, "tunnel disabled");
              }
            } catch (err) {
              log("hb", `control plane heartbeat failed: ${err instanceof Error ? err.message : String(err)}`);
            }
          };
          void heartbeat();
          controlTimer = setInterval(() => void heartbeat(), 20_000);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sendError(ws, "REGISTER_FAILED", message);
        ws.close(1011, "register failed");
      }
      return;
    }

    if (!conn) return;
    conn.lastSeenAt = Date.now();

    if (msg.type === "heartbeat") {
      sendToAgent(ws, { type: "heartbeat_ack", ts: Date.now() });
      return;
    }
    if (isResponseMsg(msg)) {
      const pending = conn.pending.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        conn.pending.delete(msg.id);
        pending.resolve(msg);
      }
    }
  });

  ws.on("close", () => {
    if (conn) log("off", `${conn.tunnelId} disconnected`);
    cleanup();
  });

  ws.on("error", (err) => {
    log("err", `agent socket error: ${err.message}`);
  });
});

server.listen(PORT, () => {
  log("init", `gateway listening on :${PORT} (ws://127.0.0.1:${PORT}/ws), mode=${LOCAL_DEV ? "local-dev" : "control-plane"}`);
});
