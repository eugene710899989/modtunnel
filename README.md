# ModTunnel

面向开发者的「公网隧道 / 流量转发按量计费平台」参考实现：把本机 `localhost` 服务通过一条命令暴露为 `https://<name>.tunnel.moddev.net`，支持 HTTP / WebSocket / TCP、自定义域名与自动 HTTPS、免费试用 + 按量计费、配额硬上限、子域名原子分配、到期回收与固定 12 小时冷却期。

> 产品页面与控制台只宣传易用性、HTTPS 与自定义域名，不暴露底层实现细节。内部架构、部署与数据库设计记录在本 README 中，供开发者 / 自托管者阅读。

---

## 1. 仓库结构

```text
tunnel/
├── apps/
│   ├── web/          # Next.js 控制台、官网、文档、计费与用量面板（默认端口 3000）
│   ├── edge/         # 控制面 API + 公网入站代理（Cloudflare Worker + D1）
│   ├── agent/        # 轻量 Agent CLI + WebSocket 中继网关（默认端口 8788）
│   └── ...
├── packages/
│   └── shared/       # 前后端共享类型、计费公式、格式化工具
├── scripts/
│   ├── generate-seed.ts  # 生成 demo seed.sql 与生产 base bootstrap.sql
│   └── reclaim.mjs       # 到期回收 + 30 天用量聚合清理（可本地 cron / 云端定时调用）
├── apps/edge/migrations/ # D1/SQLite 表结构迁移
├── package.json          # npm workspaces 根配置
└── README.md
```

---

## 2. 本地 Demo 快速体验

本地 Demo 用于开发调试和展示，**只依赖本机文件型数据库**，不连接云端。

### 2.1 环境要求

- Node.js >= 20
- npm（随 Node 安装）
- macOS / Linux / Windows 均可

### 2.2 启动步骤

```bash
cd /path/to/websites/tunnel

# 1. 安装依赖
npm install

# 2. 初始化本地 Demo 数据（重建本地 SQLite 数据库）
#    注意：如果 dev 服务正在运行，请先停止再执行 db:reset
npm run db:reset

# 3. 启动 Web 控制台 (3000) + 本地控制面 API (8787)
npm run dev
```

再开两个终端，启动完整转发链路：

```bash
# 终端 A：启动本地 WebSocket 中继网关 (8788)
GATEWAY_LOCAL_DEV=1 npm run gateway -w @modtunnel/agent

# 终端 B：启动 Demo Agent，连接预置隧道 tun_demo_otter → 本机 3000
npm run agent:dev
```

### 2.3 本地访问地址与凭证

| 项目 | 地址 / 值 | 说明 |
| --- | --- | --- |
| 官网首页 | http://localhost:3000 | 产品介绍 |
| 控制台 | http://localhost:3000/dashboard | 直接进入预置 Demo 工作区 |
| 文档 | http://localhost:3000/docs | API / 计费 / 支付 / 维护说明 |
| 控制面 API | http://127.0.0.1:8787 | `/api/*`、`/internal/*` |
| Web 代理 API | http://localhost:3000/edge/api/* | Next.js 重写到 127.0.0.1:8787 |
| 本地中继网关 | `ws://127.0.0.1:8788/ws` | Agent 主动外连 |
| Demo API Key | `mt_demo_7f3a9c2e1b6d4a8f9c0e2d5b7a1f3c6e` | 已写入 `apps/web/.env.local`，控制台自动使用 |
| 登录账号 / 密码 | **无** | Demo 模式没有登录页与密码；控制台直接以预置 Demo 用户身份请求 API。生产环境需接入真实登录 / API Key 签发。 |
| 内部维护 Secret | `dev-internal-secret` | 定义在 `apps/edge/.dev.vars`，仅本地调用 `/internal/*` |

直接用 curl 验证 API：

```bash
curl -H "Authorization: Bearer mt_demo_7f3a9c2e1b6d4a8f9c0e2d5b7a1f3c6e" \
  http://127.0.0.1:8787/api/dashboard
```

