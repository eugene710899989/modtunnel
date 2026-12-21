import type { Protocol, TunnelDTO } from "@modtunnel/shared";

type DotTone = "online" | "offline" | "warning" | "danger" | "info";
type BadgeTone = "default" | "secondary" | "outline" | "success" | "warning" | "danger" | "info";

export function protocolLabel(protocol: Protocol): string {
  if (protocol === "http") return "HTTPS";
  if (protocol === "ws") return "WSS";
  return "TCP";
}

export function protocolTone(protocol: Protocol): BadgeTone {
  if (protocol === "http") return "default";
  if (protocol === "ws") return "info";
  return "secondary";
}

export function tunnelDisplay(tunnel: Pick<TunnelDTO, "status" | "enabled">): {
  label: string;
  dot: DotTone;
  ping: boolean;
  badge: BadgeTone;
} {
  if (!tunnel.enabled && tunnel.status !== "expired") {
    return { label: "已停用", dot: "warning", ping: false, badge: "warning" };
  }
  if (tunnel.status === "online") {
    return { label: "在线", dot: "online", ping: true, badge: "success" };
  }
  if (tunnel.status === "expired") {
    return { label: "已过期", dot: "danger", ping: false, badge: "danger" };
  }
  return { label: "等待连接", dot: "offline", ping: false, badge: "outline" };
}

export function statusCodeTone(code: number): string {
  if (code >= 500) return "text-destructive";
  if (code >= 400) return "text-warning";
  if (code === 101) return "text-info";
  return "text-success";
}

export function quotaProgressTone(pct: number): string {
  if (pct >= 100) return "bg-destructive";
  if (pct >= 80) return "bg-warning";
  return "bg-primary";
}
