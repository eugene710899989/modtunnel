export interface Env {
  DB: D1Database;
  ROOT_DOMAIN?: string;
  TUNNEL_DOMAIN?: string;
  RELAY_URL?: string;
  CUSTOM_DOMAIN_TARGET?: string;
  WEB_ORIGIN?: string;
  DEMO_MODE?: string;
  EDGE_INGRESS_ORIGIN?: string;
  CLOUDFLARE_ZONE_ID?: string;
  INTERNAL_SECRET?: string;
  CLOUDFLARE_API_TOKEN?: string;
}

export interface AppConfig {
  rootDomain: string;
  tunnelDomain: string;
  relayUrl: string;
  customDomainTarget: string;
  webOrigin: string;
  demoMode: boolean;
  cooldownHours: number;
  ingressOrigin: string;
  cfZoneId: string;
  internalSecret: string;
  cfApiToken: string;
}

export function getConfig(env: Env): AppConfig {
  const rootDomain = (env.ROOT_DOMAIN || "moddev.net").trim().toLowerCase();
  const tunnelDomain = (env.TUNNEL_DOMAIN || `tunnel.${rootDomain}`).trim().toLowerCase();
  const cooldownHours = 12;
  return {
    rootDomain,
    tunnelDomain,
    relayUrl: env.RELAY_URL || `wss://relay.${rootDomain}/ws`,
    customDomainTarget: env.CUSTOM_DOMAIN_TARGET || `customers.${tunnelDomain}`,
    webOrigin: env.WEB_ORIGIN || "*",
    demoMode: env.DEMO_MODE === "true",
    cooldownHours,
    ingressOrigin: (env.EDGE_INGRESS_ORIGIN || "").replace(/\/+$/, ""),
    cfZoneId: env.CLOUDFLARE_ZONE_ID || "",
    internalSecret: env.INTERNAL_SECRET || "",
    cfApiToken: env.CLOUDFLARE_API_TOKEN || "",
  };
}
