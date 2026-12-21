"use client";

import { useEffect, useState } from "react";
import { Lock, Radio, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

interface DemoLog {
  id: number;
  status: number;
  method: string;
  path: string;
  ms: number;
  size: string;
}

const pool: Omit<DemoLog, "id">[] = [
  { status: 200, method: "GET", path: "/api/products", ms: 18, size: "4.2 KB" },
  { status: 200, method: "POST", path: "/api/checkout", ms: 42, size: "1.1 KB" },
  { status: 200, method: "GET", path: "/_next/image?url=hero", ms: 12, size: "86 KB" },
  { status: 101, method: "GET", path: "/ws", ms: 9, size: "WS" },
  { status: 200, method: "GET", path: "/api/health", ms: 6, size: "220 B" },
  { status: 201, method: "POST", path: "/api/sessions", ms: 27, size: "640 B" },
  { status: 304, method: "GET", path: "/favicon.ico", ms: 4, size: "0 B" },
];

const initialLogs: DemoLog[] = pool.slice(0, 4).map((item, index) => ({ ...item, id: index }));

export function LiveTunnelDemo() {
  const [logs, setLogs] = useState<DemoLog[]>(initialLogs);
  const [counter, setCounter] = useState(initialLogs.length);
  const [ping, setPing] = useState(24);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLogs((prev) => {
        const next = { ...pool[counter % pool.length], id: counter };
        return [...prev.slice(-4), next];
      });
      setCounter((c) => c + 1);
      setPing(() => 20 + Math.floor(Math.random() * 14));
    }, 1900);
    return () => window.clearInterval(timer);
  }, [counter]);

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute -inset-x-8 -inset-y-10 -z-10 rounded-[3rem] bg-[radial-gradient(50%_50%_at_50%_45%,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_75%)] blur-2xl"
        aria-hidden="true"
      />
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_30px_80px_-30px_rgba(0,0,0,0.7)]">
        {/* browser chrome */}
        <div className="flex h-11 items-center gap-3 border-b border-border bg-secondary/50 px-3.5">
          <div className="flex shrink-0 gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-white/15 dark:bg-white/15" />
            <span className="size-2.5 rounded-full bg-white/10" />
            <span className="size-2.5 rounded-full bg-white/[0.07]" />
          </div>
          <div className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background/70 px-2.5">
            <Lock className="size-3 shrink-0 text-success" />
            <span className="truncate font-mono text-[11px] text-muted-foreground">
              swift-otter-9k2f.tunnel.moddev.net<span className="text-foreground/80">/api/products</span>
            </span>
          </div>
          <span className="hidden shrink-0 items-center gap-1 rounded-md border border-success/25 bg-success/10 px-1.5 py-0.5 font-mono text-[10px] text-success sm:inline-flex">
            200 OK
          </span>
        </div>

        {/* terminal */}
        <div className="bg-[#080a0d] px-4 py-4 font-mono text-[12px] leading-relaxed text-white/85 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-white/35">$</span>
            <span className="text-white/90">modtunnel connect --token mt_tun_••••••••••••</span>
          </div>
          <div className="mt-3 space-y-1.5">
            <p className="text-white/55">
              <span className="text-success">✓</span> Tunnel registered{" "}
              <span className="text-white/35">·</span> <span className="text-white/75">swift-otter-9k2f</span>
            </p>
            <p className="text-white/55">
              <span className="text-secondary-foreground text-white/60">→</span> Forwarding{" "}
              <span className="text-white/80">http://127.0.0.1:3000</span>
            </p>
            <p className="text-white/55">
              <span className="text-primary">●</span> Public URL{" "}
              <span className="text-primary/90">https://swift-otter-9k2f.tunnel.moddev.net</span>
            </p>
          </div>

          <div className="mt-4 border-t border-white/[0.07] pt-3">
            <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-white/30">
              <span>Live requests</span>
              <span className="inline-flex items-center gap-1.5">
                <Radio className="size-3 text-success" />
                streaming
              </span>
            </div>
            <div className="h-[148px] space-y-1 overflow-hidden">
              {logs.map((log) => (
                <div key={log.id} className="animate-fade-in flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/[0.03]">
                  <span
                    className={cn(
                      "w-8 shrink-0 rounded px-1 text-center text-[10px] font-medium",
                      log.status < 300
                        ? "bg-success/15 text-success"
                        : log.status === 101
                          ? "bg-info/15 text-info"
                          : "bg-warning/15 text-warning",
                    )}
                  >
                    {log.status}
                  </span>
                  <span className="w-9 shrink-0 text-white/40">{log.method}</span>
                  <span className="min-w-0 flex-1 truncate text-white/80">{log.path}</span>
                  <span className="shrink-0 text-white/35">{log.ms} ms</span>
                  <span className="w-11 shrink-0 text-right text-white/35">{log.size}</span>
                </div>
              ))}
              <span className="ml-1.5 inline-block h-3.5 w-1.5 animate-caret bg-primary/80 align-middle" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* footer strip */}
        <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-card text-center">
          <div className="px-2 py-3">
            <p className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium text-foreground">
              <Zap className="size-3.5 text-primary" />
              {ping} ms
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">端到端延迟</p>
          </div>
          <div className="px-2 py-3">
            <p className="font-mono text-[13px] font-medium text-foreground">TLS 1.3</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">自动签发证书</p>
          </div>
          <div className="px-2 py-3">
            <p className="font-mono text-[13px] font-medium text-foreground">99.99%</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">服务可用性</p>
          </div>
        </div>
      </div>
    </div>
  );
}