> 完整 Key 见 `apps/web/.env.local` 的 `NEXT_PUBLIC_DEMO_API_KEY`。

预置 Demo 数据：

- 用户 `usr_demo` / `demo@moddev.net`，工作区 `Demo Workspace`
- 隧道 `tun_demo_otter`：`swift-otter-9k2f.tunnel.moddev.net`（HTTP → 127.0.0.1:3000，online）
- 隧道 `tun_demo_lynx`：`quiet-lynx-4m7p.tunnel.moddev.net`（WS → 127.0.0.1:8787，online，自定义域名 `ws.demo-custom.dev`）
- 隧道 `tun_demo_fox`：`cobalt-fox-7q2x.tunnel.moddev.net`（TCP → 127.0.0.1:5432，offline）
- 计费账户：Free Trial，14 天试用、100 万请求 / 10 GB 额度；已生成最近 7 天按天聚合与最近 24 小时按小时聚合
- 保留词表：158 条（基础设施 / 品牌 / 安全）

本地访问预置公网入口（不依赖真实 DNS）：

```bash
curl -H "Host: swift-otter-9k2f.tunnel.moddev.net" http://127.0.0.1:8787/
```

### 2.4 如何查看本地数据库数据

本地 Demo 数据库是 Wrangler 的本地 SQLite 状态文件（仅 Demo 使用）：

```bash
cd apps/edge

# 列出所有表
npx wrangler d1 execute modtunnel-db --local --persist-to .wrangler/state \
  --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"

# 查看子域名
npx wrangler d1 execute modtunnel-db --local --persist-to .wrangler/state \
  --command "SELECT subdomain, status, user_id, expires_at, cooldown_until FROM subdomains;"

# 查看隧道
npx wrangler d1 execute modtunnel-db --local --persist-to .wrangler/state \
  --command "SELECT id, name, protocol, local_port, status, token_prefix FROM tunnels;"

# 查看最近 7 天按天聚合（只有窗口最终值，没有单次请求记录）
npx wrangler d1 execute modtunnel-db --local --persist-to .wrangler/state \
  --command "SELECT day, tunnel_id, requests, ingress_bytes, egress_bytes, cost_micros FROM usage_daily ORDER BY day DESC LIMIT 7;"

# 查看最近 24 小时按小时聚合
npx wrangler d1 execute modtunnel-db --local --persist-to .wrangler/state \
  --command "SELECT bucket, tunnel_id, requests, ingress_bytes, egress_bytes FROM usage_hourly ORDER BY bucket DESC LIMIT 24;"
```

SQLite 文件位于：

```bash
find apps/edge/.wrangler/state -name "*.sqlite"
# 典型路径：apps/edge/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite
```

也可用 DB Browser for SQLite / DataGrip 等工具直接打开该文件只读浏览。

### 2.5 停止、重启与重置

```bash
# 前台启动时会话直接 Ctrl+C 即可停止全部服务
# 后台启动时可按端口停止：
lsof -ti:3000 -ti:8787 -ti:8788 | xargs kill

# 重置本地 Demo 数据（必须先停止 8787 上的本地 API 进程）
npm run db:reset

# 重启
npm run dev
```

本地维护任务（过期回收 + 30 天聚合清理）：

```bash
npm run reclaim
```

### 2.6 本地自动维护（可选 cron / launchd）

```cron
# 每小时执行一次：回收过期子域名并清理超过 30 天的聚合数据
0 * * * * cd /path/to/websites/tunnel && EDGE_API_ORIGIN=http://127.0.0.1:8787 INTERNAL_SECRET=dev-internal-secret /usr/bin/env node scripts/reclaim.mjs >> /tmp/modtunnel-reclaim.log 2>&1
```

本地定时任务只用于 Demo；云端生产环境可用定时触发器 / 外部 cron 调用同一接口。

---

## 3. 环境说明：本地 Demo vs 云端生产

