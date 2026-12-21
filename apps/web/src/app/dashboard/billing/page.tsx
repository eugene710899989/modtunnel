"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bitcoin,
  CalendarClock,
  Check,
  CircleAlert,
  CircleDollarSign,
  Coins,
  CreditCard,
  Download,
  Gauge,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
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
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { QueryError } from "@/components/shared/query-error";
import { QuotaBanner } from "@/components/dashboard/quota-banner";
import { useApi } from "@/hooks/use-api";
import { api, ApiClientError } from "@/lib/api";
import { publicConfig } from "@/lib/config";
import { quotaProgressTone } from "@/lib/tunnel-ui";
import { cn } from "@/lib/utils";
import {
  TOPUP_OPTIONS_MICROS,
  clampPct,
  formatBytes,
  formatDateShort,
  formatDateTime,
  formatInt,
  formatPriceMicros,
  formatRequests,
  formatUsdMicros,
  quotaBlockedMessage,
} from "@modtunnel/shared";
import type {
  BillingResponse,
  PaymentDTO,
  TopupResponse,
  UsageBreakdownRow,
} from "@modtunnel/shared";

type TopupProvider = "crypto" | "paypal" | "card";
type BudgetPatchResponse = Pick<BillingResponse, "account" | "plan" | "quota">;

const BUDGET_PRESETS_DOLLARS = [5, 10, 25, 50] as const;
const TOPUP_MIN_MICROS = 5_000_000;
const TOPUP_MAX_MICROS = 100_000_000;
const EMPTY_BREAKDOWN: UsageBreakdownRow[] = [];
const EMPTY_PAYMENTS: PaymentDTO[] = [];

const providerMeta: Record<TopupProvider, { label: string; hint: string; icon: React.ComponentType<{ className?: string }> }> = {
  crypto: { label: "加密货币", hint: "USDT / USDC 等", icon: Bitcoin },
  paypal: { label: "PayPal", hint: "国际账户收付", icon: Wallet },
  card: { label: "银行卡", hint: "Visa / Mastercard", icon: CreditCard },
};

function formatDollarsInput(micros: number): string {
  return (micros / 1_000_000).toFixed(2).replace(/\.?0+$/, "");
}

function paymentProviderMeta(provider: string) {
  if (provider === "crypto" || provider === "paypal" || provider === "card") return providerMeta[provider];
  return { label: provider, hint: "其他渠道", icon: Receipt };
}

function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function QuotaMeter({
  label,
  value,
  limit,
  pct,
  hint,
}: {
  label: string;
  value: string;
  limit?: string;
  pct: number;
  hint?: string;
}) {
  const clamped = clampPct(pct);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] text-muted-foreground">{label}</span>
        <span className="font-mono text-[12px] text-foreground/90">
          {value}
          {limit && <span className="text-muted-foreground"> / {limit}</span>}
        </span>
      </div>
      <Progress value={clamped} indicatorClassName={quotaProgressTone(pct)} className="mt-2 h-2 bg-secondary" />
      {(hint || pct >= 80) && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          {hint || `已使用 ${clamped.toFixed(0)}%，到达上限后转发会自动暂停`}
        </p>
      )}
    </div>
  );
}

function BillingSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Skeleton className="h-[360px] rounded-2xl" />
        <Skeleton className="h-[360px] rounded-2xl" />
      </div>
      <Skeleton className="h-[320px] rounded-2xl" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Skeleton className="h-[240px] rounded-2xl" />
        <Skeleton className="h-[240px] rounded-2xl" />
      </div>
    </div>
  );
}

