"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CreditCard,
  LayoutDashboard,
  Menu,
  Plus,
  Radio,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo, LogoMark } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { useApi } from "@/hooks/use-api";
import { publicConfig } from "@/lib/config";
import { cn } from "@/lib/utils";
import { formatUsdMicros } from "@modtunnel/shared";
import type { BillingAccountDTO, Plan, QuotaState, UserDTO } from "@modtunnel/shared";

interface MeResponse {
  user: UserDTO;
  account: BillingAccountDTO;
  plan: Plan;
  quota: QuotaState;
}

const primaryNav = [
  { href: "/dashboard", label: "概览", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/new", label: "新建隧道", icon: Plus, exact: false },
  { href: "/dashboard/billing", label: "用量与计费", icon: CreditCard, exact: false },
];

const resourceNav = [
  { href: "/docs", label: "文档", icon: BookOpen },
  { href: "/docs#quickstart", label: "快速开始", icon: Star },
  { href: "/docs#security", label: "安全与防滥用", icon: ShieldCheck },
];

function pageTitle(pathname: string): string {
  if (pathname === "/dashboard") return "概览";
  if (pathname === "/dashboard/new") return "新建隧道";
  if (pathname.startsWith("/dashboard/tunnels/")) return "隧道详情";
  if (pathname.startsWith("/dashboard/billing")) return "用量与计费";
  return "控制台";
}

function WorkspaceCard({ me }: { me: MeResponse | null }) {
  const isTrial = me?.account.planId === "trial";
  const quota = me?.quota;
  return (
    <div className="rounded-xl border border-border bg-background/70 p-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary font-mono text-[11px] font-semibold text-foreground">
          DW
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-foreground">{me?.user.name || "Demo Workspace"}</p>
          <p className="truncate text-[11px] text-muted-foreground">{me?.user.email || "demo@moddev.net"}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        {me ? (
          <>
            <Badge variant={isTrial ? "outline" : "success"} className="text-[10px]">
              {isTrial ? "Free Trial" : "Pay as you go"}
            </Badge>
            <span className="font-mono text-[11px] text-muted-foreground">
              {isTrial
                ? `剩余 ${quota?.trial?.daysLeft ?? 0} 天`
                : `余额 ${formatUsdMicros(me.account.balanceMicros)}`}
            </span>
          </>
        ) : (
          <>
            <Skeleton className="h-4 w-20 rounded-full" />
            <Skeleton className="h-3.5 w-16" />
          </>
        )}
      </div>
      {quota && (
        <div className="mt-2.5">
          <Progress
            value={quota.usedPct}
            className="h-1"
            indicatorClassName={quota.usedPct >= 100 ? "bg-destructive" : quota.usedPct >= 80 ? "bg-warning" : "bg-primary"}
          />
          <p className="mt-1.5 text-[10.5px] text-muted-foreground">
            {isTrial ? "试用额度已用" : "本月预算已用"} {Math.min(100, quota.usedPct).toFixed(0)}%
          </p>
        </div>
      )}
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { data: me } = useApi<MeResponse>("/api/me");

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-border px-4">
        <Logo />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          aria-label="关闭导航"
          onClick={() => setOpen(false)}
        >
          <X />
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="控制台导航">
        <p className="px-2.5 pb-2 text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground/70">工作区</p>
        <div className="space-y-0.5">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                {active && (
                  <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-primary" aria-hidden="true" />
                )}
                <Icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground/80")} />
                {item.label}
              </Link>
            );
          })}
        </div>

        <p className="mt-6 px-2.5 pb-2 text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground/70">
          资源
        </p>
        <div className="space-y-0.5">
          {resourceNav.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/docs" && pathname === "/docs";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                  active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Icon className="size-4 text-muted-foreground/80" />
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="mt-6 rounded-xl border border-dashed border-border px-3 py-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
            <Radio className="size-3.5 text-primary" />
            接入地址
          </div>
          <p className="mt-1.5 break-all font-mono text-[10.5px] leading-relaxed text-muted-foreground">
            {publicConfig.relayUrl}
          </p>
          <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-muted-foreground/80">
            *.{publicConfig.tunnelDomain}
          </p>
        </div>
      </nav>

      <div className="border-t border-border p-3">
        <WorkspaceCard me={me} />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r border-border bg-card/40 lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <aside className="animate-fade-in absolute inset-y-0 left-0 w-[264px] border-r border-border bg-card shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="打开导航"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>
            <LogoMark className="size-7 lg:hidden" />
            <div className="flex items-center gap-2">
              <h1 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">{pageTitle(pathname)}</h1>
              <span className="hidden text-xs text-muted-foreground/60 sm:inline">/</span>
              <span className="hidden text-xs text-muted-foreground sm:inline">Demo Workspace</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="hidden gap-1.5 border-primary/25 bg-primary/[0.06] text-primary sm:inline-flex">
              <span className="size-1.5 rounded-full bg-primary" />
              Demo 模式
            </Badge>
            <ThemeToggle />
            <Link
              href="/dashboard/billing"
              className="ml-1 grid size-8 place-items-center rounded-full border border-border bg-secondary text-[11px] font-semibold text-foreground transition-colors hover:bg-accent"
              aria-label="Demo 工作区"
              title={me?.user.email || "demo@moddev.net"}
            >
              DW
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