| 维度 | 本地 Demo | 云端生产 |
| --- | --- | --- |
| 用途 | 开发调试、界面与流程演示 | 对外提供服务 |
| 数据库 | 本地 SQLite 文件（`apps/edge/.wrangler/state/...`） | 云端 D1 远程实例（`database_id` 为真实 ID） |
| 控制面 API | 本机 `wrangler dev --local`，端口 8787 | 部署到 Cloudflare Workers 的远程 Worker |
| Web 控制台 | `next dev`，端口 3000 | 部署到 Vercel / 任意 Node 托管平台 / 自有服务器 |
| Agent 中继网关 | 本机 `tsx src/gateway.ts`，端口 8788 | 部署在公网 VPS / 容器中的常驻 Node 进程（`wss://relay.<rootDomain>/ws`） |
| 数据是否依赖本机 | 是（仅 Demo） | **否**。生产数据在云端数据库，关机 / 断网不影响线上服务 |
| 启动方式 | `npm run dev` + 本地网关 + `npm run agent:dev` | `npm run db:migrate:remote` + `npm run db:bootstrap:remote` + `npm run deploy:edge` + 部署 Gateway / Web |

本仓库的本地 SQLite 只是 Wrangler 本地开发模拟，**不是生产数据库**。生产环境必须把 `apps/edge/wrangler.jsonc` 中的 `database_id` 替换为云端真实数据库 ID，并通过 `--remote` 执行迁移与种子，云端 Worker 只访问远程 D1，不访问任何本地文件。

---

## 4. 用户安装与使用

### 4.1 快速使用流程

1. 打开控制台 `/dashboard/new`，选择随机子域名或自定义名称、协议（HTTP / WS / TCP）、本地端口与 TTL。
2. 创建成功后复制仅展示一次的隧道 Token 与连接命令。
3. 在运行本地服务的机器上执行 Agent：

```bash
# 在 tunnel 项目根目录安装依赖后
npx tsx apps/agent/src/cli.ts connect \
  --token mt_tun_xxxxxxxxxxxxxxxx \
  --gateway wss://relay.moddev.net/ws
```

Windows PowerShell：

```powershell
npx tsx apps/agent/src/cli.ts connect `
  --token mt_tun_xxxxxxxxxxxxxxxx `
  --gateway wss://relay.moddev.net/ws
```

Agent 只主动外连中继网关，不要求管理员权限、不需要开放入站端口；客户端伪造的 `x-modtunnel-*` 请求头会在网关 / 代理层被剥离。

### 4.2 协议支持

- HTTP / HTTPS：完整请求 / 响应转发
- WebSocket：`/socket` 升级与双向转发
- TCP：控制面与数据模型已支持、页面可创建；当前最小参考网关对 TCP 流量返回 `501`，生产需部署独立 TCP/SNI 监听或扩展网关实现

### 4.3 环境变量

Web（`apps/web/.env.local`，模板见 `.env.example`）：

| 变量 | 说明 |
| --- | --- |
| `NEXT_PUBLIC_DEMO_API_KEY` | 控制台请求 API 使用的 Demo Key（生产应替换为真实登录 / 会话方案） |
| `NEXT_PUBLIC_ROOT_DOMAIN` | 主域名，如 `moddev.net` |
| `NEXT_PUBLIC_TUNNEL_DOMAIN` | 隧道域名，如 `tunnel.moddev.net` |
| `NEXT_PUBLIC_RELAY_URL` | 网关 WebSocket 地址，如 `wss://relay.moddev.net/ws` |
| `EDGE_API_ORIGIN` | 控制面 API 地址；本地 `http://127.0.0.1:8787`；生产改为 `https://api.<rootDomain>` |

控制面（`apps/edge/wrangler.jsonc` 的 `vars` 与 secrets）：

