"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatBytes, formatInt, formatRequests, formatUsdMicros } from "@modtunnel/shared";
import type { UsagePoint } from "@modtunnel/shared";
import { cn } from "@/lib/utils";

interface UsageChartProps {
  hour: UsagePoint[];
  day: UsagePoint[];
}

type Range = "hour" | "day";
type Metric = "requests" | "bytes";

interface ChartPoint extends UsagePoint {
  label: string;
}

function formatHourLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function Segmented<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: Array<{ value: T; label: string }>;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-secondary/50 p-0.5">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={cn(
            "h-7 rounded-md px-2.5 text-[12px] font-medium transition-colors",
            value === item.value
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
  metric: Metric;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2.5 shadow-xl shadow-black/30">
      <p className="font-mono text-[11px] text-muted-foreground">{point.label}</p>
      <div className="mt-1.5 space-y-1 text-[12px]">
        <div className="flex items-center justify-between gap-5">
          <span className="text-muted-foreground">请求</span>
          <span className="font-mono font-medium text-foreground">{formatInt(point.requests)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-muted-foreground">流量</span>
          <span className="font-mono font-medium text-foreground">{formatBytes(point.bytes)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-muted-foreground">预估费用</span>
          <span className="font-mono font-medium text-primary">{formatUsdMicros(point.costMicros, true)}</span>
        </div>
      </div>
      {metric === "bytes" && (
        <p className="mt-2 border-t border-border pt-1.5 font-mono text-[10px] text-muted-foreground">
          入站 {formatBytes(point.ingressBytes)} · 出站 {formatBytes(point.egressBytes)}
        </p>
      )}
    </div>
  );
}

export function UsageChart({ hour, day }: UsageChartProps) {
  const [range, setRange] = useState<Range>("hour");
  const [metric, setMetric] = useState<Metric>("requests");

  const data: ChartPoint[] = useMemo(() => {
    if (range === "hour") {
      return hour.map((p) => ({ ...p, label: formatHourLabel(p.bucket) }));
    }
    return day.map((p) => ({ ...p, label: p.bucket.slice(5).replace("-", "/") }));
  }, [hour, day, range]);

  const totals = useMemo(() => {
    return data.reduce(
      (acc, p) => {
        acc.requests += p.requests;
        acc.bytes += p.bytes;
        acc.costMicros += p.costMicros;
        return acc;
      },
      { requests: 0, bytes: 0, costMicros: 0 },
    );
  }, [data]);

  const color = metric === "requests" ? "var(--primary)" : "var(--info)";
  const gradientId = metric === "requests" ? "fillRequests" : "fillBytes";
  const tickFormatter = (value: number) => (metric === "requests" ? formatRequests(value) : formatBytes(value, 0));

  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">用量趋势</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {range === "hour" ? "最近 24 小时（UTC 小时桶）" : "最近 7 天（UTC 日桶）"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={metric}
            onChange={setMetric}
            items={[
              { value: "requests", label: "请求数" },
              { value: "bytes", label: "流量" },
            ]}
          />
          <Segmented
            value={range}
            onChange={setRange}
            items={[
              { value: "hour", label: "24 小时" },
              { value: "day", label: "7 天" },
            ]}
          />
        </div>
      </div>

      <div className="px-2 pb-2 pt-5 sm:px-4">
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                minTickGap={24}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <YAxis
                width={52}
                tickLine={false}
                axisLine={false}
                tickFormatter={tickFormatter}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <Tooltip
                content={<ChartTooltip metric={metric} />}
                cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
              />
              <Area
                type="monotone"
                dataKey={metric}
                stroke={color}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                activeDot={{ r: 3.5, strokeWidth: 0, fill: color }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-border px-5 py-3 text-[12px] text-muted-foreground">
        <span>
          区间合计 <span className="font-mono text-foreground">{formatRequests(totals.requests)}</span> 请求
        </span>
        <span>
          流量 <span className="font-mono text-foreground">{formatBytes(totals.bytes)}</span>
        </span>
        <span>
          预估费用 <span className="font-mono text-primary">{formatUsdMicros(totals.costMicros, true)}</span>
        </span>
      </div>
    </div>
  );
}
