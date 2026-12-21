#!/usr/bin/env node
// Scheduled maintenance: expires overdue subdomains/tunnels, starts the fixed
// 12-hour cooldown, and prunes hourly/daily usage aggregates older than 30 days.
// Usage: npm run reclaim
// Cron example (every hour, run from the tunnel project root):
//   0 * * * * cd /path/to/websites/tunnel && EDGE_API_ORIGIN=https://api.tunnel.moddev.net INTERNAL_SECRET=... /usr/bin/env node scripts/reclaim.mjs >> /tmp/modtunnel-reclaim.log 2>&1

const base = (process.env.EDGE_API_ORIGIN || "http://127.0.0.1:8787").replace(/\/+$/, "");
const secret = process.env.INTERNAL_SECRET || "dev-internal-secret";

async function main() {
  const res = await fetch(`${base}/internal/reclaim`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": secret,
    },
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // keep raw text for error output
  }

  if (!res.ok) {
    console.error(`[reclaim] failed: HTTP ${res.status} ${data?.error?.message || text.slice(0, 300)}`);
    process.exitCode = 1;
    return;
  }

  const result = data ?? {};
  const reclaimed = Array.isArray(result.subdomains) ? result.subdomains : [];
  const retention = result.retention ?? {};
  console.log(
    `[reclaim] ${new Date().toISOString()} checked=${result.checked ?? 0} reclaimed=${result.reclaimed ?? 0} cooldownHours=${result.cooldownHours ?? "?"} retentionDays=${retention.days ?? "?"} prunedHourly=${retention.usageHourlyDeleted ?? 0} prunedDaily=${retention.usageDailyDeleted ?? 0} ranAt=${result.ranAt ?? "?"}`,
  );
  for (const item of reclaimed) {
    console.log(`  - ${item.subdomain} (${item.id}) cooldownUntil=${item.cooldownUntil}`);
  }
  if (process.env.RECLAIM_JSON === "1") console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(`[reclaim] error: ${err instanceof Error ? err.message : String(err)}`);
  console.error(`[reclaim] hint: 确认本地服务/控制面已启动（${base}）且 INTERNAL_SECRET 配置一致。`);
  process.exitCode = 1;
});
