"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Loader2,
  Network,
  PenLine,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Terminal,
  TriangleAlert,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { CodeBlock } from "@/components/shared/code-block";
import { CopyButton } from "@/components/shared/copy-button";
import { useApi } from "@/hooks/use-api";
import { api, ApiClientError } from "@/lib/api";
import { publicConfig } from "@/lib/config";
import { protocolLabel } from "@/lib/tunnel-ui";
import { cn } from "@/lib/utils";
import {
  TTL_OPTIONS,
  formatDateTime,
  isValidPort,
  isValidTargetHost,
  normalizeSubdomain,
  quotaBlockedMessage,
  validateSubdomainSyntax,
} from "@modtunnel/shared";
import type {
  BillingAccountDTO,
  CheckSubdomainResponse,
  CreateTunnelRequest,
  CreateTunnelResponse,
  Plan,
  Protocol,
  QuotaState,
  UserDTO,
} from "@modtunnel/shared";

interface MeResponse {
  user: UserDTO;
  account: BillingAccountDTO;
  plan: Plan;
  quota: QuotaState;
}

const CONFLICT_CODES = new Set([
  "SUBDOMAIN_TAKEN",
  "SUBDOMAIN_RESERVED",
  "SUBDOMAIN_SENSITIVE",
  "SUBDOMAIN_COOLDOWN",
  "SUBDOMAIN_SUSPENDED",
  "SUBDOMAIN_INVALID",
  "ALLOCATION_CONTENTION",
]);

const protocols: Array<{
  id: Protocol;
  title: string;
  sub: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "http", title: "HTTPS", sub: "http", desc: "Web 应用、API、Webhook", icon: Globe },
  { id: "ws", title: "WSS", sub: "ws", desc: "WebSocket 实时连接", icon: Radio },
  { id: "tcp", title: "TCP", sub: "tcp", desc: "数据库、SSH 等四层转发", icon: Network },
];

