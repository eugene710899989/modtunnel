import {
  USAGE_RETENTION_DAYS,
  calculateCostMicros,
  type Plan,
  type UsageBreakdownRow,
  type UsagePoint,
} from "@modtunnel/shared";
import type { Env } from "./env";
import { ApiException } from "./http";

export interface UsageEventInput {
  ingressBytes?: number;
  egressBytes?: number;
  ts?: string;
}

interface NormalizedEvent {
  ingressBytes: number;
  egressBytes: number;
  ts: string;
}

export interface UsageTarget {
  userId: string;
  tunnelId: string;
  subdomainId: string;
}

function clampNonNegativeInt(value: unknown, fallback = 0, max = 10_000_000_000): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(max, Math.round(n)));
}

function normalizeEvent(raw: UsageEventInput, fallbackTs: string): NormalizedEvent {
  const ts = typeof raw.ts === "string" && !Number.isNaN(Date.parse(raw.ts)) ? new Date(raw.ts).toISOString() : fallbackTs;
  return {
    ingressBytes: clampNonNegativeInt(raw.ingressBytes, 0),
    egressBytes: clampNonNegativeInt(raw.egressBytes, 0),
    ts,
  };
}

function hourBucket(iso: string): string {
  return `${iso.slice(0, 13)}:00:00.000Z`;
}

function dayBucket(iso: string): string {
  return iso.slice(0, 10);
}

interface GroupTotals {
  requests: number;
  ingressBytes: number;
  egressBytes: number;
}

/**
 * Folds reported traffic into usage_hourly / usage_daily / billing_accounts
 * inside one D1 batch (one transaction). Only the final aggregate values for
 * each time window are persisted; individual requests are never stored.
 */
