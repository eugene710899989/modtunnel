import { cn } from "@/lib/utils";

type DotStatus = "online" | "offline" | "warning" | "danger" | "info";

const colors: Record<DotStatus, { dot: string; ping: string }> = {
  online: { dot: "bg-success", ping: "bg-success/60" },
  offline: { dot: "bg-muted-foreground/50", ping: "bg-transparent" },
  warning: { dot: "bg-warning", ping: "bg-warning/50" },
  danger: { dot: "bg-destructive", ping: "bg-destructive/50" },
  info: { dot: "bg-info", ping: "bg-info/50" },
};

export function StatusDot({ status, ping = false, className }: { status: DotStatus; ping?: boolean; className?: string }) {
  const c = colors[status];
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)} aria-hidden="true">
      {ping && status !== "offline" && (
        <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60 [animation-duration:2.2s]", c.ping)} />
      )}
      <span className={cn("relative inline-flex size-2 rounded-full", c.dot)} />
    </span>
  );
}