| 名称 | 类型 | 说明 |
| --- | --- | --- |
| `ROOT_DOMAIN` | var | 主域名，如 `moddev.net` |
| `TUNNEL_DOMAIN` | var | 通配公网入口域名，如 `tunnel.moddev.net` |
| `RELAY_URL` | var | Agent 连接的网关地址，如 `wss://relay.moddev.net/ws` |
| `CUSTOM_DOMAIN_TARGET` | var | 自定义域名 CNAME 目标，如 `customers.tunnel.moddev.net` |
| `WEB_ORIGIN` | var | 允许跨域的 Web 来源，生产建议设为 `https://<控制台域名>` |
| `DEMO_MODE` | var | `true` 允许模拟用量 / 模拟充值；生产设为 `false` |
| `EDGE_INGRESS_ORIGIN` | var | 控制面转发请求到中继网关的内部地址；生产为网关公网 HTTPS 地址 |
| `CLOUDFLARE_ZONE_ID` | var | 自定义域名证书同步所需的 Zone ID（可选） |
| `INTERNAL_SECRET` | secret | 控制面 `/internal/*` 与网关 / 维护脚本共享密钥 |
| `CLOUDFLARE_API_TOKEN` | secret | 自定义域名证书同步所需 API Token（可选） |

Agent 网关（环境变量）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `GATEWAY_PORT` | `8788` | 监听端口 |
| `CONTROL_PLANE_URL` | `http://127.0.0.1:8787` | 控制面地址（生产为 `https://api.<rootDomain>`） |
| `INTERNAL_SECRET` | `dev-internal-secret` | 调用控制面 `/internal/*` 的密钥，必须与 Worker 一致 |
| `GATEWAY_LOCAL_DEV` | 未设置 | `1` 时允许用 `--tunnel` 直连预置 Demo 隧道，生产不要开启 |

---

## 5. 完整业务流程

### 5.1 创建隧道与原子子域名分配

1. 请求进入 `POST /api/tunnels`，完成 API Key 鉴权、配额检查（402）、活跃隧道数量上限检查（409）。
2. `evaluateSubdomain` 做语法、保留词、敏感词、占用 / 冷却 / 暂停检查，并给出建议名称。
3. `allocateTunnel` 调用 `claimTunnelAtomically`，在**一个数据库事务（D1 batch）** 中执行：
   - 若旧子域名为可认领的 `expired` 状态：先把旧生命周期快照写入 `subdomain_history`；
   - `INSERT INTO subdomains ... ON CONFLICT(subdomain) DO UPDATE ... WHERE <可认领条件> RETURNING ...`；
   - 仅当子域名行确实指向本次隧道 ID 时，才插入 `tunnels`；
   - 仅当隧道创建成功时，写入 `allocated` 审计事件。
4. 依赖 `subdomains.subdomain` 唯一索引 + 条件 upsert 保证并发安全，不存在“先查后写”撞名窗口。
5. 返回仅展示一次的 Token（数据库只存 SHA-256 哈希）与连接命令。

### 5.2 Agent 连接与请求转发

1. Agent 带着 Token 连接网关 WebSocket，发送 `register`。
2. 网关把 Token 哈希后调用控制面 `/internal/agent/register`，控制面校验隧道状态、Token 哈希与到期时间，返回隧道元数据。
3. 网关维护 Agent 连接、RTT 心跳与 20 秒间隔的在线心跳上报；Agent 断开或超时后隧道标记为 offline。
4. 公网请求到达控制面：
   - 按 Host 查找 `subdomains` 与 `tunnels`（通配子域名或已验证自定义域名）；
   - 检查到期 / 停用 / 计费额度（超额返回 402，不继续转发）；
   - 将请求转发到网关内部入口，再由网关经 WebSocket 发给 Agent；
   - Agent 在本地请求目标 `127.0.0.1:<localPort>`，把响应原路返回。
5. 控制面不主动连接用户内网；只有 Agent 主动外连。

### 5.3 用量记录（仅时间窗口最终值）

- **不保存单次请求记录**，数据库中没有 `usage_records` 表。
- 每次上报（内部 `/internal/usage` 或 Demo 模拟）会把同一批次的事件折算为：
  - `usage_hourly`：按 `user_id + tunnel_id + hour bucket` 的最终汇总值；
  - `usage_daily`：按 `user_id + tunnel_id + day` 的最终汇总值；
  - `billing_accounts`：当前周期累计请求、入站 / 出站字节与费用。