export async function recordUsageBatch(
  env: Env,
  plan: Plan,
  target: UsageTarget,
  rawEvents: UsageEventInput[],
  now: Date = new Date(),
): Promise<{ accepted: number }> {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    throw new ApiException("VALIDATION_ERROR", "events 不能为空", 400);
  }
  if (rawEvents.length > 50) {
    throw new ApiException("VALIDATION_ERROR", "单次最多上报 50 条事件", 400);
  }
  const nowIso = now.toISOString();
  const events = rawEvents.map((e) => normalizeEvent(e, nowIso));

  const hourly = new Map<string, GroupTotals>();
  const daily = new Map<string, GroupTotals>();
  let totalReq = 0;
  let totalIn = 0;
  let totalOut = 0;

  for (const event of events) {
    totalReq += 1;
    totalIn += event.ingressBytes;
    totalOut += event.egressBytes;
    for (const [map, key] of [
      [hourly, hourBucket(event.ts)],
      [daily, dayBucket(event.ts)],
    ] as const) {
      const current = map.get(key) || { requests: 0, ingressBytes: 0, egressBytes: 0 };
      current.requests += 1;
      current.ingressBytes += event.ingressBytes;
      current.egressBytes += event.egressBytes;
      map.set(key, current);
    }
  }

  const statements: D1PreparedStatement[] = [];

  const hourlySql = `
    INSERT INTO usage_hourly (
      user_id, tunnel_id, bucket, requests, ingress_bytes, egress_bytes, cost_micros, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, tunnel_id, bucket) DO UPDATE SET
      requests = usage_hourly.requests + excluded.requests,
      ingress_bytes = usage_hourly.ingress_bytes + excluded.ingress_bytes,
      egress_bytes = usage_hourly.egress_bytes + excluded.egress_bytes,
      cost_micros = CAST(ROUND(
        (usage_hourly.requests + excluded.requests) / 1000000.0 * ?
        + ((usage_hourly.ingress_bytes + excluded.ingress_bytes) + (usage_hourly.egress_bytes + excluded.egress_bytes)) / 1000000000.0 * ?
      ) AS INTEGER),
      updated_at = excluded.updated_at`;
  for (const [bucket, totals] of hourly) {
    const initialCost = calculateCostMicros(totals.requests, totals.ingressBytes + totals.egressBytes, plan);
    statements.push(
      env.DB.prepare(hourlySql).bind(
        target.userId,
        target.tunnelId,
        bucket,
        totals.requests,
        totals.ingressBytes,
        totals.egressBytes,
        initialCost,
        nowIso,
        plan.pricePerMillionRequestsMicros,
        plan.pricePerGbMicros,
      ),
    );
  }

  const dailySql = `
    INSERT INTO usage_daily (
      user_id, tunnel_id, day, requests, ingress_bytes, egress_bytes, cost_micros, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, tunnel_id, day) DO UPDATE SET
      requests = usage_daily.requests + excluded.requests,
      ingress_bytes = usage_daily.ingress_bytes + excluded.ingress_bytes,
      egress_bytes = usage_daily.egress_bytes + excluded.egress_bytes,
      cost_micros = CAST(ROUND(
        (usage_daily.requests + excluded.requests) / 1000000.0 * ?
        + ((usage_daily.ingress_bytes + excluded.ingress_bytes) + (usage_daily.egress_bytes + excluded.egress_bytes)) / 1000000000.0 * ?
      ) AS INTEGER),
      updated_at = excluded.updated_at`;
  for (const [day, totals] of daily) {
    const initialCost = calculateCostMicros(totals.requests, totals.ingressBytes + totals.egressBytes, plan);
    statements.push(
      env.DB.prepare(dailySql).bind(
        target.userId,
        target.tunnelId,
        day,
        totals.requests,
        totals.ingressBytes,
        totals.egressBytes,
        initialCost,
        nowIso,
        plan.pricePerMillionRequestsMicros,
        plan.pricePerGbMicros,
      ),
    );
  }

  const accountSql = `
    UPDATE billing_accounts SET
      period_requests = period_requests + ?,
      period_ingress_bytes = period_ingress_bytes + ?,
      period_egress_bytes = period_egress_bytes + ?,
      period_cost_micros = CAST(ROUND(
        (period_requests + ?) / 1000000.0 * ?
        + ((period_ingress_bytes + ?) + (period_egress_bytes + ?)) / 1000000000.0 * ?
      ) AS INTEGER),
      balance_micros = balance_micros - CASE WHEN plan_id = 'pro' THEN
        CAST(ROUND(
          (period_requests + ?) / 1000000.0 * ?
          + ((period_ingress_bytes + ?) + (period_egress_bytes + ?)) / 1000000000.0 * ?
        ) AS INTEGER) - period_cost_micros
      ELSE 0 END,
      updated_at = ?
    WHERE user_id = ?`;
  statements.push(
    env.DB.prepare(accountSql).bind(
      totalReq,
      totalIn,
      totalOut,
      totalReq,
      plan.pricePerMillionRequestsMicros,
      totalIn,
      totalOut,
      plan.pricePerGbMicros,
      totalReq,
      plan.pricePerMillionRequestsMicros,
      totalIn,
      totalOut,
      plan.pricePerGbMicros,
      nowIso,
      target.userId,
    ),
  );

  await env.DB.batch(statements);
  return { accepted: events.length };
}

interface SeriesRow {
  bucket: string;
  requests: number;
  ingress_bytes: number;
  egress_bytes: number;
  cost_micros: number;
}

function mapPoint(row: SeriesRow): UsagePoint {
  return {
    bucket: row.bucket,
    requests: row.requests || 0,
    ingressBytes: row.ingress_bytes || 0,
    egressBytes: row.egress_bytes || 0,
    bytes: (row.ingress_bytes || 0) + (row.egress_bytes || 0),
    costMicros: row.cost_micros || 0,
  };
}

