export const publicConfig = {
  apiKey: process.env.NEXT_PUBLIC_DEMO_API_KEY || "mt_demo_7f3a9c2e1b6d4a8f9c0e2d5b7a1f3c6e",
  rootDomain: (process.env.NEXT_PUBLIC_ROOT_DOMAIN || "moddev.net").toLowerCase(),
  tunnelDomain: (process.env.NEXT_PUBLIC_TUNNEL_DOMAIN || "tunnel.moddev.net").toLowerCase(),
  relayUrl: process.env.NEXT_PUBLIC_RELAY_URL || "wss://relay.moddev.net/ws",
  edgeBase: "/edge",
};

export const siteLinks = {
  docs: "/docs",
  pricing: "/#pricing",
  github: "https://github.com/modtunnel/modtunnel",
  status: "#status",
  mainSite: `https://${publicConfig.rootDomain}`,
};
