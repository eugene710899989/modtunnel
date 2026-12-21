"use client";

import { Laptop, Monitor, Terminal } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeBlock } from "@/components/shared/code-block";
import { publicConfig } from "@/lib/config";

const gateway = publicConfig.relayUrl;

const tabs = [
  {
    id: "unix",
    label: "macOS / Linux",
    icon: Terminal,
    title: "macOS / Linux 启动 Agent",
    steps: ["在仓库根目录安装依赖", "用控制台生成的 Token 连接隧道"],
    code: `# 1. 安装依赖（参考 Agent 位于 apps/agent）
npm install

# 2. 启动隧道（Token 仅在创建时展示一次）
npx tsx apps/agent/src/cli.ts connect \\
  --token mt_tun_xxxxxxxxxxxxxxxx \\
  --gateway ${gateway}`,
    hint: "需要 Node.js 20+；Agent 只主动外连中继网关，不会要求管理员权限或开放入站端口。",
  },
  {
    id: "windows",
    label: "Windows",
    icon: Monitor,
    title: "Windows（PowerShell）",
    steps: ["安装依赖", "启动长连接"],
    code: `# 1. 安装依赖（参考 Agent 位于 apps/agent）
npm install

# 2. 启动隧道
npx tsx apps/agent/src/cli.ts connect \`
  --token mt_tun_xxxxxxxxxxxxxxxx \`
  --gateway ${gateway}`,
    hint: "Agent 只主动外连中继网关，不会要求管理员权限或开放入站端口。",
  },
  {
    id: "local",
    label: "本地 Demo",
    icon: Laptop,
    title: "本地 Demo 全链路（开箱即用）",
    steps: ["初始化示例数据并启动控制台", "启动本地中继网关（8788）", "启动 Demo Agent 连接预置隧道"],
    code: `# 1. 初始化示例数据并启动本地服务（Web 3000 / API 8787）
npm install && npm run db:reset
npm run dev

# 2. 新终端：启动本地中继网关
GATEWAY_LOCAL_DEV=1 npm run gateway -w @modtunnel/agent

# 3. 再开一个终端：启动 Demo Agent
npm run agent:dev`,
    hint: "预置隧道 swift-otter-9k2f.tunnel.moddev.net 会被转发到 http://127.0.0.1:3000。",
  },
] as const;

export function QuickstartTabs() {
  return (
    <Tabs defaultValue="unix" className="w-full">
      <div className="flex justify-center">
        <TabsList className="h-auto w-full max-w-full justify-start overflow-x-auto p-1 sm:w-auto sm:justify-center">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <TabsTrigger key={tab.id} value={tab.id} className="h-8 shrink-0 px-3.5">
                <Icon className="size-3.5" />
                {tab.label}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} className="mt-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[0.9fr_1.35fr]">
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary/90">Quickstart</p>
              <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-foreground">{tab.title}</h3>
              <ol className="mt-4 space-y-3">
                {tab.steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-3 text-[13px] text-muted-foreground">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-secondary font-mono text-[10px] text-foreground">
                      {index + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-4 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">{tab.hint}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                连接成功后，公网入口位于{" "}
                <span className="font-mono text-foreground/80">*.tunnel.{publicConfig.rootDomain}</span>。
              </p>
            </div>
            <CodeBlock
              code={tab.code}
              title={`${tab.id} — shell`}
              codeClassName="min-h-[236px] text-[12.5px] leading-[1.8]"
              copyToast="命令已复制到剪贴板"
            />
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
