import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { publicConfig } from "@/lib/config";

const columns = [
  {
    title: "产品",
    links: [
      { label: "功能特性", href: "/#features" },
      { label: "快速开始", href: "/#quickstart" },
      { label: "定价与试用", href: "/#pricing" },
      { label: "控制台", href: "/dashboard" },
    ],
  },
  {
    title: "开发者",
    links: [
      { label: "文档", href: "/docs" },
      { label: "快速开始", href: "/docs#quickstart" },
      { label: "自定义域名", href: "/docs#custom-domain" },
      { label: "错误码", href: "/docs#errors" },
    ],
  },
  {
    title: "计费与政策",
    links: [
      { label: "用量与账单", href: "/dashboard/billing" },
      { label: "公平使用", href: "/docs#fair-use" },
      { label: "安全与防滥用", href: "/docs#security" },
      { label: "页面指标", href: "/docs#error-pages" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 bg-background">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-10 px-5 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            面向开发者的公网隧道与流量转发平台。把本地端口变成独立子域名，支持 HTTP / WebSocket / TCP，按真实用量计费。
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-[11px] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-success" />
            {publicConfig.rootDomain} · 自动 HTTPS · 自定义域名
          </div>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground/80">{col.title}</h3>
            <ul className="mt-4 space-y-2.5">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-[13px] text-muted-foreground transition-colors hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-2 px-5 py-5 text-xs text-muted-foreground/80 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} ModTunnel · {publicConfig.rootDomain}. All rights reserved.</p>
          <p className="font-mono text-[11px]">开箱即用 · 自动 HTTPS · 支持自定义域名</p>
        </div>
      </div>
    </footer>
  );
}
