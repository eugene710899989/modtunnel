import type { ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { cn } from "@/lib/utils";

interface CodeBlockProps {
  code: string;
  title?: string;
  className?: string;
  codeClassName?: string;
  showHeader?: boolean;
  rightSlot?: ReactNode;
  copyToast?: string;
}

export function CodeBlock({
  code,
  title,
  className,
  codeClassName,
  showHeader = true,
  rightSlot,
  copyToast = "已复制到剪贴板",
}: CodeBlockProps) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-[#0a0c0f] text-[#e6e9ee] dark:bg-[#090b0e]", className)}>
      {showHeader && (
        <div className="flex h-10 items-center justify-between gap-2 border-b border-white/[0.07] px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex shrink-0 gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/10" />
              <span className="size-2.5 rounded-full bg-white/[0.07]" />
            </div>
            {title && <span className="truncate font-mono text-[11px] tracking-wide text-white/45">{title}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {rightSlot}
            <CopyButton
              text={code}
              size="icon-sm"
              iconOnly
              variant="ghost"
              toastLabel={copyToast}
              className="text-white/50 hover:bg-white/10 hover:text-white"
            />
          </div>
        </div>
      )}
      <pre className={cn("terminal-scroll overflow-x-auto p-4 font-mono text-[13px] leading-[1.7] text-white/90", codeClassName)}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
