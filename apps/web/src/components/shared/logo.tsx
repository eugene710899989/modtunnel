import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-[10px] border border-border bg-[#0c1014] text-primary shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[18px]" aria-hidden="true">
        <path d="M4.5 19v-6.5a7.5 7.5 0 0 1 15 0V19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M8.5 19v-5.8a3.5 3.5 0 0 1 7 0V19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
        <circle cx="12" cy="13" r="1.35" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("group inline-flex items-center gap-2.5 outline-none", className)} aria-label="ModTunnel 首页">
      <LogoMark className="transition-transform duration-200 group-hover:-translate-y-0.5" />
      {!compact && (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-[-0.03em] text-foreground">modtunnel</span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70 sm:inline">
            by moddev
          </span>
        </span>
      )}
    </Link>
  );
}
