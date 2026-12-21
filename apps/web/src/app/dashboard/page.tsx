"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowDownUp,
  ArrowUpRight,
  BookOpen,
  Clock,
  Copy,
  MoreHorizontal,
  Plus,
  Radio,
  RefreshCw,
  Terminal,
  Trash2,
  Wallet,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyButton } from "@/components/shared/copy-button";
import { QueryError } from "@/components/shared/query-error";
import { QuotaBanner } from "@/components/dashboard/quota-banner";
import { StatusDot } from "@/components/shared/status-dot";
import { UsageChart } from "@/components/dashboard/usage-chart";
import { useApi } from "@/hooks/use-api";
import { api, ApiClientError } from "@/lib/api";
import { publicConfig } from "@/lib/config";
import { protocolLabel, protocolTone, tunnelDisplay } from "@/lib/tunnel-ui";
import { cn } from "@/lib/utils";
import {
  buildConnectCommand,
  formatBytes,
  formatDateShort,
  formatRequests,
  formatUsdMicros,
} from "@modtunnel/shared";
import type { DashboardResponse, TunnelDTO } from "@modtunnel/shared";

const cliTemplate = buildConnectCommand("<YOUR_TOKEN>", publicConfig.relayUrl);

function MetricCard({
  label,
  value,
  suffix,
  hint,
  icon: Icon,
  children,
}: {
  label: string;
  value: string;
  suffix?: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
}) {
  return (
    <Card className="relative overflow-hidden p-5 transition-colors hover:border-foreground/15">
      <div className="flex items-start justify-between">
        <p className="text-[12.5px] font-medium text-muted-foreground">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-mono text-[26px] font-semibold leading-none tracking-tight text-foreground">{value}</span>
        {suffix && <span className="font-mono text-sm text-muted-foreground">{suffix}</span>}
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{hint}</p>
      {children}
    </Card>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[132px] rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[76px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[380px] rounded-2xl" />
      <Skeleton className="h-[260px] rounded-2xl" />
    </div>
  );
}

export default function DashboardOverviewPage() {
  const router = useRouter();
  const { data, loading, error, refetch } = useApi<DashboardResponse>("/api/dashboard", { pollMs: 15000 });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TunnelDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(message);
    } catch {
      toast.error("复制失败，请手动复制");
    }
  };

  const toggleEnabled = async (tunnel: TunnelDTO) => {
    if (busyId) return;
    setBusyId(tunnel.id);
    try {
      await api(`/api/tunnels/${tunnel.id}`, { method: "PATCH", body: { enabled: !tunnel.enabled } });
      toast.success(tunnel.enabled ? "隧道已停用，公网访问将返回 503" : "隧道已启用，等待 Agent 连接");
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "操作失败，请重试");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/api/tunnels/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(`已删除隧道 ${deleteTarget.subdomain.subdomain}，子域名进入冷却期`);
      setDeleteTarget(null);
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "删除失败，请重试");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !data) return <OverviewSkeleton />;
  if (error && !data) return <QueryError error={error} onRetry={refetch} className="mt-6" />;
  if (!data) return null;

  const { user, account, quota, metrics, series, tunnels } = data;
  const isTrial = account.planId === "trial";
  const sortedTunnels = tunnels;
  const updatedLabel = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">概览</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            欢迎回来，{user.name}。这是你的隧道与用量概况。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[11.5px] text-muted-foreground sm:inline-flex">
            <Clock className="size-3.5" />
            更新于 {updatedLabel}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={refetch}
            aria-label="刷新数据"
            title="刷新数据"
            className="size-9"
          >
            <RefreshCw className={cn(loading && "animate-spin")} />
          </Button>
          <Button asChild>
            <Link href="/dashboard/new">
              <Plus />
              新建隧道
            </Link>
          </Button>
        </div>
      </div>

      <QuotaBanner quota={quota} />

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="在线隧道"
          value={String(metrics.onlineTunnels)}
          suffix={`/ ${metrics.totalTunnels}`}
          hint={
            metrics.totalTunnels === 0
              ? "还没有隧道，点击下方「新建隧道」开始"
              : metrics.onlineTunnels > 0
                ? "Agent 已连接并保持心跳"
                : "等待 Agent 连接（运行 CLI 命令）"
          }
          icon={Radio}
        >
          <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <StatusDot status={metrics.onlineTunnels > 0 ? "online" : "offline"} ping={metrics.onlineTunnels > 0} />
            {metrics.onlineTunnels > 0 ? "实时转发中" : "当前无在线隧道"}
          </div>
        </MetricCard>

        <MetricCard
          label="本月请求数"
          value={formatRequests(metrics.monthRequests)}
          hint={`当日 ${formatRequests(metrics.todayRequests)} 次 · 周期 ${formatDateShort(quota.periodStart)} 起`}
          icon={Activity}
        />

        <MetricCard
          label="本月流量"
          value={formatBytes(metrics.monthBytes)}
          hint={`当日 ${formatBytes(metrics.todayBytes)} · 入站 + 出站合计`}
          icon={ArrowDownUp}
        />

        {isTrial ? (
          <MetricCard
            label="试用剩余时间"
            value={String(quota.trial?.daysLeft ?? 0)}
            suffix="天"
            hint={`试用额度已用 ${Math.min(100, quota.usedPct).toFixed(0)}% · 到期 ${formatDateShort(quota.trial?.expiresAt)}`}
            icon={Wallet}
          >
            <Progress
              value={quota.usedPct}
              className="mt-3"
              indicatorClassName={quota.usedPct >= 100 ? "bg-destructive" : quota.usedPct >= 80 ? "bg-warning" : "bg-primary"}
            />
          </MetricCard>
        ) : (
          <MetricCard
            label="账户余额"
            value={formatUsdMicros(account.balanceMicros)}
            hint={`本月预估 ${formatUsdMicros(account.periodCostMicros, true)} / 预算 ${formatUsdMicros(account.monthlyBudgetMicros)}`}
            icon={Wallet}
          >
            <Progress
              value={quota.pro?.budgetPct ?? 0}
              className="mt-3"
              indicatorClassName={
                (quota.pro?.budgetPct ?? 0) >= 100 ? "bg-destructive" : (quota.pro?.budgetPct ?? 0) >= 80 ? "bg-warning" : "bg-primary"
              }
            />
          </MetricCard>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          href="/dashboard/new"
          className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/35 hover:bg-accent/40"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <Plus className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-foreground">创建新隧道</p>
            <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">随机或自定义子域名，选择 TTL 与协议</p>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
        </Link>

        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
            <Terminal className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-foreground">复制 CLI 模板</p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{cliTemplate}</p>
          </div>
          <CopyButton
            text={cliTemplate}
            iconOnly
            size="icon-sm"
            variant="outline"
            label="复制 CLI 模板"
            toastLabel="CLI 模板已复制，请替换为你的 Token"
            className="shrink-0"
          />
        </div>

        <Link
          href="/docs"
          className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-accent/40"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
            <BookOpen className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-foreground">阅读文档</p>
            <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">安装、协议配置、自定义域名与错误码</p>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
        </Link>
      </div>

      {/* Chart */}
      <UsageChart hour={series.hour} day={series.day} />

      {/* Tunnels */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">我的隧道</h2>
            <Badge variant="secondary" className="font-mono">
              {tunnels.length}
            </Badge>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/new">
              <Plus />
              新建
            </Link>
          </Button>
        </div>

        {sortedTunnels.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <span className="grid size-12 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground">
              <Radio className="size-5" />
            </span>
            <p className="mt-4 text-sm font-medium text-foreground">还没有创建任何隧道</p>
            <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">
              创建第一条隧道，选择一个子域名，然后用一行命令把本地端口暴露到公网。
            </p>
            <Button asChild className="mt-5" size="sm">
              <Link href="/dashboard/new">
                <Plus />
                创建第一条隧道
              </Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="px-5 py-3 font-medium">隧道</th>
                    <th className="px-4 py-3 font-medium">协议</th>
                    <th className="px-4 py-3 font-medium">状态</th>
                    <th className="px-4 py-3 font-medium">延迟</th>
                    <th className="px-4 py-3 font-medium">今日流量</th>
                    <th className="px-5 py-3 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sortedTunnels.map((tunnel) => {
                    const display = tunnelDisplay(tunnel);
                    return (
                      <tr
                        key={tunnel.id}
                        className="group cursor-pointer transition-colors hover:bg-accent/30"
                        onClick={() => router.push(`/dashboard/tunnels/${tunnel.id}`)}
                      >
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/dashboard/tunnels/${tunnel.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="block"
                          >
                            <p className="text-[13.5px] font-medium text-foreground group-hover:text-primary">
                              {tunnel.name}
                            </p>
                            <p className="mt-0.5 font-mono text-[11.5px] text-muted-foreground">{tunnel.publicHost}</p>
                          </Link>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant={protocolTone(tunnel.protocol)} className="font-mono">
                            {protocolLabel(tunnel.protocol)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center gap-2 text-[12.5px] text-muted-foreground">
                            <StatusDot status={display.dot} ping={display.ping} />
                            {display.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[12.5px] text-muted-foreground">
                          {tunnel.status === "online" && tunnel.latencyMs != null ? `${tunnel.latencyMs} ms` : "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-[12.5px] text-foreground">{formatBytes(tunnel.usageToday.bytes)}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {formatRequests(tunnel.usageToday.requests)} 请求
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`打开 ${tunnel.name} 的操作菜单`}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>{tunnel.subdomain.subdomain}</DropdownMenuLabel>
                              <DropdownMenuItem onSelect={() => router.push(`/dashboard/tunnels/${tunnel.id}`)}>
                                <ArrowUpRight />
                                查看详情
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => void copy(tunnel.publicUrl, `${tunnel.publicHost} 已复制`)}>
                                <Copy />
                                复制公网地址
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {tunnel.status !== "expired" && (
                                <DropdownMenuItem disabled={busyId === tunnel.id} onSelect={() => void toggleEnabled(tunnel)}>
                                  <Radio />
                                  {tunnel.enabled ? "停用隧道" : "启用隧道"}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                className="text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg]:text-destructive"
                                onSelect={() => setDeleteTarget(tunnel)}
                              >
                                <Trash2 />
                                删除隧道
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="divide-y divide-border md:hidden">
              {sortedTunnels.map((tunnel) => {
                const display = tunnelDisplay(tunnel);
                return (
                  <div
                    key={tunnel.id}
                    className="cursor-pointer p-4 transition-colors active:bg-accent/30"
                    onClick={() => router.push(`/dashboard/tunnels/${tunnel.id}`)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-foreground">{tunnel.name}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{tunnel.publicHost}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <Badge variant={protocolTone(tunnel.protocol)} className="font-mono">
                          {protocolLabel(tunnel.protocol)}
                        </Badge>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button type="button" variant="ghost" size="icon-sm" aria-label="隧道操作">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => router.push(`/dashboard/tunnels/${tunnel.id}`)}>
                              <ArrowUpRight />
                              查看详情
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void copy(tunnel.publicUrl, `${tunnel.publicHost} 已复制`)}>
                              <Copy />
                              复制公网地址
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {tunnel.status !== "expired" && (
                              <DropdownMenuItem disabled={busyId === tunnel.id} onSelect={() => void toggleEnabled(tunnel)}>
                                <Radio />
                                {tunnel.enabled ? "停用隧道" : "启用隧道"}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              className="text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg]:text-destructive"
                              onSelect={() => setDeleteTarget(tunnel)}
                            >
                              <Trash2 />
                              删除隧道
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3 text-[11.5px]">
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <StatusDot status={display.dot} ping={display.ping} />
                        {display.label}
                        <span className="text-muted-foreground/40">·</span>
                        <span className="font-mono">
                          {tunnel.status === "online" && tunnel.latencyMs != null ? `${tunnel.latencyMs} ms` : "—"}
                        </span>
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {formatBytes(tunnel.usageToday.bytes)} · {formatRequests(tunnel.usageToday.requests)} req
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <p className="flex items-center justify-center gap-1.5 pb-2 text-[11px] text-muted-foreground/80">
        <span className="size-1.5 rounded-full bg-success" />
        数据每 15 秒自动刷新 · 计费单位为微美元（1 USD = 1,000,000 micros）
      </p>

      {/* Delete dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>删除隧道</DialogTitle>
            <DialogDescription>
              即将删除隧道「{deleteTarget?.name}」。公网地址{" "}
              <span className="font-mono text-foreground/85">{deleteTarget?.publicHost}</span>{" "}
              将立即停止转发。
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-warning/25 bg-warning/[0.06] px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
            子域名会进入 <span className="font-medium text-foreground">12 小时冷却期</span>
            ：冷却期内你仍可重新认领，其他人无法抢注，避免 DNS / 证书残留导致劫持。冷却结束后释放给所有人。
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void handleDelete()}>
              <Trash2 />
              {deleting ? "正在删除…" : "确认删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