export default function BillingPage() {
  const { data, loading, error, refetch, setData } = useApi<BillingResponse>("/api/billing", { pollMs: 20000 });

  const [budgetInput, setBudgetInput] = useState("");
  const [budgetBusy, setBudgetBusy] = useState<"budget" | "cap" | null>(null);

  const [topupOpen, setTopupOpen] = useState(false);
  const [topupPreset, setTopupPreset] = useState<number | "custom">(10_000_000);
  const [topupCustom, setTopupCustom] = useState("");
  const [topupProvider, setTopupProvider] = useState<TopupProvider>("crypto");
  const [topupError, setTopupError] = useState<string | null>(null);
  const [toppingUp, setToppingUp] = useState(false);

  const [showAllBreakdown, setShowAllBreakdown] = useState(false);

  const budgetMicros = data?.account.monthlyBudgetMicros;
  useEffect(() => {
    if (budgetMicros !== undefined) setBudgetInput(formatDollarsInput(budgetMicros));
  }, [budgetMicros]);

  const breakdown = data?.breakdown ?? EMPTY_BREAKDOWN;
  const payments = data?.payments ?? EMPTY_PAYMENTS;

  const breakdownTotals = useMemo(
    () =>
      breakdown.reduce(
        (acc, row) => ({
          requests: acc.requests + row.requests,
          bytes: acc.bytes + row.bytes,
          costMicros: acc.costMicros + row.costMicros,
        }),
        { requests: 0, bytes: 0, costMicros: 0 },
      ),
    [breakdown],
  );

  if (loading && !data) return <BillingSkeleton />;
  if (error && !data) return <QueryError error={error} onRetry={refetch} />;
  if (!data) return null;

  const { account, plan, quota } = data;
  const isTrial = account.planId === "trial";
  const hardCapEnabled = account.hardCapEnabled;
  const trial = isTrial ? quota.trial : null;
  const pro = !isTrial ? quota.pro : null;

  const parsedBudget = Number(budgetInput);
  const budgetValid =
    budgetInput.trim() !== "" && Number.isFinite(parsedBudget) && parsedBudget >= 1 && parsedBudget <= 1_000_000;
  const nextBudgetMicros = Math.round(parsedBudget * 1_000_000);
  const budgetDirty = budgetValid && nextBudgetMicros !== account.monthlyBudgetMicros;

  const customNum = Number(topupCustom);
  const customValid =
    topupCustom.trim() !== "" &&
    /^\d+(\.\d{0,2})?$/.test(topupCustom.trim()) &&
    Number.isFinite(customNum) &&
    customNum * 1_000_000 >= TOPUP_MIN_MICROS &&
    customNum * 1_000_000 <= TOPUP_MAX_MICROS;
  const topupAmountMicros = topupPreset === "custom" ? (customValid ? Math.round(customNum * 1_000_000) : 0) : topupPreset;
  const topupAmountValid = topupAmountMicros >= TOPUP_MIN_MICROS && topupAmountMicros <= TOPUP_MAX_MICROS;

  const budgetUsagePct = account.monthlyBudgetMicros > 0 ? (account.periodCostMicros / account.monthlyBudgetMicros) * 100 : 0;

  const openTopup = () => {
    setTopupPreset(10_000_000);
    setTopupCustom("");
    setTopupProvider("crypto");
    setTopupError(null);
    setTopupOpen(true);
  };

  const patchBudget = async (
    payload: { monthlyBudgetMicros?: number; hardCapEnabled?: boolean },
    successMessage: string,
  ) => {
    if (budgetBusy) return;
    setBudgetBusy(payload.hardCapEnabled !== undefined ? "cap" : "budget");
    try {
      const res = await api<BudgetPatchResponse>("/api/billing/budget", { method: "PATCH", body: payload });
      setData((prev) => (prev ? { ...prev, account: res.account, plan: res.plan, quota: res.quota } : prev));
      if (res.quota.blocked) {
        toast.warning(successMessage, {
          description: `${quotaBlockedMessage(res.quota.blockedReason)}公网访问目前会返回 402 页面。`,
        });
      } else {
        toast.success(successMessage);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "保存失败，请稍后重试");
    } finally {
      setBudgetBusy(null);
    }
  };

  const handleSaveBudget = () => {
    if (!budgetValid || !budgetDirty) return;
    void patchBudget({ monthlyBudgetMicros: nextBudgetMicros }, `每月预算已更新为 ${formatUsdMicros(nextBudgetMicros)}`);
  };

  const handleToggleHardCap = (checked: boolean) => {
    if (budgetBusy) return;
    void patchBudget(
      { hardCapEnabled: checked },
      checked
        ? "已开启预算硬上限，达到预算即自动暂停"
        : "已关闭预算硬上限，超出预算后会继续扣减余额",
    );
  };

  const handleTopup = async () => {
    if (toppingUp) return;
    if (!topupAmountValid) {
      setTopupError("充值金额需为 $5 – $100，最多两位小数");
      return;
    }
    const wasTrial = isTrial;
    setToppingUp(true);
    setTopupError(null);
    try {
      const res = await api<TopupResponse>("/api/billing/topup", {
        method: "POST",
        body: { amountMicros: topupAmountMicros, provider: topupProvider },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              account: res.account,
              plan: res.plan,
              quota: res.quota,
              payments: [res.payment, ...prev.payments],
            }
          : prev,
      );
      setTopupOpen(false);
      toast.success(wasTrial ? "充值成功，已升级为按量计费" : "充值成功，余额已到账", {
        description: `已入账 ${formatUsdMicros(res.payment.amountMicros)}（Demo 模拟支付，未真实扣款）`,
      });
      refetch();
    } catch (err) {
      setTopupError(err instanceof ApiClientError ? err.message : "充值失败，请稍后重试");
    } finally {
      setToppingUp(false);
    }
  };

  const handleExportCsv = () => {
    if (breakdown.length === 0) {
      toast.error("暂无可导出的用量记录");
      return;
    }
    const header = ["日期", "隧道ID", "隧道名称", "子域名", "请求数", "入站字节", "出站字节", "总流量字节", "预估费用(USD)"];
    const rows = breakdown.map((row) => [
      row.day,
      row.tunnelId,
      row.tunnelName,
      row.subdomain,
      row.requests,
      row.ingressBytes,
      row.egressBytes,
      row.bytes,
      (row.costMicros / 1_000_000).toFixed(6),
    ]);
    const csv = [header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `modtunnel-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`已导出 ${breakdown.length} 条用量记录`);
  };

  const visibleBreakdown = showAllBreakdown ? breakdown : breakdown.slice(0, 8);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-primary">Billing</p>
          <h1 className="mt-2 text-[26px] font-semibold leading-none tracking-[-0.03em] text-foreground">用量与计费</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
            按真实请求数与流量计费，每一笔费用都能追溯到隧道与日期；余额或预算触顶时自动暂停转发，不会产生超额账单。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw />
            刷新
          </Button>
          <Button size="sm" onClick={openTopup}>
            <Wallet />
            {isTrial ? "充值并升级" : "充值余额"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning/[0.06] px-4 py-2.5 text-[12px] text-muted-foreground">
          <span>刷新数据失败，当前展示的是上一次成功获取的数据。</span>
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => refetch()}>
            重试
          </Button>
        </div>
      )}

      <QuotaBanner quota={quota} />

      {/* Plan + Budget */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Sparkles className="size-4 text-muted-foreground" />
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">当前套餐</h2>
            </div>
            <Badge variant={isTrial ? "info" : "success"}>{isTrial ? `${plan.trialDays} 天免费试用` : "按量计费"}</Badge>
          </div>

          <div className="space-y-5 p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">{plan.name}</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">{plan.tagline}</p>
              </div>
              {isTrial ? (
                <div className="text-right">
                  <p className="font-mono text-[24px] font-semibold leading-none tracking-tight text-foreground">
                    {trial?.daysLeft ?? 0}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">天剩余</span>
                  </p>
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {trial?.expiresAt ? `${formatDateTime(trial.expiresAt)} 到期` : "—"}
                  </p>
                </div>
              ) : (
                <div className="text-right">
                  <p className="font-mono text-[24px] font-semibold leading-none tracking-tight text-foreground">
                    {formatUsdMicros(account.balanceMicros)}
                  </p>
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">可用余额</p>
                </div>
              )}
            </div>

            {isTrial && trial && (
              <div className="space-y-4">
                <QuotaMeter
                  label="请求额度"
                  value={formatRequests(quota.periodRequests)}
                  limit={formatRequests(trial.requestsLimit)}
                  pct={trial.requestsPct}
                  hint={`已使用 ${clampPct(trial.requestsPct).toFixed(1)}% · 剩余 ${formatInt(trial.remainingRequests)} 次请求`}
                />
                <QuotaMeter
                  label="流量额度"
                  value={formatBytes(quota.periodBytes)}
                  limit={formatBytes(trial.bytesLimit)}
                  pct={trial.bytesPct}
                  hint={`已使用 ${clampPct(trial.bytesPct).toFixed(1)}% · 剩余 ${formatBytes(trial.remainingBytes)}`}
                />
                <QuotaMeter
                  label="试用时间"
                  value={`${clampPct(trial.timePct).toFixed(0)}%`}
                  pct={trial.timePct}
                  hint={
                    trial.expired
                      ? "试用已到期，转发已暂停"
                      : `试用周期已过 ${clampPct(trial.timePct).toFixed(0)}%，剩余 ${trial.daysLeft} 天`
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-3">
                  <p className="text-[12px] leading-relaxed text-muted-foreground">
                    试用期间不收取任何费用。请求、流量或时间任一额度用尽后转发会自动暂停；充值{" "}
                    {formatPriceMicros(plan.minTopupMicros)} 起即可升级为按量计费。
                  </p>
                  <Button size="sm" onClick={openTopup} className="shrink-0">
                    充值并升级
                    <ArrowUpRight />
                  </Button>
                </div>
              </div>
            )}

            {!isTrial && pro && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-background/60 px-3.5 py-3">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">按量单价</p>
                    <p className="mt-1.5 text-[13px] font-medium text-foreground">
                      {formatUsdMicros(plan.pricePerMillionRequestsMicros, true)}
                      <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">/ 百万请求</span>
                    </p>
                    <p className="mt-1 text-[13px] font-medium text-foreground">
                      {formatUsdMicros(plan.pricePerGbMicros, true)}
                      <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">/ GB 流量</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background/60 px-3.5 py-3">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">本周期预估费用</p>
                    <p className="mt-1.5 font-mono text-[18px] font-semibold leading-none tracking-tight text-foreground">
                      {formatUsdMicros(quota.periodCostMicros, true)}
                    </p>
                    <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                      占预算 {clampPct(budgetUsagePct).toFixed(1)}% · 剩余 {formatUsdMicros(pro.budgetRemainingMicros)}
                    </p>
                  </div>
                </div>
                <QuotaMeter
                  label="本月预算使用"
                  value={formatUsdMicros(quota.periodCostMicros, true)}
                  limit={formatUsdMicros(account.monthlyBudgetMicros)}
                  pct={budgetUsagePct}
                  hint={
                    hardCapEnabled
                      ? "达到 100% 将自动暂停转发（硬上限已开启）"
                      : "硬上限已关闭：达到预算后仍会继续扣减余额，直到余额用尽才暂停"
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="size-3.5 text-success" />
                      无月租、无最低消费
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="size-3.5 text-success" />
                      暂停期间不计费
                    </span>
                  </div>
                  <Button size="sm" variant="outline" onClick={openTopup} className="shrink-0">
                    <Wallet />
                    充值余额
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-muted-foreground">本周期请求</p>
                <p className="mt-1 font-mono text-[13px] font-medium text-foreground">{formatInt(quota.periodRequests)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">本周期流量</p>
                <p className="mt-1 font-mono text-[13px] font-medium text-foreground">{formatBytes(quota.periodBytes)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">本周期预估费用</p>
                <p className="mt-1 font-mono text-[13px] font-medium text-foreground">
                  {formatUsdMicros(quota.periodCostMicros, true)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">计费周期</p>
                <p className="mt-1 font-mono text-[12px] font-medium text-foreground">
                  {formatDateShort(quota.periodStart)} – {formatDateShort(quota.periodEnd)}
                </p>
              </div>
            </div>
          </div>
        </Card>

        {/* Budget control */}
        <Card className="overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Gauge className="size-4 text-muted-foreground" />
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">预算与硬上限</h2>
            </div>
            <Badge variant={hardCapEnabled ? "success" : "warning"}>{hardCapEnabled ? "硬上限已开启" : "硬上限已关闭"}</Badge>
          </div>

          <div className="space-y-5 p-5">
            {isTrial && (
              <div className="flex items-start gap-2 rounded-lg border border-info/25 bg-info/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-info" />
                <span>免费试用期间不按预算扣费；以下预算会在升级为按量计费后生效。</span>
              </div>
            )}

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-foreground">预算硬上限</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  开启后，本周期预估费用达到月预算时立即暂停转发并返回 402 说明页，不再累计费用。
                </p>
              </div>
              <Switch
                checked={hardCapEnabled}
                onCheckedChange={handleToggleHardCap}
                disabled={budgetBusy !== null}
                aria-label="预算硬上限"
                className="mt-0.5 shrink-0"
              />
            </div>

            {!hardCapEnabled && (
              <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                <span>硬上限已关闭：超出预算后仍会继续转发并扣减余额，直到余额用尽才暂停。存在账单超出预期的风险。</span>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-muted-foreground">每月预算（USD）</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  当前 {formatUsdMicros(account.monthlyBudgetMicros)}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {BUDGET_PRESETS_DOLLARS.map((dollars) => {
                  const active = budgetValid && parsedBudget === dollars;
                  return (
                    <button
                      key={dollars}
                      type="button"
                      onClick={() => setBudgetInput(String(dollars))}
                      disabled={budgetBusy !== null}
                      className={cn(
                        "h-9 rounded-lg border font-mono text-[12.5px] font-medium transition-colors disabled:opacity-50",
                        active
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border bg-background/60 text-muted-foreground hover:border-foreground/15 hover:text-foreground",
                      )}
                    >
                      ${dollars}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] text-muted-foreground">
                    $
                  </span>
                  <Input
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value.replace(/[^\d.]/g, ""))}
                    inputMode="decimal"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="每月预算金额（美元）"
                    className="h-9 pl-7 font-mono text-[12.5px]"
                    placeholder="自定义金额"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveBudget}
                  disabled={!budgetDirty || budgetBusy !== null}
                  className="h-9"
                >
                  {budgetBusy === "budget" && <Loader2 className="animate-spin" />}
                  {budgetBusy === "budget" ? "保存中…" : "保存预算"}
                </Button>
              </div>
              {!budgetValid && (
                <p className="text-[11px] text-destructive">请输入 $1 – $1,000,000 之间的金额。</p>
              )}
              {budgetValid && (
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>本周期已用 {formatUsdMicros(quota.periodCostMicros, true)}</span>
                    <span>{clampPct((quota.periodCostMicros / Math.max(1, nextBudgetMicros)) * 100).toFixed(1)}%</span>
                  </div>
                  <Progress
                    value={clampPct((quota.periodCostMicros / Math.max(1, nextBudgetMicros)) * 100)}
                    indicatorClassName={quotaProgressTone((quota.periodCostMicros / Math.max(1, nextBudgetMicros)) * 100)}
                    className="mt-1.5 h-1.5 bg-secondary"
                  />
                </div>
              )}
            </div>

            <p className="border-t border-border pt-4 text-[11.5px] leading-relaxed text-muted-foreground">
              80% 时控制台会给出预警提示；达到 100% 时仅当硬上限开启才自动暂停。修改预算或开关后立即生效，所有转发节点共享同一额度状态。
            </p>
          </div>
        </Card>
      </div>

      {/* Usage breakdown */}
      <Card className="overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Coins className="size-4 text-muted-foreground" />
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">按量计费明细</h2>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">最近 30 天 · 按日期与隧道汇总</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden items-baseline gap-3 pr-2 text-[11.5px] text-muted-foreground md:flex">
              <span>
                合计 <span className="font-mono text-foreground/85">{formatInt(breakdownTotals.requests)}</span> 次
              </span>
              <span>
                <span className="font-mono text-foreground/85">{formatBytes(breakdownTotals.bytes)}</span>
              </span>
              <span>
                <span className="font-mono text-foreground/85">{formatUsdMicros(breakdownTotals.costMicros, true)}</span>
              </span>
            </div>
            <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={breakdown.length === 0}>
              <Download />
              导出 CSV
            </Button>
          </div>
        </div>

        {breakdown.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <span className="mb-3 grid size-10 place-items-center rounded-full border border-border bg-secondary text-muted-foreground">
              <Receipt className="size-4" />
            </span>
            <p className="text-sm font-medium text-foreground">最近 30 天暂无用量记录</p>
            <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">
              当请求经过你的隧道后，这里会按日与隧道维度展示请求数、流量和预估费用。
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-border bg-background/40 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="px-5 py-2.5 font-medium">日期</th>
                    <th className="px-4 py-2.5 font-medium">隧道</th>
                    <th className="px-4 py-2.5 text-right font-medium">请求数</th>
                    <th className="px-4 py-2.5 text-right font-medium">入站 / 出站</th>
                    <th className="px-4 py-2.5 text-right font-medium">总流量</th>
                    <th className="px-5 py-2.5 text-right font-medium">预估费用</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleBreakdown.map((row) => (
                    <tr key={`${row.day}-${row.tunnelId}`} className="transition-colors hover:bg-accent/40">
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-[12px] text-muted-foreground">{row.day}</td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] font-medium text-foreground">{row.tunnelName}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                          {row.subdomain ? `${row.subdomain}.${publicConfig.tunnelDomain}` : row.tunnelId}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12.5px] text-foreground">
                        {formatInt(row.requests)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[11.5px] text-muted-foreground">
                        ↓ {formatBytes(row.ingressBytes)} / ↑ {formatBytes(row.egressBytes)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12.5px] text-foreground">
                        {formatBytes(row.bytes)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[12.5px] font-medium text-foreground">
                        {formatUsdMicros(row.costMicros, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-background/40">
                    <td colSpan={2} className="px-5 py-3 text-[12px] font-medium text-muted-foreground">
                      合计（{breakdown.length} 条记录）
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[12.5px] font-medium text-foreground">
                      {formatInt(breakdownTotals.requests)}
                    </td>
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3 text-right font-mono text-[12.5px] font-medium text-foreground">
                      {formatBytes(breakdownTotals.bytes)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-[12.5px] font-medium text-foreground">
                      {formatUsdMicros(breakdownTotals.costMicros, true)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="divide-y divide-border sm:hidden">
              {visibleBreakdown.map((row) => (
                <div key={`${row.day}-${row.tunnelId}`} className="space-y-2.5 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-foreground">{row.tunnelName}</p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{row.subdomain || row.tunnelId}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[12.5px] font-medium text-foreground">
                      {formatUsdMicros(row.costMicros, true)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11.5px] text-muted-foreground">
                    <span>{row.day}</span>
                    <span>{formatInt(row.requests)} 次请求</span>
                    <span>{formatBytes(row.bytes)}</span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground/80">
                    入站 {formatBytes(row.ingressBytes)} · 出站 {formatBytes(row.egressBytes)}
                  </p>
                </div>
              ))}
              <div className="flex items-center justify-between bg-background/40 px-4 py-3 text-[12px]">
                <span className="font-medium text-muted-foreground">合计</span>
                <span className="font-mono font-medium text-foreground">
                  {formatInt(breakdownTotals.requests)} 次 · {formatBytes(breakdownTotals.bytes)} ·{" "}
                  {formatUsdMicros(breakdownTotals.costMicros, true)}
                </span>
              </div>
            </div>

            {breakdown.length > 8 && (
              <div className="flex justify-center border-t border-border px-5 py-3">
                <Button variant="ghost" size="sm" onClick={() => setShowAllBreakdown((v) => !v)}>
                  {showAllBreakdown ? "收起明细" : `显示全部 ${breakdown.length} 条记录`}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Payments + policy */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Receipt className="size-4 text-muted-foreground" />
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">支付记录</h2>
            </div>
            <span className="text-[11.5px] text-muted-foreground">最近 20 笔</span>
          </div>

          {payments.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <span className="mb-3 grid size-10 place-items-center rounded-full border border-border bg-secondary text-muted-foreground">
                <CircleDollarSign className="size-4" />
              </span>
              <p className="text-sm font-medium text-foreground">暂无支付记录</p>
              <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-muted-foreground">
                完成首次充值后，支付流水与入账状态会显示在这里。
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={openTopup}>
                <Wallet />
                {isTrial ? "充值并升级" : "充值余额"}
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {payments.map((payment) => {
                const meta = paymentProviderMeta(payment.provider);
                const Icon = meta.icon;
                const paid = payment.status === "paid";
                return (
                  <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-foreground">
                          {meta.label}
                          <Badge variant={paid ? "success" : "warning"}>{paid ? "已支付" : payment.status}</Badge>
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={payment.id}>
                          {payment.id}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                          <CalendarClock className="size-3" />
                          {formatDateTime(payment.paidAt || payment.createdAt)}
                          {meta.hint ? ` · ${meta.hint}` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[13px] font-semibold text-foreground">
                      +{formatUsdMicros(payment.amountMicros)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="size-4 text-muted-foreground" />
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">超额与熔断策略</h2>
            </div>
            <Badge variant="outline">402 优先于账单</Badge>
          </div>
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              {[
                { label: "80% 预警", tone: "warning" as const, icon: TriangleAlert },
                { label: "100% 熔断", tone: "danger" as const, icon: ShieldCheck },
                { label: "返回 402", tone: "info" as const, icon: CircleAlert },
              ].map((step, index) => (
                <div key={step.label} className="flex flex-1 items-center gap-2">
                  <div
                    className={cn(
                      "flex flex-1 flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center",
                      step.tone === "warning" && "border-warning/25 bg-warning/[0.06] text-warning",
                      step.tone === "danger" && "border-destructive/25 bg-destructive/[0.06] text-destructive",
                      step.tone === "info" && "border-info/25 bg-info/[0.06] text-info",
                    )}
                  >
                    <step.icon className="size-4" />
                    <span className="text-[11.5px] font-medium">{step.label}</span>
                  </div>
                  {index < 2 && <span className="text-muted-foreground/50">→</span>}
                </div>
              ))}
            </div>

            <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              <li className="flex gap-2">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-warning" />
                <span>
                  <span className="font-medium text-foreground">80% 预警：</span>
                  请求、流量、试用时间或月度预算达到 80% 时，控制台显示预警横幅，方便提前调整预算或充值。
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-destructive" />
                <span>
                  <span className="font-medium text-foreground">100% 自动暂停：</span>
                  试用额度用尽、余额耗尽，或开启硬上限且本月费用达到预算时，系统立即停止转发并返回带说明的 402 页面；控制台同时禁止新建隧道。
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-info" />
                <span>
                  <span className="font-medium text-foreground">立即恢复：</span>
                  充值、提高月预算或关闭硬上限后，额度状态立即更新，转发自动恢复，无需重启或重新部署。
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary" />
                <span>
                  <span className="font-medium text-foreground">不会产生惊喜账单：</span>
                  暂停期间不再计费，也不会累计欠费；所有费用都来自已实际转发的请求与流量。
                </span>
              </li>
            </ul>

            <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
              <span className="text-[11.5px] text-muted-foreground">需要了解计费公式与支付渠道？</span>
              <Link
                href="/docs#billing"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-primary transition-colors hover:text-primary/80"
              >
                阅读计费文档
                <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          </div>
        </Card>
      </div>

      {/* Top-up dialog */}
      <Dialog
        open={topupOpen}
        onOpenChange={(open) => {
          if (toppingUp) return;
          setTopupOpen(open);
          if (!open) setTopupError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isTrial ? "充值并升级为按量计费" : "充值余额"}</DialogTitle>
            <DialogDescription>
              {isTrial
                ? `充值后立即结束试用并切换为按量计费（${formatUsdMicros(plan.pricePerMillionRequestsMicros, true)} / 百万请求 + ${formatUsdMicros(plan.pricePerGbMicros, true)} / GB），充值金额全额进入账户余额。`
                : "充值金额将立即进入账户余额，用于按量扣费；单次充值 $5 起。"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <p className="mb-2 text-[12px] font-medium text-muted-foreground">充值金额</p>
              <div className="grid grid-cols-4 gap-2">
                {TOPUP_OPTIONS_MICROS.map((micros) => {
                  const active = topupPreset === micros;
                  return (
                    <button
                      key={micros}
                      type="button"
                      onClick={() => setTopupPreset(micros)}
                      disabled={toppingUp}
                      className={cn(
                        "h-10 rounded-lg border font-mono text-[13px] font-medium transition-colors disabled:opacity-50",
                        active
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border bg-background/60 text-muted-foreground hover:border-foreground/15 hover:text-foreground",
                      )}
                    >
                      ${micros / 1_000_000}
                    </button>
                  );
                })}
              </div>
              <div className="relative mt-2">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] text-muted-foreground">
                  $
                </span>
                <Input
                  value={topupCustom}
                  onChange={(e) => {
                    setTopupCustom(e.target.value.replace(/[^\d.]/g, ""));
                    setTopupPreset("custom");
                  }}
                  onFocus={() => setTopupPreset("custom")}
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="自定义充值金额（美元）"
                  placeholder="自定义金额（$5 – $100）"
                  className="h-10 pl-7 font-mono text-[13px]"
                  disabled={toppingUp}
                />
              </div>
              {topupPreset === "custom" && !customValid && (
                <p className="mt-1.5 text-[11px] text-destructive">请输入 $5 – $100 之间的金额，最多两位小数。</p>
              )}
            </div>

            <div>
              <p className="mb-2 text-[12px] font-medium text-muted-foreground">支付方式</p>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(providerMeta) as TopupProvider[]).map((key) => {
                  const meta = providerMeta[key];
                  const Icon = meta.icon;
                  const active = topupProvider === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTopupProvider(key)}
                      disabled={toppingUp}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors disabled:opacity-50",
                        active
                          ? "border-primary/50 bg-primary/[0.08] text-foreground"
                          : "border-border bg-background/60 text-muted-foreground hover:border-foreground/15 hover:text-foreground",
                      )}
                    >
                      <Icon className={cn("size-4", active ? "text-primary" : "")} />
                      <span className="text-[12px] font-medium">{meta.label}</span>
                      <span className="text-[10.5px] leading-tight text-muted-foreground">{meta.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
              <span>
                Demo 模式：点击「确认充值」会直接模拟支付成功并入账，不会发起真实扣款。接入真实收款（加密货币 / PayPal /
                银行卡）需配置对应回调并关闭 DEMO_MODE，详见文档「收款方案」。
              </span>
            </div>

            {topupError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground"
              >
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                <span>{topupError}</span>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setTopupOpen(false)}
              disabled={toppingUp}
            >
              取消
            </Button>
            <Button type="button" onClick={() => void handleTopup()} disabled={toppingUp || !topupAmountValid}>
              {toppingUp ? <Loader2 className="animate-spin" /> : <Wallet />}
              {toppingUp ? "正在处理…" : `确认充值 ${topupAmountValid ? formatUsdMicros(topupAmountMicros) : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