function AvailabilityPanel({
  name,
  state,
  checking,
  error,
  onPickSuggestion,
}: {
  name: string;
  state: CheckSubdomainResponse | null;
  checking: boolean;
  error: string | null;
  onPickSuggestion: (value: string) => void;
}) {
  if (!name) return null;

  if (checking) {
    return (
      <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2.5 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin text-primary" />
        正在检查 <span className="font-mono text-foreground/80">{name}</span> 的可用性…
      </div>
    );
  }
  if (error) {
    return (
      <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2.5 text-[12.5px] text-muted-foreground">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
        <div>
          <p className="font-medium text-foreground">检查可用性失败</p>
          <p className="mt-0.5 leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }
  if (!state) return null;

  const tone =
    state.reason === "available"
      ? "border-success/25 bg-success/[0.06]"
      : state.reason === "cooldown"
        ? "border-warning/25 bg-warning/[0.06]"
        : "border-destructive/25 bg-destructive/[0.06]";
  const Icon = state.available ? CheckCircle2 : state.reason === "cooldown" ? Clock : AlertCircle;
  const iconTone = state.available ? "text-success" : state.reason === "cooldown" ? "text-warning" : "text-destructive";
  const title = state.available
    ? "可用"
    : state.reason === "taken"
      ? "已被占用"
      : state.reason === "reserved"
        ? "系统保留词"
        : state.reason === "sensitive"
          ? "受保护关键词"
          : state.reason === "cooldown"
            ? "冷却期保护中"
            : state.reason === "suspended"
              ? "已暂停"
              : "格式不正确";

  return (
    <div className={cn("mt-2.5 rounded-lg border px-3 py-2.5", tone)}>
      <div className="flex items-start gap-2">
        <Icon className={cn("mt-0.5 size-3.5 shrink-0", iconTone)} />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-foreground">{title}</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
            {state.message}
            {state.reason === "cooldown" && state.cooldownUntil
              ? ` 冷却至 ${formatDateTime(state.cooldownUntil)}，原用户可以在此期间恢复。`
              : ""}
          </p>
          {!state.available && state.suggestions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">试试：</span>
              {state.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => onPickSuggestion(suggestion)}
                  className="rounded-md border border-border bg-background/70 px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SuccessView({
  result,
  onReset,
  cooldownHours = 12,
}: {
  result: CreateTunnelResponse;
  onReset: () => void;
  cooldownHours?: number;
}) {
  const { tunnel, token, command, publicUrl } = result;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="animate-fade-up flex flex-col items-center text-center">
        <span className="grid size-12 place-items-center rounded-2xl border border-success/30 bg-success/10 text-success">
          <CheckCircle2 className="size-6" />
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-foreground">隧道已创建</h2>
        <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-muted-foreground">
          子域名 <span className="font-mono text-foreground">{tunnel.subdomain.subdomain}</span> 已通过原子事务分配给你。
          请立即保存下面的 Token——它只显示这一次。
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Badge variant="success">
            <Sparkles className="size-3" />
            {protocolLabel(tunnel.protocol)} · 端口 {tunnel.localPort}
          </Badge>
          <Badge variant="outline" className="font-mono">
            {tunnel.publicHost}
          </Badge>
        </div>
      </div>

      <Card className="animate-fade-up delay-1 mt-8 overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">公网地址</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 break-all font-mono text-[15px] font-medium text-foreground">{publicUrl}</code>
              <CopyButton text={publicUrl} iconOnly size="icon-sm" variant="outline" toastLabel="公网地址已复制" />
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              本地目标 <span className="font-mono text-foreground/80">{tunnel.targetHost}:{tunnel.localPort}</span>
              <span className="mx-1.5 text-muted-foreground/40">·</span>
              到期时间 <span className="font-mono text-foreground/80">{formatDateTime(tunnel.subdomain.expiresAt)}</span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-2 self-center sm:self-auto">
            <div className="rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-black/5">
              <QRCodeSVG value={publicUrl} size={108} fgColor="#0b0e12" bgColor="#ffffff" level="M" />
            </div>
            <span className="text-[10.5px] text-muted-foreground">扫码访问公网地址</span>
          </div>
        </div>

        <div className="border-t border-warning/25 bg-warning/[0.05] p-5 sm:p-6">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-foreground">隧道 Token（仅展示一次）</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                离开此页面后无法再次查看原文。如果遗失，请在隧道详情页轮换 Token。
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background/80 px-3 py-2.5">
                <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-foreground">{token}</code>
                <CopyButton text={token} label="复制 Token" size="sm" variant="outline" toastLabel="Token 已复制，请妥善保存" />
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-border p-5 sm:p-6">
          <div className="mb-2.5 flex items-center gap-2">
            <Terminal className="size-3.5 text-muted-foreground" />
            <p className="text-[13px] font-medium text-foreground">在本机启动隧道 Agent</p>
          </div>
          <CodeBlock code={command} showHeader={false} copyToast="启动命令已复制" />
          <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
            本地 Demo 提示：运行 <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-foreground">npm run agent:dev</code>{" "}
            可直接连接预置的 Demo 隧道；新创建的隧道使用上面的 Token 与正式 Agent 流程连接。
          </p>
        </div>
      </Card>

      <div className="animate-fade-up delay-2 mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
        <Button variant="outline" size="lg" onClick={onReset}>
          <RefreshCw />
          再创建一条
        </Button>
        <Button asChild size="lg">
          <Link href={`/dashboard/tunnels/${tunnel.id}`}>
            打开隧道详情
            <ArrowRight />
          </Link>
        </Button>
      </div>
      <p className="mt-4 text-center text-[11.5px] text-muted-foreground">
        隧道到期后子域名将进入 {cooldownHours} 小时冷却期，期间仅你可重新认领，防止 DNS / 证书残留被劫持。
      </p>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-7 w-36" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Skeleton className="h-[220px] rounded-2xl" />
          <Skeleton className="h-[280px] rounded-2xl" />
        </div>
        <Skeleton className="h-[360px] rounded-2xl" />
      </div>
    </div>
  );
}

export default function NewTunnelPage() {
  const router = useRouter();
  const { data: me, loading: meLoading } = useApi<MeResponse>("/api/me");
  const randomApi = useApi<{ subdomain: string; available: boolean; message: string }>("/api/subdomains/random");

  const [mode, setMode] = useState<"random" | "custom">("random");
  const [customName, setCustomName] = useState("");
  const [checkState, setCheckState] = useState<CheckSubdomainResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<Protocol>("http");
  const [targetHost, setTargetHost] = useState("127.0.0.1");
  const [portInput, setPortInput] = useState("3000");
  const [ttlHours, setTtlHours] = useState<number>(168);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ApiClientError | null>(null);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<CreateTunnelResponse | null>(null);

  const normalizedCustom = normalizeSubdomain(customName);

  // Debounced realtime availability check for custom mode.
  useEffect(() => {
    if (mode !== "custom") return;
    if (!normalizedCustom) {
      setCheckState(null);
      setCheckError(null);
      setChecking(false);
      return;
    }
    const syntax = validateSubdomainSyntax(normalizedCustom);
    if (!syntax.ok) {
      setCheckState({
        subdomain: normalizedCustom,
        available: false,
        reason: "invalid",
        message: syntax.message,
        suggestions: [],
      });
      setCheckError(null);
      setChecking(false);
      return;
    }

    const controller = new AbortController();
    setChecking(true);
    setCheckError(null);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api<CheckSubdomainResponse>("/api/subdomains/check", {
          method: "POST",
          body: { subdomain: normalizedCustom },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setCheckState(res);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCheckState(null);
        setCheckError(err instanceof ApiClientError ? err.message : "请稍后重试");
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, normalizedCustom]);

  const port = Number(portInput);
  const portValid = isValidPort(port);
  const hostValid = isValidTargetHost(targetHost.trim());
  const quotaBlocked = Boolean(me?.quota.blocked);
  const activeTunnelCount = undefined as number | undefined;

  const customError = useMemo(() => {
    if (mode !== "custom") return null;
    if (touched && !normalizedCustom) return "请输入子域名";
    if (!normalizedCustom) return null;
    if (checking) return null;
    if (checkState && !checkState.available) return checkState.message;
    return null;
  }, [mode, touched, normalizedCustom, checking, checkState]);

  const canSubmit =
    !submitting &&
    !quotaBlocked &&
    portValid &&
    hostValid &&
    (mode === "random" || (Boolean(normalizedCustom) && !checking && Boolean(checkState?.available)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setSubmitError(null);
    if (!portValid) {
      toast.error("本地端口需为 1–65535 的整数");
      return;
    }
    if (!hostValid) {
      toast.error("目标主机格式不正确");
      return;
    }
    if (mode === "custom" && (!normalizedCustom || !checkState?.available)) {
      return;
    }
    if (quotaBlocked) {
      toast.error(quotaBlockedMessage(me?.quota.blockedReason ?? null));
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreateTunnelRequest = {
        mode,
        subdomain: mode === "custom" ? normalizedCustom : undefined,
        protocol,
        localPort: port,
        targetHost: targetHost.trim() || "127.0.0.1",
        ttlHours,
        name: name.trim() || undefined,
      };
      const res = await api<CreateTunnelResponse>("/api/tunnels", { method: "POST", body: payload });
      setResult(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast.success("隧道已创建，Token 仅展示一次");
    } catch (err) {
      const apiErr =
        err instanceof ApiClientError
          ? err
          : new ApiClientError("UNKNOWN_ERROR", err instanceof Error ? err.message : "创建失败，请重试", 0);
      setSubmitError(apiErr);
      toast.error(apiErr.message);
      if (mode === "custom" && CONFLICT_CODES.has(apiErr.code)) {
        // Trigger a fresh availability lookup so UI reflects the current owner state.
        setChecking(true);
        try {
          const fresh = await api<CheckSubdomainResponse>("/api/subdomains/check", {
            method: "POST",
            body: { subdomain: normalizedCustom },
          });
          setCheckState(fresh);
        } catch {
          // Keep existing state; error panel below shows the server message.
        } finally {
          setChecking(false);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setResult(null);
    setMode("random");
    setCustomName("");
    setCheckState(null);
    setSubmitError(null);
    setName("");
    setProtocol("http");
    setTargetHost("127.0.0.1");
    setPortInput("3000");
    setTtlHours(168);
    setTouched(false);
    randomApi.refetch();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (result) {
    return <SuccessView result={result} onReset={reset} />;
  }

  if (meLoading && !me) return <FormSkeleton />;

  const previewSubdomain =
    mode === "random" ? randomApi.data?.subdomain || "generating…" : normalizedCustom || "your-app";
  const previewScheme = protocol === "http" ? "https" : protocol === "ws" ? "wss" : "tcp";
  const previewUrl =
    protocol === "tcp"
      ? `tcp://${previewSubdomain}.${publicConfig.tunnelDomain}:443`
      : `${previewScheme}://${previewSubdomain}.${publicConfig.tunnelDomain}`;
  const ttlLabel = TTL_OPTIONS.find((o) => o.hours === ttlHours)?.label ?? `${ttlHours}h`;
  const isTrial = me?.account.planId === "trial";
  const suggestions = submitError?.suggestions ?? [];

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          返回概览
        </Link>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-foreground">新建隧道</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          分配一个子域名并生成一次性隧道 Token。子域名通过服务端原子分配，不会与并发请求撞名。
        </p>
      </div>

      {quotaBlocked && me && (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <p className="text-[13px] font-medium text-foreground">当前无法创建新隧道</p>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                {quotaBlockedMessage(me.quota.blockedReason)} 充值或调整预算后即可恢复。
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="shrink-0">
            <Link href="/dashboard/billing">
              前往计费面板
              <ArrowRight />
            </Link>
          </Button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]" noValidate>
        <div className="space-y-5">
          {/* ---------------- Subdomain ---------------- */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-primary/90">Step 1</p>
                <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.01em] text-foreground">选择子域名</h3>
              </div>
              <Badge variant="outline" className="hidden font-mono sm:inline-flex">
                3–32 位 · a-z 0-9 -
              </Badge>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode("random")}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors",
                  mode === "random"
                    ? "border-primary/45 bg-primary/[0.06]"
                    : "border-border bg-background/40 hover:border-foreground/20",
                )}
                aria-pressed={mode === "random"}
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg border",
                    mode === "random"
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-secondary text-muted-foreground",
                  )}
                >
                  <Shuffle className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-foreground">随机生成</span>
                    {mode === "random" && <Check className="size-3.5 text-primary" />}
                  </span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-muted-foreground">
                    形如 swift-otter-9k2f，自动避开保留词与已占用名称
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMode("custom")}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors",
                  mode === "custom"
                    ? "border-primary/45 bg-primary/[0.06]"
                    : "border-border bg-background/40 hover:border-foreground/20",
                )}
                aria-pressed={mode === "custom"}
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg border",
                    mode === "custom"
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-secondary text-muted-foreground",
                  )}
                >
                  <PenLine className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-foreground">自定义名称</span>
                    {mode === "custom" && <Check className="size-3.5 text-primary" />}
                  </span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-muted-foreground">
                    实时校验可用性，冲突时返回 409 与可用建议
                  </span>
                </span>
              </button>
            </div>

            {mode === "random" ? (
              <div className="mt-4">
                <Label className="text-[12.5px] text-muted-foreground">随机候选名称</Label>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-background px-3">
                    <Sparkles className="size-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 truncate font-mono text-[13px] text-foreground">
                      {randomApi.loading ? "正在生成…" : randomApi.data?.subdomain || "—"}
                    </span>
                    <span className="hidden shrink-0 font-mono text-[12px] text-muted-foreground sm:inline">
                      .{publicConfig.tunnelDomain}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => randomApi.refetch()}
                    disabled={randomApi.loading}
                    aria-label="换一个随机名称"
                    title="换一个"
                  >
                    <RefreshCw className={cn(randomApi.loading && "animate-spin")} />
                  </Button>
                </div>
                <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                  提交时服务端会在原子操作内重新选择并锁定一个可用名称，确保并发下也不会撞名。最终名称以创建结果为准。
                </p>
              </div>
            ) : (
              <div className="mt-4">
                <Label htmlFor="subdomain" className="text-[12.5px] text-muted-foreground">
                  子域名
                </Label>
                <div className="relative mt-1.5">
                  <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="subdomain"
                    value={customName}
                    onChange={(e) => setCustomName(normalizeSubdomain(e.target.value))}
                    placeholder="your-app"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-invalid={Boolean(customError)}
                    aria-describedby="subdomain-hint"
                    className="h-10 pl-9 font-mono text-[13px]"
                  />
                </div>
                <p id="subdomain-hint" className="mt-1.5 break-all text-[12px] text-muted-foreground">
                  完整域名：
                  <span className="font-mono text-foreground/85">
                    {normalizedCustom || "your-app"}.{publicConfig.tunnelDomain}
                  </span>
                </p>
                <AvailabilityPanel
                  name={normalizedCustom}
                  state={checkState}
                  checking={checking}
                  error={checkError}
                  onPickSuggestion={(value) => setCustomName(value)}
                />
              </div>
            )}
          </Card>

          {/* ---------------- Target ---------------- */}
          <Card className="p-5 sm:p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-primary/90">Step 2</p>
            <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.01em] text-foreground">协议与本地目标</h3>

            <div className="mt-4">
              <Label className="text-[12.5px] text-muted-foreground">隧道协议</Label>
              <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {protocols.map((item) => {
                  const Icon = item.icon;
                  const selected = protocol === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProtocol(item.id)}
                      aria-pressed={selected}
                      className={cn(
                        "rounded-xl border p-3.5 text-left transition-colors",
                        selected
                          ? "border-primary/45 bg-primary/[0.06]"
                          : "border-border bg-background/40 hover:border-foreground/20",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "grid size-7 place-items-center rounded-md border",
                            selected
                              ? "border-primary/30 bg-primary/10 text-primary"
                              : "border-border bg-secondary text-muted-foreground",
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        {selected && <Check className="size-3.5 text-primary" />}
                      </div>
                      <p className="mt-2.5 font-mono text-[13px] font-medium text-foreground">{item.title}</p>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{item.desc}</p>
                    </button>
                  );
                })}
              </div>
              {protocol === "tcp" && (
                <p className="mt-2.5 rounded-lg border border-warning/25 bg-warning/[0.06] px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
                  提示：TCP 转发需要独立的四层监听能力，当前版本暂未启用（返回{" "}
                  <code className="font-mono text-foreground/80">501</code>），建议先使用 HTTPS / WebSocket。
                </p>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px]">
              <div>
                <Label htmlFor="targetHost" className="text-[12.5px] text-muted-foreground">
                  目标主机（targetHost）
                </Label>
                <div className="relative mt-1.5">
                  <Server className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="targetHost"
                    value={targetHost}
                    onChange={(e) => setTargetHost(e.target.value)}
                    placeholder="127.0.0.1"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={touched && !hostValid}
                    className="h-10 pl-9 font-mono text-[13px]"
                  />
                </div>
                <p className={cn("mt-1.5 text-[12px]", touched && !hostValid ? "text-destructive" : "text-muted-foreground")}>
                  {touched && !hostValid ? "仅支持主机名或 IP，不含协议与路径" : "Agent 侧实际访问的地址，通常保持 127.0.0.1"}
                </p>
              </div>
              <div>
                <Label htmlFor="localPort" className="text-[12.5px] text-muted-foreground">
                  本地端口
                </Label>
                <Input
                  id="localPort"
                  value={portInput}
                  onChange={(e) => setPortInput(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
                  inputMode="numeric"
                  placeholder="3000"
                  aria-invalid={touched && !portValid}
                  className="mt-1.5 h-10 font-mono text-[13px]"
                />
                <p className={cn("mt-1.5 text-[12px]", touched && !portValid ? "text-destructive" : "text-muted-foreground")}>
                  {touched && !portValid ? "端口需为 1–65535" : "1–65535"}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <Label htmlFor="tunnelName" className="text-[12.5px] text-muted-foreground">
                隧道名称 <span className="text-muted-foreground/60">（可选）</span>
              </Label>
              <Input
                id="tunnelName"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 60))}
                placeholder="例如：本地 API 调试"
                autoComplete="off"
                className="mt-1.5 h-10 text-[13px]"
              />
              <p className="mt-1.5 text-[12px] text-muted-foreground">用于在控制台区分隧道，最多 60 个字符。</p>
            </div>
          </Card>

          {/* ---------------- TTL ---------------- */}
          <Card className="p-5 sm:p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-primary/90">Step 3</p>
            <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.01em] text-foreground">有效期（TTL）</h3>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {TTL_OPTIONS.map((option) => {
                const selected = ttlHours === option.hours;
                return (
                  <button
                    key={option.hours}
                    type="button"
                    onClick={() => setTtlHours(option.hours)}
                    aria-pressed={selected}
                    className={cn(
                      "flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors",
                      selected
                        ? "border-primary/45 bg-primary/[0.06]"
                        : "border-border bg-background/40 hover:border-foreground/20",
                    )}
                  >
                    <span>
                      <span className="block font-mono text-[13px] font-medium text-foreground">{option.label}</span>
                      <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{option.hint}</span>
                    </span>
                    {selected ? <Check className="size-4 text-primary" /> : <Clock className="size-4 text-muted-foreground/50" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
              到期后停止转发，子域名进入固定的 12 小时冷却期。冷却期内仅你可重新认领，避免 DNS / 证书残留被他人利用。
            </p>
          </Card>
        </div>

        {/* ---------------- Summary ---------------- */}
        <div className="lg:sticky lg:top-20">
          <Card className="overflow-hidden">
            <div className="border-b border-border bg-secondary/30 px-5 py-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">分配预览</p>
              <div className="mt-2 flex items-center gap-2">
                <Badge variant="default" className="font-mono">
                  {protocolLabel(protocol)}
                </Badge>
                <span className="truncate font-mono text-[12px] text-foreground">{previewSubdomain}</span>
              </div>
            </div>
            <div className="space-y-3 px-5 py-4 text-[12.5px]">
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 text-muted-foreground">公网地址</span>
                <span className="min-w-0 break-all text-right font-mono text-foreground">{previewUrl}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 text-muted-foreground">本地目标</span>
                <span className="min-w-0 break-all text-right font-mono text-foreground">
                  {targetHost.trim() || "127.0.0.1"}:{portInput || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">有效期</span>
                <span className="font-mono text-foreground">{ttlLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">当前套餐</span>
                <span className="font-mono text-foreground">{isTrial ? "Free Trial" : "Pay as you go"}</span>
              </div>
              {me && (
                <div className="rounded-lg border border-border bg-background/60 px-3 py-2.5">
                  {isTrial ? (
                    <>
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="text-muted-foreground">试用额度已用</span>
                        <span className="font-mono text-foreground">{Math.min(100, me.quota.usedPct).toFixed(0)}%</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        试用剩余 {me.quota.trial?.daysLeft ?? 0} 天 · 到期 {formatDateTime(me.quota.trial?.expiresAt)}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="text-muted-foreground">账户余额</span>
                        <span className="font-mono text-foreground">
                          ${(me.account.balanceMicros / 1_000_000).toFixed(2)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        本月预算已用 {(me.quota.pro?.budgetPct ?? 0).toFixed(0)}%
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            {submitError && (
              <div className="mx-5 mb-4 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-foreground">{submitError.message}</p>
                    {submitError.code === "BILLING_BLOCKED" && (
                      <Link href="/dashboard/billing" className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-primary hover:underline">
                        前往计费面板 <ArrowRight className="size-3" />
                      </Link>
                    )}
                    {suggestions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {suggestions.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setMode("custom");
                              setCustomName(s);
                              setSubmitError(null);
                            }}
                            className="rounded-md border border-border bg-background/70 px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="border-t border-border p-4">
              <Button type="submit" size="lg" className="w-full" disabled={!canSubmit}>
                {submitting ? (
                  <>
                    <Loader2 className="animate-spin" />
                    正在原子分配…
                  </>
                ) : (
                  <>
                    {mode === "random" ? "随机分配并创建隧道" : "分配子域名并创建隧道"}
                    <ArrowRight />
                  </>
                )}
              </Button>
              <p className="mt-2.5 text-center text-[11px] leading-relaxed text-muted-foreground">
                {mode === "custom" && normalizedCustom && !checking && !checkState?.available
                  ? "该子域名当前不可用，请修改名称或选择建议"
                  : "Token 仅在创建成功后展示一次，数据库只保存 SHA-256 哈希"}
              </p>
            </div>
          </Card>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-border bg-card/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            <span>
              禁止将子域名用于钓鱼、仿冒品牌或违法用途。系统会过滤保留词与受保护关键词，并对滥用隧道进行熔断或暂停。
            </span>
          </div>
        </div>
      </form>
    </div>
  );
}
