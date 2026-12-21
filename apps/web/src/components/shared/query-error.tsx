"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";

export function QueryError({
  error,
  onRetry,
  className,
}: {
  error: ApiClientError | Error;
  onRetry?: () => void;
  className?: string;
}) {
  const isUnavailable = error instanceof ApiClientError && error.code === "EDGE_UNAVAILABLE";
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-destructive/20 bg-destructive/[0.04] px-6 py-10 text-center",
        className,
      )}
    >
      <span className="mb-3 grid size-10 place-items-center rounded-full border border-destructive/20 bg-destructive/10 text-destructive">
        <AlertTriangle className="size-4" />
      </span>
      <p className="text-sm font-medium text-foreground">数据加载失败</p>
      <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">{error.message}</p>
      {isUnavailable && (
        <code className="mt-3 rounded-md border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
          npm run dev:edge
        </code>
      )}
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw />
          重试
        </Button>
      )}
    </div>
  );
}