- 三个更新在同一个事务中完成；费用始终由累计值重新计算，避免逐次四舍五入漂移。
- 超过 30 天的 `usage_hourly` / `usage_daily` 由维护任务删除（`USAGE_RETENTION_DAYS = 30`）。

### 5.4 计费、配额与硬上限

- 免费试用：14 天、1,000,000 次请求、10 GB 流量、最多 5 条活跃隧道。
- Pay as you go：`$0.20 / 100 万请求` + `$0.05 / GB`（入站 + 出站合计），最低充值 `$5`，默认月预算 `$10` 可调。
- 用量达到 80% 告警；达到 100%、余额耗尽、试用到期或达到预算硬上限时，公网转发立即返回 `402 Payment Required`，控制台禁止新建隧道，不继续累计费用。
- 当前支付为可插拔设计：Demo 模式充值模拟成功；生产可接入加密货币、PayPal（中国大陆需 paypal.cn 卖家账户）或 Stripe / MoR，统一写入 `payments` 订单表并异步回调入账。

### 5.5 到期、回收与固定 12 小时冷却期

- 子域名状态：`active`（活跃）、`expired`（已到期 / 冷却中）、`reserved`、`suspended`。
- 回收任务（`npm run reclaim` 或云端定时调用 `POST /internal/reclaim`）扫描 `status='active' AND expires_at <= now`：
  1. 关联在线 / 离线隧道置为 `expired`、停用、Token 哈希作废；
  2. 子域名置为 `expired`，写入 `released_at` 与 `cooldown_until = now + 12h`；
  3. 写入 `expired` 事件。
- **冷却期固定 12 小时，不提供配置项。**
- 冷却期内：
  - 原用户仍可重新认领自己的到期子域名；
  - 其他用户不可注册（防止原用户 DNS / 证书残留导致劫持）。
- 冷却期结束后：原用户或任何用户都可原子认领，认领时先归档旧生命周期到 `subdomain_history`。
- 删除隧道与到期回收一样立即进入 12 小时冷却期。

### 5.6 自定义域名

1. 用户提交自定义域名并取得验证 TXT 值。
2. 校验 DNS TXT 记录以证明所有权，并将域名绑定到子域名记录。
3. 验证通过后同步证书状态；成功为 `active`，失败标记 `failed` 并记录 `dns_error`，可重试或解绑。
4. 自定义域名已激活后，控制面按 Host 直接匹配到对应隧道，支持独立 HTTPS。

---

## 6. 数据库表设计

数据库为 SQLite 兼容的 D1 schema（迁移文件 `apps/edge/migrations/0001_init.sql`），所有时间为 ISO-8601 UTC 字符串，金额为整数 micro-USD（1,000,000 = $1.00）。

