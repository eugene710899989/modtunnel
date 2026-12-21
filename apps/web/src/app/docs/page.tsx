import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BookOpen, CircleDollarSign, Globe, KeyRound, LockKeyhole, Radio, ShieldCheck, Terminal, Wallet } from "lucide-react";
import { SiteHeader } from "@/components/landing/site-header";
import { SiteFooter } from "@/components/landing/site-footer";
import { CodeBlock } from "@/components/shared/code-block";
import { Badge } from "@/components/ui/badge";
import { publicConfig } from "@/lib/config";

export const metadata: Metadata = {
  title: "文档",
  description: "ModTunnel 文档：安装、认证、HTTP / WebSocket / TCP 协议、自定义域名验证、错误码、计费与公平使用政策。",
};

const toc = [
  { href: "#overview", label: "概览" },
  { href: "#quickstart", label: "快速开始" },
  { href: "#auth", label: "认证与 Token" },
  { href: "#protocols", label: "协议支持" },
  { href: "#custom-domain", label: "自定义域名" },
  { href: "#errors", label: "错误码" },
  { href: "#billing", label: "计费与超额策略" },
  { href: "#payments", label: "支付方式设计" },
  { href: "#security", label: "安全与防滥用" },
  { href: "#fair-use", label: "公平使用" },
];

const sectionClass = "scroll-mt-24 border-b border-border/70 py-10 first:pt-0 last:border-b-0";
const h2Class = "text-xl font-semibold tracking-[-0.025em] text-foreground sm:text-2xl";
const pClass = "mt-3 text-[14px] leading-[1.8] text-muted-foreground";
const h3Class = "mt-7 text-[15px] font-semibold tracking-[-0.01em] text-foreground";

const errorRows = [
  ["INVALID_API_KEY", "401", "API Key 不存在或无效", "检查 Authorization: Bearer <API_KEY>"],
  ["API_KEY_EXPIRED / REVOKED", "401", "API Key 已过期或已吊销", "在控制台重新签发 Key"],
  ["ACCOUNT_SUSPENDED", "403", "账户已被暂停", "联系支持或查看滥用政策"],
  ["SUBDOMAIN_INVALID", "422", "子域名不满足 3–32 位小写字母数字连字符规则", "移除首尾连字符、非法字符"],
  ["SUBDOMAIN_RESERVED", "409", "命中系统保留词（如 api、admin、tunnel）", "从响应 suggestions 中选择或换名"],
  ["SUBDOMAIN_SENSITIVE", "422", "包含受保护关键词 / 品牌词（如 paypal、login）", "更换名称，禁止仿冒"],
  ["SUBDOMAIN_TAKEN", "409", "已被其他用户占用（含并发抢注）", "使用响应中的 suggestions"],
  ["SUBDOMAIN_COOLDOWN", "409", "刚释放的名称仍在固定 12h 冷却期", "查看 cooldownUntil 或换名"],
  ["SUBDOMAIN_SUSPENDED", "409", "名称因滥用投诉被暂停", "联系支持"],
  ["ALLOCATION_CONTENTION", "409 / 503", "并发冲突或随机分配重试耗尽", "短暂重试，或改用自定义名称"],
  ["BILLING_BLOCKED", "402", "试用到期 / 额度耗尽 / 余额不足 / 达到预算硬上限", "充值、调整预算或等待下个周期"],
  ["CUSTOM_DOMAIN_TAKEN", "409", "自定义域名已绑定到其他隧道", "先解绑或换域名"],
  ["CUSTOM_DOMAIN_VERIFY_PENDING", "409", "尚未在 TXT 记录中检测到验证值", "添加 TXT 并等待 DNS 生效后重试"],
  ["DNS_LOOKUP_FAILED", "502", "TXT 记录查询失败", "稍后重试"],
  ["DNS_SYNC_FAILED", "502", "自定义域名证书签发失败，域名已标记 failed", "检查 DNS 记录或稍后重试"],
  ["TUNNEL_NOT_FOUND", "404", "隧道或子域名记录不存在", "确认 tunnel id 是否属于当前账户"],
];

