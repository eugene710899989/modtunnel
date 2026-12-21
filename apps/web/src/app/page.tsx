import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  CircleDollarSign,
  Fingerprint,
  Globe,
  KeyRound,
  Layers,
  LockKeyhole,
  Radio,
  Route,
  ScanSearch,
  Server,
  ShieldCheck,
  Sparkles,
  Timer,
  TriangleAlert,
  Waypoints,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SiteHeader } from "@/components/landing/site-header";
import { SiteFooter } from "@/components/landing/site-footer";
import { LiveTunnelDemo } from "@/components/landing/live-tunnel-demo";
import { QuickstartTabs } from "@/components/landing/quickstart-tabs";
import { StatusDot } from "@/components/shared/status-dot";
import { publicConfig } from "@/lib/config";

const heroStats = [
  { label: "请求单价", value: "$0.20", hint: "/ 100 万次请求" },
  { label: "流量单价", value: "$0.05", hint: "/ GB 出站与入站" },
  { label: "免费试用", value: "14 天", hint: "1M 请求 + 10 GB" },
  { label: "意外账单", value: "$0", hint: "预算硬上限自动暂停" },
];

const flowSteps = [
  {
    icon: Server,
    step: "01",
    title: "本地服务",
    desc: "Next.js、API、数据库或任意监听在 localhost 的端口。",
    mono: "127.0.0.1:3000",
  },
  {
    icon: LockKeyhole,
    step: "02",
    title: "隧道 Agent",
    desc: "只主动发起出站长连接，不开放任何入站端口，天然防 SSRF。",
    mono: "modtunnel connect",
  },
  {
    icon: Waypoints,
    step: "03",
    title: "接入网关",
    desc: "安全长连接中继，只负责请求路由与用量上报，无需开放入站端口。",
    mono: "wss://relay.moddev.net/ws",
  },
  {
    icon: Globe,
    step: "04",
    title: "HTTPS 公网入口",
    desc: "每个子域名自动启用 HTTPS，也可以绑定你自己的域名与自动证书。",
    mono: "*.tunnel.moddev.net",
  },
];