| 表 | 作用 | 关键字段 / 约束 |
| --- | --- | --- |
| `users` | 用户 / 工作区 | `id` PK、`email` UNIQUE、`name`、`status`(active/suspended)、`created_at`、`updated_at` |
| `api_keys` | API Key 凭证 | `id` PK、`user_id` FK、`key_prefix`、`key_hash` UNIQUE、`expires_at`、`last_used_at`、`revoked_at`；索引 `user_id` |
| `reserved_subdomains` | 保留词表 | `subdomain` PK、`category`(infrastructure/brand/security/reserved)、`reason`、`created_at` |
| `plans` | 套餐与单价 | `id` PK(trial/pro/…)、`price_per_million_requests_micros`、`price_per_gb_micros`、`included_requests`、`included_bytes`、`trial_days`、`max_tunnels`、`min_topup_micros`、`active` |
| `billing_accounts` | 账户计费状态 | `id` PK、`user_id` UNIQUE FK、`plan_id` FK、试用额度与起止时间、`balance_micros`、`period_start/end`、周期请求 / 流量 / 费用、`monthly_budget_micros`、`hard_cap_enabled`、`status` |
| `subdomains` | 子域名与生命周期（并发分配唯一真相） | `id` PK、`subdomain` UNIQUE + 长度 3–32 + 小写字母数字连字符 CHECK、`user_id`、`tunnel_id`、`custom_domain` UNIQUE(部分)、`custom_domain_status`(none/pending/active/failed)、`custom_domain_token`、`custom_hostname_id`、`dns_error`、`status`(active/expired/reserved/suspended)、`created_at`、`expires_at`、`released_at`、`cooldown_until`、`updated_at`；索引 `user_id`、`tunnel_id`、`(status, expires_at)`、`(status, cooldown_until)` |
| `tunnels` | 隧道与 Token | `id` PK、`user_id` FK、`subdomain_id` FK、`name`、`token_hash`、`token_prefix`、`protocol`(http/ws/tcp)、`local_port`、`target_ip`、`client_info`、`latency_ms`、`enabled`、`status`(online/offline/expired)、`last_seen_at`、`created_at`、`updated_at`；唯一部分索引保证一个子域名至多一条活跃隧道 |
| `subdomain_history` | 子域名历史生命周期归档 | `id` PK、`original_subdomain_id`、`subdomain`、`user_id`、`tunnel_id`、旧自定义域名信息、旧状态、`created_at`、`expires_at`、`released_at`、`cooldown_until`、`archived_at`、`archive_reason`；索引 `(subdomain, archived_at)` |
| `subdomain_events` | 子域名审计事件 | `id` PK、`subdomain_id` FK、`subdomain`、`user_id`、`event`(allocated/released/expired/custom_domain_synced 等)、`metadata` JSON、`created_at`；索引 `(subdomain_id, created_at)` |
| `usage_hourly` | 小时窗口最终聚合值 | 自增 `id`、`user_id`、`tunnel_id`、`bucket`(UTC 小时)、`requests`、`ingress_bytes`、`egress_bytes`、`cost_micros`、`updated_at`；UNIQUE `(user_id, tunnel_id, bucket)`；索引 `(user_id, bucket)` |
| `usage_daily` | 天窗口最终聚合值 | 自增 `id`、`user_id`、`tunnel_id`、`day`(UTC 日期)、`requests`、`ingress_bytes`、`egress_bytes`、`cost_micros`、`updated_at`；UNIQUE `(user_id, tunnel_id, day)`；索引 `(user_id, day)` |
| `payments` | 充值 / 支付订单 | `id` PK、`user_id` FK、`provider`(crypto/paypal/card/manual)、`provider_ref`、`amount_micros`、`currency`、`status`(pending/paid/failed/refunded)、`metadata`、`created_at`、`paid_at`；索引 `(user_id, created_at DESC)` |

不再存在的表：`usage_records`（原始单次请求日志已移除）。用量只保留时间窗口的最终汇总值。

---

## 7. API 概览

除 `/api/health` 外均需要 `Authorization: Bearer <API_KEY>`；响应统一为 JSON，错误格式为 `{ error: { code, message, suggestions?, details? } }`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/health` | 健康检查 |
| `POST /api/subdomains/check` | 检查子域名可用性并返回建议 |
| `GET /api/subdomains/random` | 生成随机可用候选 |
| `GET /api/me` | 当前用户 |
| `GET /api/dashboard` | 控制台概览：指标、24h/7d 序列、隧道列表 |
| `GET /api/tunnels` | 隧道列表 |
| `POST /api/tunnels` | 创建隧道（原子分配子域名） |
| `GET /api/tunnels/:id` | 隧道详情、配额、诊断 |
| `PATCH /api/tunnels/:id` | 启用 / 停用 |
| `DELETE /api/tunnels/:id` | 删除隧道并进入 12 小时冷却期 |
| `POST /api/tunnels/:id/rotate-token` | 轮换 Token（旧 Token 立即失效） |
| `POST /api/tunnels/:id/simulate` | Demo 模式：计入一次模拟请求到时间窗口用量 |
| `GET /api/usage/series?granularity=hour\|day` | 24 小时或 7 天聚合序列 |
| `GET /api/usage/breakdown?days=30` | 最近 N 天按天 × 隧道聚合明细（最多 90 天） |
| `GET /api/billing` | 账单、当前周期用量、聚合明细、支付记录 |
| `PATCH /api/billing/budget` | 调整月预算 / 硬上限开关 |
| `POST /api/billing/topup` | 充值（Demo 模式模拟支付成功） |
| `POST /api/subdomains/:id/custom-domain` | 绑定自定义域名 |
| `POST /api/subdomains/:id/custom-domain/verify` | 验证 TXT 并同步证书状态 |
| `DELETE /api/subdomains/:id/custom-domain` | 解绑自定义域名 |

内部接口（需 `x-internal-secret`）：`POST /internal/usage`、`POST /internal/agent/register`、`POST /internal/agent/disconnect`、`POST /internal/reclaim`。

---

## 8. 云端生产部署

生产环境不依赖任何本地文件或本机进程。推荐拓扑：

- Web 控制台：部署到 Vercel / 任意 Node 托管或 CDN
- 控制面 API + 公网入站代理：Cloudflare Worker
- 数据库：Cloudflare D1 远程实例
- Agent 中继网关：公网 VPS / 容器中的 Node 进程，HTTPS/WSS 反向代理（如 Nginx / Caddy）
- 回收任务：外部 cron / 平台定时任务，每小时调用 `POST https://api.<rootDomain>/internal/reclaim`

