"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FlaskConical,
  Loader2,
  Lock,
  Power,
  PowerOff,
  RefreshCw,
  Router,
  Server,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CodeBlock } from "@/components/shared/code-block";
import { CopyButton } from "@/components/shared/copy-button";
import { QueryError } from "@/components/shared/query-error";
import { StatusDot } from "@/components/shared/status-dot";
import { CustomDomainCard } from "@/components/dashboard/custom-domain-card";
import { QuotaBanner } from "@/components/dashboard/quota-banner";
import { useApi } from "@/hooks/use-api";
import { api, ApiClientError } from "@/lib/api";
import { publicConfig } from "@/lib/config";
import { protocolLabel, protocolTone, tunnelDisplay } from "@/lib/tunnel-ui";
import { cn } from "@/lib/utils";
import {
  buildConnectCommand,
  formatBytes,
  formatDateShort,
  formatDateTime,
  formatInt,
  formatRequests,
  formatUsdMicros,
  quotaBlockedMessage,
  timeAgo,
} from "@modtunnel/shared";
import type { RotateTokenResponse, TunnelDetailResponse } from "@modtunnel/shared";

function DetailSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-4 w-20" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-[110px] rounded-2xl" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-5">
          <Skeleton className="h-[380px] rounded-2xl" />
          <Skeleton className="h-[180px] rounded-2xl" />
        </div>
        <div className="space-y-5">
          <Skeleton className="h-[300px] rounded-2xl" />
          <Skeleton className="h-[200px] rounded-2xl" />
          <Skeleton className="h-[240px] rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function NotFoundState() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="grid size-12 place-items-center rounded-2xl border border-border bg-secondary text-muted-foreground">
        <AlertCircle className="size-5" />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-foreground">隧道不存在</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        这条隧道可能已被删除、已到期释放，或者不属于当前工作区。
      </p>
      <Button asChild className="mt-5" size="sm">
        <Link href="/dashboard">
          <ArrowLeft />
          返回概览
        </Link>
      </Button>
    </div>
  );
}

function QuotaWarnings({ pct, label }: { pct: number; label: string }) {
  if (pct >= 100) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.07] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
        <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
        <span>
          <span className="font-medium text-foreground">{label}已用尽（100%）。</span>
          公网访问已被暂停并返回 402，不会继续计入费用。
        </span>
      </div>
    );
  }
  if (pct >= 80) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
        <span>
          <span className="font-medium text-foreground">{label}已使用 {pct.toFixed(0)}%（超过 80% 预警线）。</span>
          用尽后转发会自动暂停，请提前充值或调整预算。
        </span>
      </div>
    );
  }
  return null;
}

