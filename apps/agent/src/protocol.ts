export interface RegisterMsg {
  type: "register";
  token: string;
  tunnelId?: string;
  subdomain?: string;
  protocol?: "http" | "ws" | "tcp";
  localPort?: number;
  localHost?: string;
  clientInfo?: string;
}

export interface RegisteredMsg {
  type: "registered";
  tunnelId: string;
  subdomain: string;
  protocol: "http" | "ws" | "tcp";
  localPort: number;
  targetHost: string;
}

export interface ErrorMsg {
  type: "error";
  code: string;
  message: string;
}

export interface RequestMsg {
  type: "request";
  id: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  bodyBase64: string;
}

export interface ResponseMsg {
  type: "response";
  id: string;
  status: number;
  headers: Record<string, string>;
  bodyBase64: string;
}

export interface HeartbeatMsg {
  type: "heartbeat";
  ts: number;
}

export interface HeartbeatAckMsg {
  type: "heartbeat_ack";
  ts: number;
}

export type AgentToGateway = RegisterMsg | ResponseMsg | HeartbeatMsg;
export type GatewayToAgent = RegisteredMsg | ErrorMsg | RequestMsg | HeartbeatAckMsg;

export const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

export function isResponseMsg(value: unknown): value is ResponseMsg {
  return Boolean(value && typeof value === "object" && (value as { type?: string }).type === "response");
}