### 8.1 准备云端数据库（远程 D1）

```bash
cd apps/edge

# 1. 登录 Cloudflare（一次性）
npx wrangler login

# 2. 创建生产 D1 数据库
npx wrangler d1 create modtunnel-db
# 输出中包含 database_id，将其填入 apps/edge/wrangler.jsonc 的 d1_databases[0].database_id
```

修改 `apps/edge/wrangler.jsonc`：

- `database_id`：替换为上面创建的真实 ID
- `vars`：按实际域名与网关地址设置 `ROOT_DOMAIN`、`TUNNEL_DOMAIN`、`RELAY_URL`、`CUSTOM_DOMAIN_TARGET`、`WEB_ORIGIN`、`EDGE_INGRESS_ORIGIN`、`CLOUDFLARE_ZONE_ID`
- `DEMO_MODE`：生产设为 `"false"`（关闭模拟用量与模拟充值）

设置 Worker secrets：

```bash
cd apps/edge
npx wrangler secret put INTERNAL_SECRET          # 与网关 / 维护任务共享的随机长字符串
npx wrangler secret put CLOUDFLARE_API_TOKEN     # 可选：自定义域名证书同步需要
```

### 8.2 远端迁移与基础数据

```bash
cd /path/to/websites/tunnel

# 在云端 D1 上执行表结构迁移
npm run db:migrate:remote

# 写入生产基础数据：plans + reserved_subdomains（幂等 INSERT OR IGNORE，不含 Demo 用户/隧道）
npm run db:bootstrap:remote

# 仅当需要云端演示数据时才执行（会写入 Demo 用户 / 示例隧道 / 演示用量）
# npm run db:seed:remote
```

### 8.3 部署控制面 Worker

```bash
cd /path/to/websites/tunnel
npm run deploy:edge
# 等价于：cd apps/edge && npx wrangler deploy
```

在 Cloudflare 中为 Worker 配置路由 / 自定义域名：

- `api.<rootDomain>`：承载 `/api/*` 与 `/internal/*`（自定义域名同步回调等）
- `*.<tunnelDomain>`：承载公网子域名入站流量
- 自定义域名目标：`customers.<tunnelDomain>`（用于 CNAME）
- 确保 DNS 中 `*.tunnel.<rootDomain>` 解析到 Worker / 入口

### 8.4 部署中继网关（VPS）

```bash
# 服务器安装 Node.js >= 20
git clone <repo-url> /opt/modtunnel
cd /opt/modtunnel
npm ci

NODE_ENV=production \
GATEWAY_PORT=8788 \
CONTROL_PLANE_URL=https://api.moddev.net \
INTERNAL_SECRET=<与 Worker 相同的密钥> \
npx tsx apps/agent/src/gateway.ts
```

