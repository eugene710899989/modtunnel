#!/usr/bin/env -S npx tsx
import WebSocket from "ws";
import {
  HOP_BY_HOP_HEADERS,
  type AgentToGateway,
  type GatewayToAgent,
  type RegisteredMsg,
  type RequestMsg,
} from "./protocol.ts";

interface CliOptions {
  command: string;
  token: string;
  gateway: string;
  tunnelId?: string;
  localPort?: number;
  localHost?: string;
  protocol?: "http" | "ws" | "tcp";
  clientInfo?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const [command = "help", ...rest] = argv;
  const opts: CliOptions = { command, token: "", gateway: "ws://127.0.0.1:8788/ws" };
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    const value = rest[i + 1];
    if (!flag.startsWith("--")) continue;
    switch (flag) {
      case "--token":
        opts.token = value || "";
        i++;
        break;
      case "--gateway":
        opts.gateway = value || opts.gateway;
        i++;
        break;
      case "--tunnel":
        opts.tunnelId = value;
        i++;
        break;
      case "--local-port":
        opts.localPort = Number.parseInt(value || "", 10);
        i++;
        break;
      case "--local-host":
        opts.localHost = value;
        i++;
        break;
      case "--protocol":
        opts.protocol = value as CliOptions["protocol"];
        i++;
        break;
      case "--client-info":
        opts.clientInfo = value;
        i++;
        break;
      default:
        if (flag === "--help" || flag === "-h") opts.command = "help";
    }
  }
  return opts;
}

function printHelp(): void {
  console.log(`
modtunnel agent (minimal reference implementation)

Usage:
  modtunnel connect --token <tunnel-token> --gateway <ws-url> [options]

Options:
  --token <token>        Tunnel token from Dashboard (required)
  --gateway <ws-url>     Relay gateway WebSocket URL (default ws://127.0.0.1:8788/ws)
  --local-port <port>    Override local target port (local dev only)
  --local-host <host>    Override local target host (default 127.0.0.1)
  --tunnel <id>          Tunnel id (only with GATEWAY_LOCAL_DEV=1)
  --protocol <p>         http | ws | tcp (only with GATEWAY_LOCAL_DEV=1)

Examples:
  modtunnel connect --token mt_tun_xxx --gateway wss://relay.moddev.net/ws
  GATEWAY_LOCAL_DEV=1 npm run gateway
  npm run dev
`);
}

function safeJsonParse(raw: string): GatewayToAgent | null {
  try {
    return JSON.parse(raw) as GatewayToAgent;
  } catch {
    return null;
  }
}

async function forwardToLocal(msg: RequestMsg, registered: RegisteredMsg, localHostOverride?: string, localPortOverride?: number): Promise<void> {
  const host = localHostOverride || registered.targetHost || "127.0.0.1";
  const port = localPortOverride || registered.localPort;
  const target = `http://${host}:${port}${msg.path.startsWith("/") ? msg.path : `/${msg.path}`}`;
  const started = Date.now();
  const headers = new Headers();
  for (const [key, value] of Object.entries(msg.headers || {})) {
    if (HOP_BY_HOP_HEADERS.has(key.toLowerCase())) continue;
    headers.set(key, value);
  }
  const hasBody = msg.method !== "GET" && msg.method !== "HEAD" && msg.bodyBase64.length > 0;
  try {
    const res = await fetch(target, {
      method: msg.method,
      headers,
      body: hasBody ? Buffer.from(msg.bodyBase64, "base64") : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    const body = Buffer.from(await res.arrayBuffer());
    const responseHeaders: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) responseHeaders[key] = value;
    });
    return send({
      type: "response",
      id: msg.id,
      status: res.status,
      headers: responseHeaders,
      bodyBase64: body.toString("base64"),
    }, `${msg.method} ${msg.path} -> ${res.status} ${Date.now() - started}ms ${body.length}B`);
  } catch (err) {
    const body = Buffer.from(JSON.stringify({ error: { code: "LOCAL_UPSTREAM_UNREACHABLE", message: `无法连接本地服务 ${host}:${port}` } }));
    return send(
      {
        type: "response",
        id: msg.id,
        status: 502,
        headers: { "content-type": "application/json; charset=utf-8" },
        bodyBase64: body.toString("base64"),
      },
      `${msg.method} ${msg.path} -> 502 ${Date.now() - started}ms (${err instanceof Error ? err.message : "fetch failed"})`,
    );
  }
}

let socket: WebSocket | null = null;
let send = (_msg: AgentToGateway, _log?: string) => {};

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.command !== "connect" || !opts.token) {
    printHelp();
    process.exit(opts.command === "help" ? 0 : 1);
  }

  let registered: RegisteredMsg | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let lastAck = Date.now();
  let closing = false;
  let attempt = 0;

  const connect = () => {
    const ws = new WebSocket(opts.gateway);
    socket = ws;

    send = (msg, log) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify(msg));
      if (log) console.log(`[agent] ${new Date().toLocaleTimeString()}  ${log}`);
    };

    ws.on("open", () => {
      attempt = 0;
      console.log(`[agent] connected to gateway ${opts.gateway}`);
      send({
        type: "register",
        token: opts.token,
        ...(opts.tunnelId ? { tunnelId: opts.tunnelId } : {}),
        ...(opts.protocol ? { protocol: opts.protocol } : {}),
        ...(opts.localPort ? { localPort: opts.localPort } : {}),
        ...(opts.localHost ? { localHost: opts.localHost } : {}),
        clientInfo: opts.clientInfo || `${process.platform} ${process.arch} · node ${process.version}`,
      });
    });

    ws.on("message", (raw) => {
      const msg = safeJsonParse(raw.toString());
      if (!msg) return;
      switch (msg.type) {
        case "registered": {
          registered = msg;
          lastAck = Date.now();
          console.log(`[agent] registered tunnel ${msg.tunnelId}`);
          console.log(`[agent] public  https://${msg.subdomain}  →  local ${msg.targetHost}:${msg.localPort} (${msg.protocol})`);
          if (heartbeatTimer) clearInterval(heartbeatTimer);
          heartbeatTimer = setInterval(() => {
            if (Date.now() - lastAck > 60_000) {
              console.error("[agent] heartbeat timeout, reconnecting");
              ws.terminate();
              return;
            }
            send({ type: "heartbeat", ts: Date.now() });
          }, 15_000);
          break;
        }
        case "heartbeat_ack":
          lastAck = Date.now();
          break;
        case "request":
          if (registered) {
            void forwardToLocal(msg, registered, opts.localHost, opts.localPort);
          }
          break;
        case "error":
          console.error(`[agent] gateway error ${msg.code}: ${msg.message}`);
          break;
      }
    });

    ws.on("close", (code, reason) => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = null;
      registered = null;
      if (closing) return;
      console.warn(`[agent] disconnected (${code} ${reason.toString() || "no reason"})`);
      if (code === 4001 || code === 4003) {
        console.error("[agent] token rejected or tunnel disabled; not reconnecting");
        process.exit(1);
      }
      attempt += 1;
      const delay = Math.min(10_000, 1000 * 2 ** Math.min(attempt - 1, 3));
      console.log(`[agent] reconnecting in ${delay}ms...`);
      setTimeout(connect, delay);
    });

    ws.on("error", (err) => {
      console.error(`[agent] socket error: ${err.message}`);
    });
  };

  process.on("SIGINT", () => {
    closing = true;
    socket?.close(1000, "agent shutting down");
    process.exit(0);
  });

  connect();
}

void main();