const edgePages = [
  ["404", "TUNNEL_NOT_FOUND", "子域名不存在或尚未分配", "检查公网 URL 拼写"],
  ["410", "SUBDOMAIN_EXPIRED", "子域名已到期释放，处于 12 小时冷却期", "原主可重新认领，其他人需等待冷却结束"],
  ["503", "TUNNEL_DISABLED", "隧道被用户主动停用", "在控制台重新启用"],
  ["530", "AGENT_OFFLINE", "Agent 尚未连接或心跳超时", "重新运行 Agent 连接命令"],
  ["402", "PAYMENT_REQUIRED", "配额耗尽 / 余额不足 / 达到预算硬上限", "前往计费面板充值或调整预算"],
  ["503", "INGRESS_NOT_CONFIGURED", "公网入口尚未配置完成", "稍后重试或联系服务管理员"],
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <div className="mx-auto w-full max-w-6xl px-5 py-10 lg:py-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
          {/* Sidebar */}
          <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <BookOpen className="size-3.5" />
              Documentation
            </div>
            <nav className="mt-4 flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0" aria-label="文档目录">
              {toc.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="shrink-0 rounded-lg px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-6 hidden rounded-xl border border-border bg-card p-4 lg:block">
              <p className="text-xs font-medium text-foreground">本地 Demo</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                本地 Demo 已预置示例工作区与隧道，可直接体验创建、转发与用量计费。
              </p>
              <Link
                href="/dashboard"
                className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
              >
                打开控制台 <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          </aside>

          {/* Content */}
          <div className="min-w-0">
            <div className="mb-10">
              <Badge variant="outline" className="font-mono text-[10px]">
                v0.1 · 自动 HTTPS · 自定义域名
              </Badge>
              <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                文档
              </h1>
              <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                从创建第一条隧道到了解并发分配、自定义域名验证与计费熔断的全部细节。
              </p>
            </div>

            {/* Overview */}
            <section id="overview" className={sectionClass}>
              <h2 className={h2Class}>概览</h2>
              <p className={pClass}>
                ModTunnel 将本地端口通过一条出站长连接暴露为独立的公网 HTTPS 子域名，例如{" "}
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[12px] text-foreground">
                  swift-otter-9k2f.{publicConfig.tunnelDomain}
                </code>
                。无需公网 IP、无需开放入站端口，也不需要手动申请证书。
              </p>
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    title: "开箱即用",
                    desc: "在控制台创建隧道并复制命令，本机运行 Agent 即可把 localhost 端口发布到公网，全程无需改动现有服务。",
                    icon: Terminal,
                  },
                  {
                    title: "自动 HTTPS",
                    desc: "每个子域名自动启用 HTTPS 并维护 TLS 证书，本地服务继续以明文 HTTP 运行，无需处理证书与续期。",
                    icon: Globe,
                  },
                  {
                    title: "自定义域名",
                    desc: "支持绑定自己的域名：添加一条 CNAME 与一条 TXT 记录完成所有权验证，验证通过后自动签发 HTTPS 证书。",
                    icon: LockKeyhole,
                  },
                  {
                    title: "用量透明，超额即停",
                    desc: "请求数、流量与延迟实时可见；免费试用或余额用尽、达到预算硬上限时自动暂停转发，绝不产生意外账单。",
                    icon: Radio,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="rounded-xl border border-border bg-card p-4">
                      <div className="flex items-center gap-2">
                        <Icon className="size-4 text-primary" />
                        <p className="text-[13px] font-medium text-foreground">{item.title}</p>
                      </div>
                      <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
              <p className="mt-5 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                请求链路很简单：本地服务 ← 隧道 Agent → 公网 HTTPS 入口 ← 访问者。Agent 只主动发起出站连接，平台不会主动连接你的内网地址。
              </p>
            </section>

            {/* Quickstart */}
            <section id="quickstart" className={sectionClass}>
              <h2 className={h2Class}>快速开始</h2>
              <p className={pClass}>
                推荐流程：在控制台创建隧道并选择子域名与 TTL → 复制仅展示一次的 Token → 在本机运行 Agent。
              </p>
              <div className="mt-5 space-y-4">
                <CodeBlock
                  title="1 · 安装依赖（参考 Agent 位于 apps/agent）"
                  code={`# 在仓库根目录
npm install`}
                />
                <CodeBlock
                  title="2 · 启动隧道"
                  code={`# macOS / Linux
npx tsx apps/agent/src/cli.ts connect \\
  --token mt_tun_xxxxxxxxxxxxxxxx \\
  --gateway ${publicConfig.relayUrl}

# Windows PowerShell（续行符为反引号）
npx tsx apps/agent/src/cli.ts connect \`
  --token mt_tun_xxxxxxxxxxxxxxxx \`
  --gateway ${publicConfig.relayUrl}`}
                />
              </div>
              <p className="mt-4 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                当前版本为源码运行的参考 Agent，尚未发布安装脚本、Homebrew / Docker 镜像与 SSH 反向隧道模式；生产可将
                <code className="mx-1 font-mono text-[12px] text-foreground">apps/agent</code>
                用 esbuild / bun build 打包为单文件二进制后分发，命令保持
                <code className="mx-1 font-mono text-[12px] text-foreground">modtunnel connect</code>
                不变。
              </p>
              <h3 className={h3Class}>本地 Demo 环境</h3>
              <p className={pClass}>
                仓库内置本地 Demo 环境，无需任何云账号即可运行完整的创建、转发与计费流程。
              </p>
              <CodeBlock
                className="mt-4"
                title="local demo"
                code={`# 安装依赖
npm install

# 初始化示例数据
npm run db:reset

# 同时启动 Web 控制台 (3000) 与本地服务 (8787)
npm run dev

# 新终端：启动本地中继网关 (8788)
GATEWAY_LOCAL_DEV=1 npm run gateway -w @modtunnel/agent

# 新终端：启动 Demo Agent（连接预置隧道 tun_demo_otter → 本机 3000）
npm run agent:dev`}
              />
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                打开 <code className="font-mono text-[12px] text-foreground">http://localhost:3000/dashboard</code>{" "}
                即可进入预置的 Demo 工作区。
              </p>
              <h3 className={h3Class}>本地定时维护（过期回收 + 30 天数据清理）</h3>
              <p className={pClass}>
                子域名回收不要求强实时：到期后进入固定 12 小时冷却期，期间原用户可重新认领，其他用户需等待冷却结束。维护任务同时会删除超过 30 天的小时 / 天级用量聚合数据。可在本机 cron / launchd 中定时调用：
              </p>
              <CodeBlock
                className="mt-4"
                title="crontab"
                code={`# 每小时执行一次本地维护任务（回收 + 30 天数据清理）
0 * * * * cd /path/to/websites/tunnel && npm run reclaim >> logs/reclaim.log 2>&1`}
              />
            </section>

            {/* Auth */}
            <section id="auth" className={sectionClass}>
              <h2 className={h2Class}>认证与 Token</h2>
              <p className={pClass}>平台有两种凭证，职责完全分离：</p>
              <div className="mt-5 overflow-hidden rounded-xl border border-border">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-secondary/60 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">凭证</th>
                      <th className="px-4 py-2.5 font-medium">用途</th>
                      <th className="px-4 py-2.5 font-medium">存储方式</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-muted-foreground">
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <span className="font-mono text-[12px] text-foreground">API Key</span>
                        <p className="mt-0.5 text-xs">mt_demo_… / mt_live_…</p>
                      </td>
                      <td className="px-4 py-3 align-top">控制面 API：创建隧道、查看用量、计费操作</td>
                      <td className="px-4 py-3 align-top">数据库仅存 SHA-256 哈希，可过期与吊销</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <span className="font-mono text-[12px] text-foreground">Tunnel Token</span>
                        <p className="mt-0.5 text-xs">mt_tun_…</p>
                      </td>
                      <td className="px-4 py-3 align-top">Agent 连接中继网关时证明隧道归属</td>
                      <td className="px-4 py-3 align-top">仅存哈希与预览前缀；创建 / 轮换时展示一次</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <CodeBlock
                className="mt-5"
                title="api example"
                code={`curl -s http://localhost:8787/api/dashboard \\
  -H "Authorization: Bearer ${publicConfig.apiKey}"`}
              />
              <p className={pClass}>
                所有控制面接口要求 <code className="font-mono text-[12px] text-foreground">Authorization: Bearer &lt;API_KEY&gt;</code>。
                内部接口（<code className="font-mono text-[12px] text-foreground">/internal/*</code>）仅接受{" "}
                <code className="font-mono text-[12px] text-foreground">X-Internal-Secret</code>，供中继网关与本地维护脚本调用。
              </p>
            </section>

            {/* Protocols */}
            <section id="protocols" className={sectionClass}>
              <h2 className={h2Class}>协议支持</h2>
              <div className="mt-5 grid grid-cols-1 gap-3">
                {[
                  {
                    icon: Globe,
                    title: "HTTP / HTTPS",
                    desc: "公网入口 https://<sub>.<domain>，自动完成 HTTPS 并透传到 Agent 再访问本地 targetHost:localPort。自动附带 X-Forwarded-Host / X-Forwarded-Proto，并移除客户端伪造的 x-modtunnel-* 请求头。",
                    mono: "https://swift-otter-9k2f.tunnel.moddev.net → http://127.0.0.1:3000",
                  },
                  {
                    icon: Radio,
                    title: "WebSocket",
                    desc: "公网入口 wss://<sub>.<domain>。WebSocket 升级请求自动保留 Upgrade 头并把 101 响应直接交还客户端，握手与消息帧全程透传。",
                    mono: "wss://quiet-lynx-4m7p.tunnel.moddev.net → ws://127.0.0.1:8787",
                  },
                  {
                    icon: Terminal,
                    title: "TCP",
                    desc: "公网入口 tcp://<sub>.<domain>:443。TCP 转发需要独立的四层监听能力；当前版本暂未启用 TCP 监听（返回 501 TCP_LISTENER_NOT_IMPLEMENTED），建议先使用 HTTPS / WebSocket。",
                    mono: "tcp://cobalt-fox-7q2x.tunnel.moddev.net:443 → 127.0.0.1:5432",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="rounded-xl border border-border bg-card p-4">
                      <div className="flex items-center gap-2">
                        <Icon className="size-4 text-primary" />
                        <h3 className="text-[14px] font-semibold text-foreground">{item.title}</h3>
                      </div>
                      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{item.desc}</p>
                      <p className="mt-3 overflow-x-auto rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-[11.5px] whitespace-nowrap text-foreground/75">
                        {item.mono}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Custom domain */}
            <section id="custom-domain" className={sectionClass}>
              <h2 className={h2Class}>自定义域名与所有权验证</h2>
              <p className={pClass}>
                每条活跃子域名可绑定一个自定义域名（如{" "}
                <code className="font-mono text-[12px] text-foreground">ws.demo-custom.dev</code>）。验证分两步，缺一不可：
              </p>
              <ol className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-muted-foreground">
                <li className="flex gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-secondary font-mono text-[10px] text-foreground">
                    1
                  </span>
                  <span>
                    添加 <strong className="font-medium text-foreground">CNAME</strong>：主机记录为自定义域名，指向{" "}
                    <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11.5px] text-foreground">
                      {publicConfig.rootDomain === "moddev.net" ? "customers.tunnel.moddev.net" : `customers.${publicConfig.tunnelDomain}`}
                    </code>
                    （由 <code className="font-mono text-[11.5px] text-foreground">CUSTOM_DOMAIN_TARGET</code> 配置）。
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-secondary font-mono text-[10px] text-foreground">
                    2
                  </span>
                  <span>
                    添加 <strong className="font-medium text-foreground">TXT</strong> 记录：主机记录{" "}
                    <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11.5px] text-foreground">
                      _modtunnel-verify.&lt;你的域名&gt;
                    </code>
                    ，值为控制台给出的 <code className="font-mono text-[11.5px] text-foreground">mtv_…</code> 验证令牌。
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-secondary font-mono text-[10px] text-foreground">
                    3
                  </span>
                  <span>
                    点击「验证并签发证书」。系统会查询并校验 TXT 记录，通过后自动签发并启用 HTTPS 证书（TLS 1.2 起，启用 TLS 1.3），状态变为{" "}
                    <code className="font-mono text-[11.5px] text-success">active</code>。
                  </span>
                </li>
              </ol>
              <CodeBlock
                className="mt-5"
                title="DNS records"
                code={`ws.demo-custom.dev.                300  IN  CNAME  customers.tunnel.moddev.net.
_modtunnel-verify.ws.demo-custom.dev. 300 IN TXT  "mtv_xxxxxxxxxxxxxxxxxxxxxxxx"`}
              />
              <p className={pClass}>
                若 TXT 未匹配，接口返回 <code className="font-mono text-[12px] text-foreground">409 CUSTOM_DOMAIN_VERIFY_PENDING</code>{" "}
                并保留 <code className="font-mono text-[12px] text-foreground">pending</code> 状态；若证书签发失败，域名被标记为{" "}
                <code className="font-mono text-[12px] text-destructive">failed</code> 并记录失败原因，不会影响子域名本身的转发。
              </p>
            </section>

            {/* Errors */}
            <section id="errors" className={sectionClass}>
              <h2 className={h2Class}>错误码</h2>
              <p className={pClass}>
                控制面 API 统一返回 <code className="font-mono text-[12px] text-foreground">{`{ error: { code, message, suggestions?, details? } }`}</code>。
              </p>
              <div className="mt-5 overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[640px] text-left text-[12.5px]">
                  <thead className="bg-secondary/60 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">错误码</th>
                      <th className="px-4 py-2.5 font-medium">HTTP</th>
                      <th className="px-4 py-2.5 font-medium">含义</th>
                      <th className="px-4 py-2.5 font-medium">处理建议</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {errorRows.map(([code, status, meaning, action]) => (
                      <tr key={code} className="align-top">
                        <td className="px-4 py-3 font-mono text-[11.5px] text-foreground">{code}</td>
                        <td className="px-4 py-3 font-mono text-[11.5px] text-muted-foreground">{status}</td>
                        <td className="px-4 py-3 text-muted-foreground">{meaning}</td>
                        <td className="px-4 py-3 text-muted-foreground">{action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 id="error-pages" className={`${h3Class} scroll-mt-24`}>
                公网访问错误页
              </h3>
              <p className={pClass}>当请求经由子域名或自定义域名进入公网入口时，会返回带说明的 HTML 错误页：</p>
              <div className="mt-4 overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[560px] text-left text-[12.5px]">
                  <thead className="bg-secondary/60 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">HTTP</th>
                      <th className="px-4 py-2.5 font-medium">错误码</th>
                      <th className="px-4 py-2.5 font-medium">触发条件</th>
                      <th className="px-4 py-2.5 font-medium">客户端处理</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {edgePages.map(([status, code, trigger, action]) => (
                      <tr key={code} className="align-top">
                        <td className="px-4 py-3 font-mono text-[11.5px] text-foreground">{status}</td>
                        <td className="px-4 py-3 font-mono text-[11.5px] text-muted-foreground">{code}</td>
                        <td className="px-4 py-3 text-muted-foreground">{trigger}</td>
                        <td className="px-4 py-3 text-muted-foreground">{action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Billing */}
            <section id="billing" className={sectionClass}>
              <h2 className={h2Class}>计费与超额策略</h2>
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground">Free Trial</p>
                  <ul className="mt-2.5 space-y-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    <li>· 有效期 14 天（自首次创建起）</li>
                    <li>· 1,000,000 次请求 + 10 GB 流量</li>
                    <li>· 最多 5 条并行隧道</li>
                    <li>· 试用期内不扣余额，用量用于展示真实账单预估</li>
                  </ul>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground">Pay as you go</p>
                  <ul className="mt-2.5 space-y-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    <li>· $0.20 / 100 万次请求</li>
                    <li>· $0.05 / GB 流量（入站 + 出站合计）</li>
                    <li>· 最低充值 $5，余额按微美元（micro-USD）整数计量</li>
                    <li>· 默认月度预算 $10，硬上限默认开启，可调整至 $1–$1000</li>
                  </ul>
                </div>
              </div>
              <p className={pClass}>
                用量达到套餐 / 预算的 <strong className="font-medium text-warning">80%</strong> 时界面告警；达到{" "}
                <strong className="font-medium text-destructive">100%</strong>{" "}
                或余额耗尽、试用到期时，系统立即停止转发并返回 <code className="font-mono text-[12px] text-foreground">402 Payment Required</code>{" "}
                页面，同时控制台禁止新建隧道，<strong className="font-medium text-foreground">不会继续累计账单</strong>。
              </p>
              <CodeBlock
                className="mt-5"
                title="计费公式"
                code={`cost_micros = round(requests / 1_000_000 * price_per_million_requests_micros
                   + bytes / 1_000_000_000 * price_per_gb_micros)

# 例：826,400 次请求，7.18 GB 流量
# = 0.8264 * $0.20 + 7.18 * $0.05 = $0.16528 + $0.359 = $0.52428`}
              />
              <p className={pClass}>
                用量数据支持按天 × 隧道导出 CSV；系统仅记录每个时间窗口（小时 / 天）的最终汇总值，不保存单次请求日志，且只保留最近 <strong className="font-medium text-foreground">30 天</strong>{" "}
                的聚合数据，超期数据由定时维护任务自动清理。
              </p>
            </section>

            {/* Payments */}
            <section id="payments" className={sectionClass}>
              <h2 className={h2Class}>支付方式设计</h2>
              <p className={pClass}>
                当前仓库处于 <strong className="font-medium text-foreground">Demo 模式</strong>：充值接口会模拟支付成功、将账户升级为
                Pay as you go 并立即入账余额，不会产生真实扣款。生产环境建议采用「钱包余额 + 异步到账」模型：下单生成待支付记录（带唯一参考号），支付网关回调验签后入账。
              </p>
              <div className="mt-5 grid grid-cols-1 gap-3">
                {[
                  {
                    icon: Wallet,
                    title: "加密货币（自托管地址 / 网关）",
                    desc: "支持 USDT（TRC20 / ERC20）、USDC、BTC、ETH。自有钱包方案：每个订单生成唯一金额尾数或备注码（memo / reference），通过链上监听或人工确认后调用内部入账接口；订单金额与链上到账金额、时间窗口双重校验。规模化建议接入 NOWPayments / Cryptomus 等网关自动回调与对账；注意 USD₮ 等稳定币存在合规与冻结风险，不建议长期大额留存。",
                    tag: "全球可用 · 无拒付",
                  },
                  {
                    icon: CircleDollarSign,
                    title: "PayPal（中国大陆账户）",
                    desc: "2026-06-30 之后在 paypal.com/c2 新注册的普通个人账户已限制商品 / 服务收款；中国大陆用户需在 paypal.cn 开通「个人卖家账户」（身份证实名，无需营业执照）或企业卖家账户，才能合规收取海外服务费。国际交易费率约 4.40% + $0.30，提现走跨境收款人民币结算（标准费率 1.0%，2026 年内限时 0.5% 封顶，最低 $20，最快 4 小时）或银行电汇（约 $35/笔）。接入使用 PayPal Orders API + Webhook 验签，且不得使用朋友 / 家人付款。",
                    tag: "需 paypal.cn 卖家账户",
                  },
                  {
                    icon: KeyRound,
                    title: "银行卡 / 钱包（Stripe 或 MoR）",
                    desc: "面向无加密货币与 PayPal 的用户。若拥有香港 / 美国主体可直接接 Stripe；个人开发者可通过 Paddle、Lemon Squeezy、Polar 等 Merchant of Record 处理全球销售税与合规，或接入 Creem / Gumroad。",
                    tag: "可插拔 Provider",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="rounded-xl border border-border bg-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className="size-4 text-primary" />
                          <p className="text-[13.5px] font-medium text-foreground">{item.title}</p>
                        </div>
                        <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                          {item.tag}
                        </span>
                      </div>
                      <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 rounded-xl border border-border bg-card p-4 text-[12.5px] leading-relaxed text-muted-foreground">
                <p className="text-[13px] font-medium text-foreground">推荐落地组合（中国大陆个人开发者）</p>
                <ul className="mt-2 space-y-1.5">
                  <li>· 欧美 / 国际买家：优先 PayPal（paypal.cn 个人卖家账户 + Orders API Webhook）；缺点是拒付与约 4.4% + $0.30 费率。</li>
                  <li>· 加密用户：自持钱包或 NOWPayments / Cryptomus 托管收单，主打 USDT（TRC20 / ERC20）与 USDC；每单生成唯一参考号，确认到账后再入账。</li>
                  <li>· 只刷卡的客户：用香港 / 美国主体接 Stripe；没有海外主体时选 Paddle / Lemon Squeezy / Polar 等 Merchant of Record 收单（需确认其对隧道 / 代理类工具的合规政策）。</li>
                  <li>· 所有渠道统一落到订单记录：创建 pending 订单（带 provider_ref）→ Webhook 验签与幂等校验 → 标记 paid 并以 micro-USD 增加账户余额；大额或争议订单可走 provider=manual 人工入账。</li>
                </ul>
              </div>
              <p className={pClass}>
                支付回调应遵守幂等键（订单 id）、金额与币种校验、签名验证与最小入账单位（micro-USD）换算；未收到回调前订单保持{" "}
                <code className="font-mono text-[12px] text-foreground">pending</code>，不提前增加余额。
              </p>
            </section>

            {/* Security */}
            <section id="security" className={sectionClass}>
              <h2 className={h2Class}>安全与防滥用</h2>
              <ul className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-muted-foreground">
                {[
                  "API Key 仅保存 SHA-256 哈希，支持过期时间与吊销；Demo 模式使用固定测试 Key。",
                  "隧道 Token 创建 / 轮换时仅展示一次，旧 Token 轮换后立即失效并标记隧道离线。",
                  "子域名强制 3–32 位小写字母、数字与连字符，禁止首尾连字符；服务端强校验兜底。",
                  "保留词表覆盖基础设施、品牌与常见钓鱼词；敏感词按分词与品牌子串双重匹配，禁止仿冒。",
                  "自定义域名需 TXT 所有权验证，CNAME 指向平台接入地址，避免域名劫持。",
                  "防 SSRF：仅 Agent 主动外连中继网关注册；平台不会主动连接用户指定的任意内网地址。",
                  "按用户 / IP / 子域名实施创建频率与请求速率限制；异常流量触发熔断与人工审核。",
                  "试用额度与有效期硬限制，防止批量注册刷量。",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Fair use */}
            <section id="fair-use" className={sectionClass}>
              <h2 className={h2Class}>公平使用政策</h2>
              <p className={pClass}>ModTunnel 用于合法的开发调试、演示与业务流量转发。以下用途将被限流、暂停或终止：</p>
              <ul className="mt-4 grid grid-cols-1 gap-2 text-[13px] text-muted-foreground sm:grid-cols-2">
                {[
                  "钓鱼、仿冒品牌或欺诈页面",
                  "传播恶意软件、C2 或扫描探测流量",
                  "未经授权的爬虫、撞库或凭证填充",
                  "大流量视频分发、代理翻墙或公共 VPN",
                  "绕过第三方服务的地域或访问限制",
                  "其他违反当地法律与目标站点条款的行为",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                    <span className="size-1.5 shrink-0 rounded-full bg-destructive/70" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className={pClass}>
                发现滥用可发送邮件至{" "}
                <code className="font-mono text-[12px] text-foreground">abuse@{publicConfig.rootDomain}</code>，我们会在核实后暂停相关隧道与子域名。
              </p>
            </section>
          </div>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