const errorSamples = [
  { code: "404", label: "TUNNEL_NOT_FOUND", tone: "text-muted-foreground" },
  { code: "402", label: "PAYMENT_REQUIRED", tone: "text-warning" },
  { code: "530", label: "AGENT_OFFLINE", tone: "text-destructive" },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <main>
        {/* ---------------- Hero ---------------- */}
        <section className="relative overflow-hidden border-b border-border/70">
          <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="bg-line-grid mask-fade-b pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1.02fr_1fr] lg:items-center lg:gap-12 lg:pb-28 lg:pt-24">
            <div>
              <div className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-border bg-card/80 py-1 pl-2.5 pr-3 text-xs text-muted-foreground backdrop-blur">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <StatusDot status="online" ping />
                  服务在线
                </span>
                <span className="h-3 w-px bg-border" />
                <span>开箱即用 · 自动 HTTPS · 支持自定义域名</span>
              </div>

              <h1 className="animate-fade-up delay-1 mt-6 text-[2.6rem] font-semibold leading-[1.06] tracking-[-0.045em] text-foreground sm:text-6xl">
                把 localhost
                <br />
                变成公网子域名
                <span className="text-primary">。</span>
              </h1>

              <p className="animate-fade-up delay-2 mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                一行命令即可把本地端口暴露到公网，支持 HTTP、WebSocket 与 TCP。免费试用 14 天，之后按真实请求与流量计费——默认开启预算硬上限，额度用尽自动暂停，绝无天价账单。
              </p>

              <div className="animate-fade-up delay-3 mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/dashboard">
                    打开控制台
                    <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/docs">
                    阅读文档
                    <ArrowUpRight />
                  </Link>
                </Button>
              </div>

              <div className="animate-fade-up delay-4 mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-primary" /> 无需信用卡
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-primary" /> 1M 请求 / 10 GB 免费额度
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-primary" /> 子域名分配无并发撞名
                </span>
              </div>
            </div>

            <div className="animate-fade-up delay-2">
              <LiveTunnelDemo />
            </div>
          </div>
        </section>

        {/* ---------------- Stats ---------------- */}
        <section className="border-b border-border/70 bg-card/40">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-2 divide-border px-5 lg:grid-cols-4 lg:divide-x">
            {heroStats.map((stat) => (
              <div key={stat.label} className="px-2 py-7 first:pl-0 lg:px-7">
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-foreground">{stat.value}</p>
                <p className="mt-1 text-[11px] text-muted-foreground/80">{stat.hint}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- Features ---------------- */}
        <section id="features" className="scroll-mt-20 py-20 lg:py-28">
          <div className="mx-auto w-full max-w-6xl px-5">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/90">Platform</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                为真实开发工作流而设计
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                不只是转发端口。从子域名分配、Token 管理到用量计量与熔断，每一环都按生产环境的标准设计。
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Big card: atomic allocation */}
              <div className="group relative overflow-hidden rounded-2xl border border-border bg-card p-6 lg:col-span-2 lg:p-8">
                <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
                <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
                  <div>
                    <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
                      <Fingerprint className="size-4" />
                    </span>
                    <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">
                      原子化子域名分配
                    </h3>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                     服务端在单次原子操作内完成归档、抢注与隧道创建，绝不「先查后写」。并发抢注同一名称时只有一个请求成功，其余收到 409 与可用建议。
                    </p>
                    <ul className="mt-5 space-y-2 text-[13px] text-muted-foreground">
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 shrink-0 text-primary" /> 保留词与品牌敏感词双重过滤
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 shrink-0 text-primary" /> 到期后 12h 冷却期，防止 DNS / 证书残留劫持
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 shrink-0 text-primary" /> 3–32 位小写字母、数字与连字符校验
                      </li>
                    </ul>
                  </div>

                  <div className="rounded-xl border border-border bg-background/80 p-4 shadow-inner">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Availability</span>
                      <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        debounced 350ms
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[12px] text-foreground">paypal-verify</p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">包含受保护关键词「paypal」</p>
                        </div>
                        <X className="size-4 shrink-0 text-destructive" />
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/25 bg-warning/[0.05] px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[12px] text-foreground">api</p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">系统保留词</p>
                        </div>
                        <TriangleAlert className="size-4 shrink-0 text-warning" />
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-success/25 bg-success/[0.06] px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[12px] text-foreground">swift-otter-9k2f</p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">可用 · 7 天后到期</p>
                        </div>
                        <Check className="size-4 shrink-0 text-success" />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      <Zap className="size-3.5 text-primary" />
                      2 并发抢注 → <span className="text-success">1 × 201</span> ·{" "}
                      <span className="text-warning">1 × 409</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Protocols */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-info">
                  <Radio className="size-4" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">多协议隧道</h3>
                <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  同一套 Agent 覆盖 HTTP / HTTPS、WebSocket 与 TCP 转发。WebSocket 升级连接自动透传，无需额外配置。
                </p>
                <div className="mt-6 grid grid-cols-3 gap-2">
                  {["HTTPS", "WSS", "TCP"].map((proto) => (
                    <div
                      key={proto}
                      className="rounded-lg border border-border bg-background/60 px-2 py-2.5 text-center font-mono text-[11px] text-foreground/85"
                    >
                      {proto}
                    </div>
                  ))}
                </div>
              </div>

              {/* Billing */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
                  <CircleDollarSign className="size-4" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">按量计费 + 预算硬上限</h3>
                <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  免费试用额度用尽或余额不足时自动暂停转发，返回明确的 402 页面而不是继续累计账单。预算达到 80% 提前预警。
                </p>
                <div className="mt-6 space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>本月用量</span>
                      <span className="font-mono">$8.20 / $10.00</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full w-[82%] rounded-full bg-warning" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>预算硬上限</span>
                      <span className="font-mono text-success">已开启</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full w-full rounded-full bg-success/70" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Token */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-warning">
                  <KeyRound className="size-4" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">Token 只存哈希，可随时轮换</h3>
                <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  隧道 Token 仅在创建与轮换时展示一次，数据库只保存 SHA-256 哈希。轮换后旧 Token 立即失效并断开连接。
                </p>
                <div className="mt-5 rounded-lg border border-border bg-background/60 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                  <span className="text-foreground/80">mt_tun_a91f…</span> → 已轮换 → <span className="text-success">mt_tun_c74e…</span>
                </div>
              </div>

              {/* Custom domain */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-info">
                  <BadgeCheck className="size-4" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">自定义域名与自动 TLS</h3>
                <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  CNAME 指向接入地址，添加 TXT 记录证明所有权。验证通过后自动签发并续期 HTTPS 证书。
                </p>
                <div className="mt-5 space-y-1.5 rounded-lg border border-border bg-background/60 px-3 py-2.5 font-mono text-[11px]">
                  <p className="truncate text-muted-foreground">
                    CNAME <span className="text-foreground/85">ws</span> → customers.tunnel.moddev.net
                  </p>
                  <p className="truncate text-muted-foreground">
                    TXT <span className="text-foreground/85">_modtunnel-verify.ws.example.dev</span>
                  </p>
                </div>
              </div>

              {/* Observability */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
                  <Activity className="size-4" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground">用量趋势与一键诊断</h3>
                <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  请求数与流量按小时 / 天汇总展示趋势，不保存单次请求记录；诊断面板逐项检查 Agent、路由、TLS、配额与到期时间。
                </p>
                <div className="mt-5 space-y-1.5">
                  {[
                    { text: "Agent 心跳正常 · 24 ms", ok: true },
                    { text: "公网路由已生效", ok: true },
                    { text: "TLS 证书有效", ok: true },
                  ].map((row) => (
                    <div key={row.text} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="size-1.5 rounded-full bg-success" />
                      {row.text}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Error pages strip */}
            <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-card px-6 py-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
                  <Layers className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">清晰的错误页面，而不是裸露的 502</p>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">每个被拦截的访问都会得到可读原因与处理建议。</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {errorSamples.map((e) => (
                  <span
                    key={e.code}
                    className="inline-flex items-center gap-2 rounded-lg border border-border bg-background/70 px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className={e.tone}>{e.code}</span>
                    <span className="text-muted-foreground">{e.label}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- Architecture flow ---------------- */}
        <section className="border-y border-border/70 bg-card/30 py-20 lg:py-24">
          <div className="mx-auto w-full max-w-6xl px-5">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/90">How it works</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                极简链路，开箱即用
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                Agent 仅主动外连，服务端从不会主动拨号你的内网地址。子域名自动启用 HTTPS，自定义域名也只需两步 DNS 配置。
              </p>
            </div>
            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {flowSteps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <div key={step.step} className="relative rounded-2xl border border-border bg-card p-5">
                    <div className="flex items-center justify-between">
                      <span className="grid size-9 place-items-center rounded-lg border border-border bg-secondary text-primary">
                        <Icon className="size-4" />
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground/70">{step.step}</span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.01em] text-foreground">{step.title}</h3>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{step.desc}</p>
                    <p className="mt-4 truncate rounded-md border border-border bg-background/60 px-2.5 py-1.5 font-mono text-[11px] text-foreground/75">
                      {step.mono}
                    </p>
                    {index < flowSteps.length - 1 && (
                      <ArrowRight className="absolute -right-4 top-1/2 z-10 hidden size-4 -translate-y-1/2 text-muted-foreground/40 lg:block" />
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
              无需公网 IP、无需开放入站端口、无需手动配置证书；创建隧道后复制命令即可开始转发。
            </p>
          </div>
        </section>

        {/* ---------------- Quickstart ---------------- */}
        <section id="quickstart" className="scroll-mt-20 py-20 lg:py-28">
          <div className="mx-auto w-full max-w-5xl px-5">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/90">Quickstart</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                三步之内，从 localhost 到公网
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                选择你的环境，复制命令即可运行。Token 在控制台创建隧道时生成，只展示一次。
              </p>
            </div>
            <div className="mt-10">
              <QuickstartTabs />
            </div>
          </div>
        </section>

        {/* ---------------- Pricing ---------------- */}
        <section id="pricing" className="scroll-mt-20 border-t border-border/70 bg-card/30 py-20 lg:py-28">
          <div className="mx-auto w-full max-w-5xl px-5">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/90">Pricing</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                先免费试用，再按真实用量付费
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                没有月费、没有座位费。只为经过隧道的请求与流量付费，并且随时可以设置预算硬上限。
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Trial */}
              <div className="flex flex-col rounded-2xl border border-border bg-card p-7">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Free Trial</h3>
                  <Badge variant="outline">无需信用卡</Badge>
                </div>
                <p className="mt-2 text-[13px] text-muted-foreground">14 天免费试用，足够验证你的项目与链路。</p>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-foreground">$0</span>
                  <span className="text-sm text-muted-foreground">/ 14 天</span>
                </div>
                <ul className="mt-7 flex-1 space-y-3 text-[13px]">
                  {[
                    "1,000,000 次请求额度",
                    "10 GB 流量额度（入站 + 出站）",
                    "最多 5 条并行隧道",
                    "HTTPS / WSS / TCP 全部协议",
                    "小时 / 天用量趋势、诊断与计费面板",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-muted-foreground">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button asChild size="lg" variant="outline" className="mt-8 w-full">
                  <Link href="/dashboard/new">
                    立即创建隧道
                    <ArrowRight />
                  </Link>
                </Button>
              </div>

              {/* PAYG */}
              <div className="relative flex flex-col overflow-hidden rounded-2xl border border-primary/30 bg-card p-7">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(60%_100%_at_50%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"
                  aria-hidden="true"
                />
                <div className="relative flex items-center justify-between">
                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Pay as you go</h3>
                  <Badge variant="success">
                    <Sparkles className="size-3" />
                    推荐
                  </Badge>
                </div>
                <p className="relative mt-2 text-[13px] text-muted-foreground">按量计费，用量透明，预算硬上限默认开启。</p>
                <div className="relative mt-6 flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-foreground">$0.20</span>
                  <span className="text-sm text-muted-foreground">/ 100 万次请求</span>
                </div>
                <p className="relative mt-1.5 font-mono text-xs text-muted-foreground">+ $0.05 / GB 流量 · 最低充值 $5</p>
                <ul className="relative mt-7 flex-1 space-y-3 text-[13px]">
                  {[
                    "最多 25 条并行隧道与 30 天 TTL",
                    "默认 $10 / 月预算硬上限，可选 $5–$1000",
                    "达到 80% 预警，达到 100% 自动暂停（402）",
                    "余额不足自动暂停，不会产生欠费账单",
                    "支持加密货币、PayPal 与银行卡充值",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-muted-foreground">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button asChild size="lg" className="relative mt-8 w-full">
                  <Link href="/dashboard/billing">
                    查看计费面板
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 rounded-2xl border border-border bg-card/70 p-6 sm:grid-cols-3">
              <div className="flex gap-3">
                <Timer className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-[13px] font-medium text-foreground">到期宽限与冷却</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    子域名到期后进入固定 12h 冷却期，原用户可以恢复，其他人不可抢注。
                  </p>
                </div>
              </div>
              <div className="flex gap-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-[13px] font-medium text-foreground">超额即停，不产生惊吓</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    试用额度耗尽、余额不足或达到预算上限时，系统直接返回 402，不继续计费。
                  </p>
                </div>
              </div>
              <div className="flex gap-3">
                <ScanSearch className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-[13px] font-medium text-foreground">公平使用与熔断</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    对异常流量、滥用投诉与仿冒子域名进行限流、熔断或暂停处理。
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-6 text-center text-xs text-muted-foreground">
              当前为本地 Demo 模式：充值按钮会模拟支付成功并立即到账，不会产生真实扣款。配置方式见{" "}
              <Link href="/docs#payments" className="text-primary underline-offset-4 hover:underline">
                支付设计文档
              </Link>
              。
            </p>
          </div>
        </section>

        {/* ---------------- Final CTA ---------------- */}
        <section className="relative overflow-hidden border-t border-border/70 py-20 lg:py-24">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_70%_at_50%_100%,color-mix(in_oklab,var(--primary)_13%,transparent),transparent)]"
            aria-hidden="true"
          />
          <div className="relative mx-auto w-full max-w-3xl px-5 text-center">
            <span className="inline-flex size-11 items-center justify-center rounded-xl border border-border bg-card text-primary">
              <Route className="size-5" />
            </span>
            <h2 className="mt-6 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
              准备好把 localhost 暴露给世界了吗？
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
              控制台已预置 Demo 工作区与示例隧道，打开即可体验创建子域名、连接隧道与用量计费的完整流程。
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg">
                <Link href="/dashboard">
                  进入控制台
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/docs">
                  查看文档
                  <ArrowUpRight />
                </Link>
              </Button>
            </div>
            <p className="mt-6 font-mono text-[11px] text-muted-foreground/80">
              ROOT_DOMAIN={publicConfig.rootDomain} · TUNNEL_DOMAIN={publicConfig.tunnelDomain}
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