用 systemd / pm2 常驻，并在 Nginx / Caddy 为 `relay.<rootDomain>` 配置 HTTPS/WSS，将 `wss://relay.<rootDomain>/ws` 转发到 `127.0.0.1:8788/ws`，同时在 `wrangler.jsonc` 设置 `RELAY_URL` 与 `EDGE_INGRESS_ORIGIN`（Worker 访问网关的内部 HTTPS 地址）。

### 8.5 部署 Web 控制台

```bash
cd /path/to/websites/tunnel
npm run build
```

部署 `apps/web` 到 Vercel / 自有 Node 服务器，并配置环境变量：

```env
NEXT_PUBLIC_ROOT_DOMAIN=moddev.net
NEXT_PUBLIC_TUNNEL_DOMAIN=tunnel.moddev.net
NEXT_PUBLIC_RELAY_URL=wss://relay.moddev.net/ws
EDGE_API_ORIGIN=https://api.moddev.net
NEXT_PUBLIC_DEMO_API_KEY=<生产环境请接入真实登录后替换>
```

### 8.6 定时维护

在任意长期运行的调度器（服务器 cron、Cloudflare Cron Trigger、GitHub Actions 定时任务）每小时调用：

```bash
curl -X POST https://api.moddev.net/internal/reclaim \
  -H "x-internal-secret: $INTERNAL_SECRET"
```

该调用会过期回收子域名、统一进入固定 12 小时冷却期，并清理超过 30 天的 `usage_hourly` / `usage_daily` 聚合数据。

### 8.7 生产上线前检查清单

- [ ] `wrangler.jsonc` 已填写真实 `database_id`
- [ ] 远端迁移与 bootstrap 已执行，基础 `plans` / `reserved_subdomains` 存在
- [ ] `DEMO_MODE=false`
- [ ] `INTERNAL_SECRET` 已通过 `wrangler secret put` 设置，且与网关、维护任务一致
- [ ] `WEB_ORIGIN` 不再是 `*`，已限制为控制台域名
- [ ] 域名 / 证书 / 通配 DNS 已生效
- [ ] 接入真实用户登录与 API Key 签发流程（当前仓库 Demo 模式默认使用预置 Demo Key / 用户）
- [ ] 接入真实支付 Provider 并完成 `payments` 订单回调验签与幂等入账
- [ ] 回收与清理定时任务已配置并确认日志

---

## 9. 安全与防滥用

- API Key 仅保存哈希；支持过期 / 吊销；隧道 Token 仅展示一次、数据库保存 SHA-256 哈希、可轮换且旧 Token 立即失效。
- 子域名：3–32 位，仅小写字母数字与连字符，不能首尾连字符；保留词与敏感词 / 品牌词过滤，禁止钓鱼与仿冒。
- 并发安全：原子 upsert + 唯一索引分配，杜绝先查后写撞名。
- 冷却保护：到期 / 删除后固定 12 小时冷却期，原用户可恢复，防止 DNS / 证书残留劫持。
- 自定义域名必须验证 TXT 所有权；证书同步失败标记 `failed` 并记录错误，可回滚 / 重试。
- SSRF 防护：仅允许 Agent 主动外连注册，服务端不主动拨号用户内网；网关剥离客户端伪造的 `x-modtunnel-*` 头。
- 计费防刷：免费试用明确额度与有效期；80% 预警、100% 硬停、余额 / 预算硬上限触发 402，不产生天价账单。
- 内部接口（用量上报、注册、回收）全部要求共享密钥；生产环境使用 HTTPS / WSS。

---

## 10. 已知边界

- 当前仓库是参考实现：Demo 认证为固定 Demo 用户 + API Key；真实注册 / 登录、真实支付回调、邮件通知尚未实现。
- 网关最小实现转发 HTTP / WebSocket；TCP 仅完成控制面与界面建模，数据面需补独立 TCP/SNI 监听。
- 面向约 100 用户/年规模设计，未针对高并发 / 大数据量做分片、采样或流式日志系统；用量只保留小时 / 天聚合值，最近 30 天。
- 本地 `db:reset` 前必须停止占用本地数据库的 dev 进程，否则会因文件句柄 / 状态不一致报错。

---

## 11. License

MIT，见仓库根目录 `LICENSE`。