export async function getUsageSeries(
  env: Env,
  userId: string,
  granularity: "hour" | "day",
  now: Date = new Date(),
): Promise<UsagePoint[]> {
  if (granularity === "hour") {
    const currentHour = new Date(now);
    currentHour.setUTCMinutes(0, 0, 0);
    const start = new Date(currentHour.getTime() - 23 * 3_600_000);
    const { results } = await env.DB.prepare(
      `SELECT bucket, SUM(requests) AS requests, SUM(ingress_bytes) AS ingress_bytes,
              SUM(egress_bytes) AS egress_bytes, SUM(cost_micros) AS cost_micros
       FROM usage_hourly
       WHERE user_id = ? AND bucket >= ?
       GROUP BY bucket
       ORDER BY bucket ASC`,
    )
      .bind(userId, start.toISOString())
      .all<SeriesRow>();
    const byBucket = new Map(results.map((r) => [r.bucket, mapPoint(r)]));
    const points: UsagePoint[] = [];
    for (let i = 0; i < 24; i++) {
      const bucket = new Date(start.getTime() + i * 3_600_000).toISOString();
      points.push(byBucket.get(bucket) || { bucket, requests: 0, ingressBytes: 0, egressBytes: 0, bytes: 0, costMicros: 0 });
    }
    return points;
  }

  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(todayUtc.getTime() - 6 * 86_400_000);
  const { results } = await env.DB.prepare(
    `SELECT day AS bucket, SUM(requests) AS requests, SUM(ingress_bytes) AS ingress_bytes,
            SUM(egress_bytes) AS egress_bytes, SUM(cost_micros) AS cost_micros
     FROM usage_daily
     WHERE user_id = ? AND day >= ?
     GROUP BY day
     ORDER BY day ASC`,
  )
    .bind(userId, start.toISOString().slice(0, 10))
    .all<SeriesRow>();
  const byBucket = new Map(results.map((r) => [r.bucket, mapPoint(r)]));
  const points: UsagePoint[] = [];
  for (let i = 0; i < 7; i++) {
    const bucket = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    points.push(byBucket.get(bucket) || { bucket, requests: 0, ingressBytes: 0, egressBytes: 0, bytes: 0, costMicros: 0 });
  }
  return points;
}

interface BreakdownDbRow {
  day: string;
  tunnel_id: string;
  tunnel_name: string;
  subdomain: string;
  requests: number;
  ingress_bytes: number;
  egress_bytes: number;
  cost_micros: number;
}

export async function getUsageBreakdown(env: Env, userId: string, days = 30, now: Date = new Date()): Promise<UsageBreakdownRow[]> {
  const since = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    `SELECT d.day, d.tunnel_id, COALESCE(t.name, d.tunnel_id) AS tunnel_name,
            COALESCE(s.subdomain, '') AS subdomain,
            d.requests, d.ingress_bytes, d.egress_bytes, d.cost_micros
     FROM usage_daily d
     LEFT JOIN tunnels t ON t.id = d.tunnel_id
     LEFT JOIN subdomains s ON s.id = t.subdomain_id
     WHERE d.user_id = ? AND d.day >= ?
     ORDER BY d.day DESC, d.requests DESC`,
  )
    .bind(userId, since)
    .all<BreakdownDbRow>();

  return results.map((row) => ({
    day: row.day,
    tunnelId: row.tunnel_id,
    tunnelName: row.tunnel_name,
    subdomain: row.subdomain,
    requests: row.requests || 0,
    ingressBytes: row.ingress_bytes || 0,
    egressBytes: row.egress_bytes || 0,
    bytes: (row.ingress_bytes || 0) + (row.egress_bytes || 0),
    costMicros: row.cost_micros || 0,
  }));
}

export interface RetentionPruneResult {
  days: number;
  usageHourlyDeleted: number;
  usageDailyDeleted: number;
}

/**
 * Keeps only the most recent USAGE_RETENTION_DAYS of hourly/daily aggregates.
 * Safe to run repeatedly (called by the scheduled maintenance job).
 */
export async function pruneUsageData(
  env: Env,
  now: Date = new Date(),
  days: number = USAGE_RETENTION_DAYS,
): Promise<RetentionPruneResult> {
  const cutoffIso = new Date(now.getTime() - days * 86_400_000).toISOString();
  const cutoffHour = `${cutoffIso.slice(0, 13)}:00:00.000Z`;
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const cutoffDay = new Date(todayUtc.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);

  const results = await env.DB.batch([
    env.DB.prepare("DELETE FROM usage_hourly WHERE bucket < ?").bind(cutoffHour),
    env.DB.prepare("DELETE FROM usage_daily WHERE day < ?").bind(cutoffDay),
  ]);

  return {
    days,
    usageHourlyDeleted: results[0]?.meta?.changes ?? 0,
    usageDailyDeleted: results[1]?.meta?.changes ?? 0,
  };
}
