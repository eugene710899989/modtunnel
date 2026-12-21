import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { quotaBlockedMessage } from "@modtunnel/shared";
import type { QuotaState } from "@modtunnel/shared";

export function QuotaBanner({ quota }: { quota: QuotaState }) {
  if (quota.blocked) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="text-[13px] font-medium text-foreground">转发已暂停</p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
              {quotaBlockedMessage(quota.blockedReason)} 公网访问目前会返回 402 页面，且不会继续计费。
            </p>
          </div>
        </div>
        <Button asChild size="sm" className="shrink-0">
          <Link href="/dashboard/billing">
            {quota.planId === "trial" ? "充值并升级" : "前往充值"}
            <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  }
  if (quota.status !== "warning") return null;
  const isTrial = quota.planId === "trial";
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <div>
          <p className="text-[13px] font-medium text-foreground">
            {isTrial ? "免费试用额度即将用尽" : "本月用量接近预算上限"}
          </p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
            {isTrial
              ? `已使用 ${Math.min(100, quota.usedPct).toFixed(0)}% 的试用额度，剩余 ${quota.trial?.daysLeft ?? 0} 天。用尽后转发会自动暂停，不会产生费用。`
              : `本月预估费用已达到预算的 ${Math.min(100, quota.usedPct).toFixed(0)}%，达到 100% 时将自动暂停转发。`}
          </p>
        </div>
      </div>
      <Button asChild size="sm" variant="outline" className="shrink-0">
        <Link href="/dashboard/billing">
          {isTrial ? "查看升级选项" : "调整预算"}
          <ArrowRight />
        </Link>
      </Button>
    </div>
  );
}
