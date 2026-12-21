"use client";

import { useState } from "react";
import { BadgeCheck, Check, CircleAlert, Globe, Loader2, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/shared/copy-button";
import { api, ApiClientError } from "@/lib/api";
import { publicConfig } from "@/lib/config";
import { cn } from "@/lib/utils";
import { CUSTOM_DOMAIN_TARGET } from "@modtunnel/shared";
import type { SubdomainDTO } from "@modtunnel/shared";

const cnameTarget = publicConfig.tunnelDomain === "tunnel.moddev.net" ? CUSTOM_DOMAIN_TARGET : `customers.${publicConfig.tunnelDomain}`;

const statusMeta: Record<
  SubdomainDTO["customDomainStatus"],
  { label: string; variant: "outline" | "warning" | "success" | "danger" }
> = {
  none: { label: "未绑定", variant: "outline" },
  pending: { label: "待验证", variant: "warning" },
  active: { label: "已生效", variant: "success" },
  failed: { label: "同步失败", variant: "danger" },
};

export function CustomDomainCard({
  subdomain,
  onChanged,
}: {
  subdomain: SubdomainDTO;
  onChanged: () => void;
}) {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<"add" | "verify" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const meta = statusMeta[subdomain.customDomainStatus];
  const verifyRecordName = subdomain.customDomain ? `_modtunnel-verify.${subdomain.customDomain}` : "";
  const verifyRecordValue = subdomain.customDomainToken || "";
  const isActive = subdomain.customDomainStatus === "active";

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = domain.trim().toLowerCase();
    if (!value) {
      setError("请输入自定义域名");
      return;
    }
    setBusy("add");
    setError(null);
    try {
      await api(`/api/subdomains/${subdomain.id}/custom-domain`, { method: "POST", body: { domain: value } });
      toast.success("已添加自定义域名，请按提示配置 CNAME 与 TXT 记录");
      setDomain("");
      onChanged();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "DNS_SYNC_FAILED") {
          setError(
            `${err.message}。域名记录已保存并标记为 failed；本地 Demo 未配置 CLOUDFLARE_API_TOKEN 时会出现此状态。`,
          );
          onChanged();
        } else {
          setError(err.message);
        }
      } else {
        setError("添加失败，请稍后重试");
      }
      toast.error(err instanceof ApiClientError ? err.message : "添加失败");
    } finally {
      setBusy(null);
    }
  };

  const handleVerify = async () => {
    if (busy) return;
    setBusy("verify");
    setError(null);
    try {
      await api(`/api/subdomains/${subdomain.id}/custom-domain/verify`, { method: "POST" });
      toast.success("域名验证通过，TLS 证书已提交签发");
      onChanged();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "验证失败，请稍后重试";
      setError(message);
      toast.error(message);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      window.setTimeout(() => setConfirmRemove(false), 3500);
      return;
    }
    setBusy("remove");
    setError(null);
    try {
      await api(`/api/subdomains/${subdomain.id}/custom-domain`, { method: "DELETE" });
      toast.success("已移除自定义域名绑定");
      setConfirmRemove(false);
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "移除失败");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Globe className="size-4 text-muted-foreground" />
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">自定义域名</h2>
        </div>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      <div className="space-y-4 p-5">
        {!subdomain.customDomain ? (
          <>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              将你自己的域名指向本隧道：添加 CNAME 与 TXT 记录证明所有权，验证通过后自动签发并续期 HTTPS 证书。
            </p>
            <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="app.yourdomain.com"
                autoComplete="off"
                spellCheck={false}
                className="h-9 flex-1 font-mono text-[12.5px]"
                aria-label="自定义域名"
              />
              <Button type="submit" size="sm" variant="outline" disabled={busy !== null}>
                {busy === "add" ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                {busy === "add" ? "正在添加…" : "添加域名"}
              </Button>
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground">
                  <BadgeCheck className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-mono text-[13px] font-medium text-foreground">{subdomain.customDomain}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {isActive ? "已绑定并生效，访问该域名会转发到本隧道" : "完成以下 DNS 记录后点击验证"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {(subdomain.customDomainStatus === "pending" || subdomain.customDomainStatus === "failed") && (
                  <Button type="button" size="sm" onClick={() => void handleVerify()} disabled={busy !== null}>
                    {busy === "verify" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                    {busy === "verify" ? "正在验证…" : "验证并签发证书"}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={confirmRemove ? "destructive" : "outline"}
                  onClick={() => void handleRemove()}
                  disabled={busy !== null}
                >
                  {busy === "remove" ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  {confirmRemove ? "确认移除？" : "移除"}
                </Button>
              </div>
            </div>

            {!isActive && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">CNAME</span>
                    <CopyButton
                      text={cnameTarget}
                      iconOnly
                      size="icon-sm"
                      variant="ghost"
                      className="size-6"
                      label="复制 CNAME 目标"
                      toastLabel="CNAME 目标已复制"
                    />
                  </div>
                  <p className="mt-1.5 break-all text-[11px] text-muted-foreground">
                    主机记录 <span className="font-mono text-foreground/85">{subdomain.customDomain}</span>
                  </p>
                  <p className="mt-1 break-all text-[11px] text-muted-foreground">
                    记录值 <span className="font-mono text-foreground/85">{cnameTarget}</span>
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">TXT · 所有权验证</span>
                    {verifyRecordValue && (
                      <CopyButton
                        text={verifyRecordValue}
                        iconOnly
                        size="icon-sm"
                        variant="ghost"
                        className="size-6"
                        label="复制 TXT 值"
                        toastLabel="TXT 验证值已复制"
                      />
                    )}
                  </div>
                  <p className="mt-1.5 break-all text-[11px] text-muted-foreground">
                    主机记录 <span className="font-mono text-foreground/85">{verifyRecordName}</span>
                  </p>
                  <p className="mt-1 break-all text-[11px] text-muted-foreground">
                    记录值 <span className="font-mono text-foreground/85">{verifyRecordValue || "重新添加域名后生成"}</span>
                  </p>
                </div>
              </div>
            )}

            {isActive && (
              <div className="flex items-start gap-2 rounded-lg border border-success/25 bg-success/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                <span>
                  自定义域名已生效。访问该域名时会自动路由到本隧道；如果同时访问{" "}
                  <span className="font-mono text-foreground/80">{subdomain.subdomain}.{publicConfig.tunnelDomain}</span>{" "}
                  也仍然可用。
                </span>
              </div>
            )}

            {subdomain.dnsError && !isActive && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[12px] leading-relaxed",
                  subdomain.customDomainStatus === "failed"
                    ? "border-destructive/25 bg-destructive/[0.06] text-muted-foreground"
                    : "border-warning/25 bg-warning/[0.06] text-muted-foreground",
                )}
              >
                <CircleAlert
                  className={cn(
                    "mt-0.5 size-3.5 shrink-0",
                    subdomain.customDomainStatus === "failed" ? "text-destructive" : "text-warning",
                  )}
                />
                <span>{subdomain.dnsError}</span>
              </div>
            )}
          </>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground"
          >
            <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </section>
  );
}