export default function TunnelDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const tunnelId = typeof params?.id === "string" ? params.id : "";

  const { data, loading, error, refetch, setData } = useApi<TunnelDetailResponse>(
    tunnelId ? `/api/tunnels/${tunnelId}` : null,
    { pollMs: 8000 },
  );
  const [toggling, setToggling] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotated, setRotated] = useState<RotateTokenResponse | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const openRotate = () => {
    setRotated(null);
    setRotateOpen(true);
  };

  const handleToggle = async () => {
    if (!data || toggling) return;
    const wasEnabled = data.tunnel.enabled;
    setToggling(true);
    try {
      const resp = await api<TunnelDetailResponse>(`/api/tunnels/${tunnelId}`, {
        method: "PATCH",
        body: { enabled: !wasEnabled },
      });
      setData(resp);
      toast.success(wasEnabled ? "隧道已停用，公网访问将返回 503" : "隧道已启用，等待 Agent 连接");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "操作失败，请重试");
    } finally {
      setToggling(false);
    }
  };

  const handleSimulate = async () => {
    if (simulating) return;
    setSimulating(true);
    try {
      await api(`/api/tunnels/${tunnelId}/simulate`, { method: "POST" });
      toast.success("已模拟一次请求，时间窗口用量已更新");
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "模拟请求失败");
    } finally {
      setSimulating(false);
    }
  };

  const handleRotate = async () => {
    if (rotating) return;
    setRotating(true);
    try {
      const resp = await api<RotateTokenResponse>(`/api/tunnels/${tunnelId}/rotate-token`, { method: "POST" });
      setRotated(resp);
      toast.success("Token 已轮换，旧 Token 立即失效");
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "轮换失败，请重试");
    } finally {
      setRotating(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const resp = await api<{ ok: boolean; message: string }>(`/api/tunnels/${tunnelId}`, { method: "DELETE" });
      toast.success(resp.message || "隧道已删除");
      setDeleteOpen(false);
      router.push("/dashboard");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "删除失败，请重试");
      setDeleting(false);
    }
  };

  if (loading && !data) return <DetailSkeleton />;
  if (error && !data) {
    if (error.status === 404) return <NotFoundState />;
    return <QueryError error={error} onRetry={refetch} className="mt-6" />;
  }
  if (!data) return null;

  const { tunnel, quota, diagnostics } = data;
  const display = tunnelDisplay(tunnel);
  const isTrial = quota.planId === "trial";
  const expiresMs = tunnel.subdomain.expiresAt ? Date.parse(tunnel.subdomain.expiresAt) : null;
  const daysLeft = expiresMs !== null ? Math.max(0, Math.ceil((expiresMs - Date.now()) / 86_400_000)) : null;
  const expiringSoon = daysLeft !== null && daysLeft <= 2;
  const isExpired = tunnel.status === "expired" || tunnel.subdomain.status === "expired";
  const cliTemplate = buildConnectCommand("<TOKEN>", publicConfig.relayUrl);
  const localTarget = `${protocolLabel(tunnel.protocol)} → ${tunnel.targetHost}:${tunnel.localPort}`;
  const diagnosedOk = diagnostics.filter((d) => d.status === "ok").length;

  return (
    <div className="space-y-5">
      {/* Breadcrumb + header */}
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          返回概览
        </Link>

        <div className="mt-2 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">{tunnel.name}</h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-foreground">
                <StatusDot status={display.dot} ping={display.ping} />
                {display.label}
              </span>
              <Badge variant={protocolTone(tunnel.protocol)} className="font-mono">
                {protocolLabel(tunnel.protocol)}
              </Badge>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
              <span className="font-mono">ID {tunnel.id}</span>
              <span className="text-muted-foreground/40">·</span>
              <span>创建于 {formatDateShort(tunnel.createdAt)}</span>
              <span className="text-muted-foreground/40">·</span>
              <span>最后在线 {timeAgo(tunnel.lastSeenAt)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleSimulate()}
              disabled={simulating || isExpired}
              title="Demo 模式：计入一次模拟请求到时间窗口用量"
            >
              {simulating ? <Loader2 className="animate-spin" /> : <FlaskConical />}
              模拟请求
            </Button>
            {!isExpired && (
              <Button type="button" variant="outline" size="sm" onClick={openRotate}>
                <Lock />
                轮换 Token
              </Button>
            )}
            {!isExpired && (
              <Button type="button" variant="outline" size="sm" onClick={() => void handleToggle()} disabled={toggling}>
                {toggling ? (
                  <Loader2 className="animate-spin" />
                ) : tunnel.enabled ? (
                  <PowerOff />
                ) : (
                  <Power />
                )}
                {tunnel.enabled ? "停用" : "启用"}
              </Button>
            )}
            <Button
              type="button"
              variant="destructive-outline"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              aria-label="删除隧道"
            >
              <Trash2 />
              删除
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5 text-[12px] text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0 text-warning" />
            自动刷新失败，当前显示上次数据：{error.message}
          </span>
          <button type="button" onClick={refetch} className="shrink-0 text-primary hover:underline">
            重试
          </button>
        </div>
      )}

      <QuotaBanner quota={quota} />

      {/* Access summary */}
      <Card className="grid grid-cols-1 gap-0 divide-border sm:grid-cols-3 sm:divide-x">
        <div className="min-w-0 px-5 py-4">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <Router className="size-3.5" />
            公网地址
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <code className="min-w-0 break-all font-mono text-[13px] font-medium text-foreground">{tunnel.publicHost}</code>
            <CopyButton
              text={tunnel.publicUrl}
              iconOnly
              size="icon-sm"
              variant="ghost"
              className="size-7 shrink-0"
              label="复制公网地址"
              toastLabel="公网地址已复制"
            />
            <a
              href={tunnel.publicUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="在新窗口打开公网地址"
              title="在新窗口打开"
              className="inline-grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">按访问域名自动路由转发，HTTPS 自动签发</p>
        </div>

        <div className="min-w-0 border-t border-border px-5 py-4 sm:border-t-0">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <Server className="size-3.5" />
            本地目标
          </p>
          <p className="mt-2 break-all font-mono text-[13px] font-medium text-foreground">
            {tunnel.targetHost}:{tunnel.localPort}
          </p>
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">{localTarget} · 由本机 Agent 转发</p>
        </div>

        <div className="min-w-0 border-t border-border px-5 py-4 sm:border-t-0">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <Clock className="size-3.5" />
            到期时间
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[13px] font-medium text-foreground">
            {formatDateTime(tunnel.subdomain.expiresAt)}
            {daysLeft !== null && !isExpired && (
              <Badge variant={expiringSoon ? "warning" : "outline"} className="font-mono">
                剩余 {daysLeft} 天
              </Badge>
            )}
            {isExpired && <Badge variant="danger">已过期</Badge>}
          </p>
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">
            到期后进入 12h 冷却期，期间仅你可重新认领
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        {/* ---------------- Left column ---------------- */}
        <div className="min-w-0 space-y-5">
          {/* Usage aggregates */}
          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Activity className="size-4 text-muted-foreground" />
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">用量聚合</h3>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                  按小时 / 天汇总
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={refetch}
                  aria-label="立即刷新用量"
                  title="立即刷新"
                >
                  <RefreshCw />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleSimulate()}
                  disabled={simulating || isExpired}
                >
                  {simulating ? <Loader2 className="animate-spin" /> : <FlaskConical />}
                  模拟用量
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">今日请求</p>
                <p className="mt-1.5 font-mono text-xl font-semibold tracking-tight text-foreground">
                  {formatRequests(tunnel.usageToday.requests)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">今日流量</p>
                <p className="mt-1.5 font-mono text-xl font-semibold tracking-tight text-foreground">
                  {formatBytes(tunnel.usageToday.bytes)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">计费口径</p>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">入站 + 出站合计，超额即停</p>
              </div>
            </div>

            <div className="border-t border-border px-5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
              系统仅记录每个时间窗口（小时 / 天）的最终汇总值，不保存单次请求记录；最近 30 天聚合数据自动清理，历史趋势可在计费页查看。
            </div>
          </section>

          <CustomDomainCard subdomain={tunnel.subdomain} onChanged={refetch} />
        </div>

        {/* ---------------- Right column ---------------- */}
        <div className="min-w-0 space-y-5">
          {/* Quota card */}
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">配额与用量</h3>
              <Badge variant={isTrial ? "outline" : "success"}>{isTrial ? "Free Trial" : "Pay as you go"}</Badge>
            </div>

            {isTrial && quota.trial ? (
              <div className="mt-4 space-y-4">
                <QuotaBar
                  label="请求额度"
                  valuePct={quota.trial.requestsPct}
                  right={`${formatRequests(quota.periodRequests)} / ${formatRequests(quota.trial.requestsLimit)}`}
                  sub={`剩余 ${formatRequests(quota.trial.remainingRequests)} 次`}
                />
                <QuotaBar
                  label="流量额度"
                  valuePct={quota.trial.bytesPct}
                  right={`${formatBytes(quota.periodBytes)} / ${formatBytes(quota.trial.bytesLimit)}`}
                  sub={`剩余 ${formatBytes(quota.trial.remainingBytes)}`}
                />
                <QuotaBar
                  label="试用时间"
                  valuePct={quota.trial.timePct}
                  right={`剩余 ${quota.trial.daysLeft} 天`}
                  sub={`到期 ${formatDateShort(quota.trial.expiresAt)}`}
                  forceTone={quota.trial.expired ? "danger" : quota.trial.timePct >= 90 ? "warning" : "info"}
                />

                {quota.trial.expired ? (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.07] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                    <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                    <span>
                      <span className="font-medium text-foreground">免费试用已到期。</span>
                      公网访问已暂停（402）。充值后将切换为 Pay as you go 并重置本周期用量。
                    </span>
                  </div>
                ) : (
                  <>
                    <QuotaWarnings pct={Math.max(quota.trial.requestsPct, quota.trial.bytesPct)} label="试用额度" />
                    {quota.trial.timePct >= 90 && Math.max(quota.trial.requestsPct, quota.trial.bytesPct) < 80 && (
                      <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                        <span>试用时间已过 90%，仅剩 {quota.trial.daysLeft} 天，请提前规划升级。</span>
                      </div>
                    )}
                  </>
                )}

                <div className="rounded-lg border border-border bg-background/60 px-3 py-2.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-muted-foreground">本周期预估费用</span>
                    <span className="font-mono text-foreground">{formatUsdMicros(quota.periodCostMicros, true)}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    试用期内不扣余额；升级为按量计费后按 $0.20 / 1M 请求 + $0.05 / GB 计费。
                  </p>
                </div>
              </div>
            ) : (
              quota.pro && (
                <div className="mt-4 space-y-4">
                  <div className="rounded-lg border border-border bg-background/60 px-3.5 py-3">
                    <p className="text-[11.5px] text-muted-foreground">账户余额</p>
                    <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-foreground">
                      {formatUsdMicros(quota.pro.balanceMicros)}
                    </p>
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      余额 ≤ $0 时自动暂停转发，不会产生欠费。
                    </p>
                  </div>

                  <QuotaBar
                    label="本月预算"
                    valuePct={quota.pro.budgetPct}
                    right={`${formatUsdMicros(quota.periodCostMicros, true)} / ${formatUsdMicros(quota.pro.monthlyBudgetMicros)}`}
                    sub={`剩余预算 ${formatUsdMicros(quota.pro.budgetRemainingMicros, true)}`}
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-border bg-background/60 px-3 py-2.5">
                      <p className="text-[11px] text-muted-foreground">本月请求</p>
                      <p className="mt-1 font-mono text-[13px] text-foreground">{formatInt(quota.periodRequests)}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-background/60 px-3 py-2.5">
                      <p className="text-[11px] text-muted-foreground">本月流量</p>
                      <p className="mt-1 font-mono text-[13px] text-foreground">{formatBytes(quota.periodBytes)}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-muted-foreground">预算硬上限</span>
                    <Badge variant={quota.pro.hardCapEnabled ? "success" : "outline"}>
                      {quota.pro.hardCapEnabled ? "已开启" : "未开启"}
                    </Badge>
                  </div>

                  <QuotaWarnings pct={quota.pro.budgetPct} label="本月预算" />
                  {quota.pro.balanceMicros <= 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.07] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                      <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                      <span>
                        <span className="font-medium text-foreground">账户余额已用尽。</span>
                        {quotaBlockedMessage("BALANCE_EXHAUSTED")}
                      </span>
                    </div>
                  )}
                </div>
              )
            )}

            <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-[11.5px] text-muted-foreground">
              <span>本隧道今日</span>
              <span className="font-mono text-foreground/85">
                {formatBytes(tunnel.usageToday.bytes)} · {formatRequests(tunnel.usageToday.requests)} req
              </span>
            </div>

            <Button asChild variant="outline" size="sm" className="mt-3 w-full">
              <Link href="/dashboard/billing">
                管理预算、用量趋势与充值
                <ArrowUpRight />
              </Link>
            </Button>
          </Card>

          {/* Token & connection */}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">连接与 Token</h3>
              <Lock className="size-3.5 text-muted-foreground" />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">Token 预览</p>
                <p className="mt-0.5 truncate font-mono text-[12.5px] text-foreground">{tunnel.tokenPreview}</p>
              </div>
              {!isExpired && (
                <Button type="button" variant="outline" size="sm" onClick={openRotate} className="shrink-0">
                  <RefreshCw />
                  轮换
                </Button>
              )}
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
              完整 Token 仅在创建 / 轮换时展示一次，数据库只保存 SHA-256 哈希。轮换后旧 Token 立即失效。
            </p>

            <div className="mt-3">
              <p className="mb-1.5 text-[11px] text-muted-foreground">CLI 模板（将 &lt;TOKEN&gt; 替换为完整 Token）</p>
              <CodeBlock code={cliTemplate} showHeader={false} codeClassName="p-3 text-[11.5px] leading-relaxed" />
            </div>

            {tunnel.clientInfo && (
              <p className="mt-3 truncate text-[11px] text-muted-foreground" title={tunnel.clientInfo}>
                Agent 客户端：<span className="font-mono text-foreground/80">{tunnel.clientInfo}</span>
              </p>
            )}
          </Card>

          {/* Diagnostics */}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">连接诊断</h3>
                <Badge variant={diagnosedOk === diagnostics.length ? "success" : "warning"} className="font-mono">
                  {diagnosedOk}/{diagnostics.length} 正常
                </Badge>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={refetch}
                aria-label="重新诊断"
                title="重新诊断"
              >
                <RefreshCw />
              </Button>
            </div>
            <ul className="mt-3 divide-y divide-border">
              {diagnostics.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  {item.status === "ok" ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : item.status === "warn" ? (
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-foreground">{item.label}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <div className="flex items-start gap-2 rounded-xl border border-border bg-card/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Agent 只主动外连中继网关，服务端不会主动拨号本地网络；客户端伪造的{" "}
              <code className="font-mono text-foreground/75">x-modtunnel-*</code> 请求头会被自动剥离。
            </span>
          </div>
        </div>
      </div>

      {/* Rotate token dialog */}
      <Dialog
        open={rotateOpen}
        onOpenChange={(open) => {
          if (rotating) return;
          setRotateOpen(open);
          if (!open) setRotated(null);
        }}
      >
        <DialogContent className="max-w-xl">
          {!rotated ? (
            <>
              <DialogHeader>
                <DialogTitle>轮换隧道 Token</DialogTitle>
                <DialogDescription>
                  将为「{tunnel.name}」生成新的 Token。旧 Token 会立即失效，当前在线的 Agent 连接会被断开并标记为离线，你需要使用新 Token 重新连接。
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning/[0.06] px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>新 Token 只会展示一次，请准备好立即复制并更新到你的部署环境中。</span>
              </div>
              <DialogFooter>
                <Button variant="outline" disabled={rotating} onClick={() => setRotateOpen(false)}>
                  取消
                </Button>
                <Button disabled={rotating} onClick={() => void handleRotate()}>
                  {rotating ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  {rotating ? "正在轮换…" : "生成新 Token"}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>新 Token 已生成</DialogTitle>
                <DialogDescription>
                  旧 Token 已失效。请立即复制下面的 Token——关闭弹窗后将无法再次查看原文。
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-warning/30 bg-warning/[0.06] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-warning">New Token · 仅展示一次</p>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-background/85 px-3 py-2.5">
                  <code className="min-w-0 flex-1 break-all font-mono text-[12px] text-foreground">{rotated.token}</code>
                  <CopyButton
                    text={rotated.token}
                    label="复制"
                    size="sm"
                    variant="outline"
                    toastLabel="新 Token 已复制，请妥善保存"
                  />
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[11.5px] text-muted-foreground">使用新 Token 重新连接：</p>
                <CodeBlock code={rotated.command} showHeader={false} codeClassName="p-3 text-[11.5px] leading-relaxed" copyToast="启动命令已复制" />
              </div>
              <DialogFooter>
                <Button
                  onClick={() => {
                    setRotateOpen(false);
                    setRotated(null);
                  }}
                >
                  我已保存，关闭
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <Dialog open={deleteOpen} onOpenChange={(open) => !deleting && setDeleteOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>删除隧道</DialogTitle>
            <DialogDescription>
              即将删除隧道「{tunnel.name}」。公网地址{" "}
              <span className="font-mono text-foreground/85">{tunnel.publicHost}</span> 将立即停止转发，Agent 会被断开。
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-warning/25 bg-warning/[0.06] px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
            子域名会进入 <span className="font-medium text-foreground">12 小时冷却期</span>
            ：期间你仍可重新认领，其他人无法抢注，防止 DNS / 证书残留导致劫持。冷却结束后释放给所有人。
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)}>
              取消
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {deleting ? "正在删除…" : "确认删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuotaBar({
  label,
  valuePct,
  right,
  sub,
  forceTone,
}: {
  label: string;
  valuePct: number;
  right: string;
  sub: string;
  forceTone?: "info" | "warning" | "danger";
}) {
  const tone =
    forceTone === "danger" || valuePct >= 100
      ? "bg-destructive"
      : forceTone === "warning" || valuePct >= 80
        ? "bg-warning"
        : forceTone === "info"
          ? "bg-info"
          : "bg-primary";
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-foreground">{label}</span>
        <span className="font-mono text-[11px] text-muted-foreground">{right}</span>
      </div>
      <Progress value={valuePct} className="mt-2" indicatorClassName={tone} />
      <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{sub}</span>
        <span
          className={cn(
            "font-mono",
            valuePct >= 100 ? "text-destructive" : valuePct >= 80 ? "text-warning" : "text-muted-foreground",
          )}
        >
          {Math.min(999, valuePct).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}
