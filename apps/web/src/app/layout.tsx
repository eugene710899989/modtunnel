import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/shared/theme-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ModTunnel — 把本地端口安全地暴露到公网",
    template: "%s · ModTunnel",
  },
  description:
    "ModTunnel 是为开发者打造的公网隧道与流量转发平台：一行命令把 localhost 暴露为独立子域名，支持 HTTP / WebSocket / TCP，免费试用，按真实用量计费，预算硬上限不产生意外账单。",
  keywords: ["tunnel", "ngrok alternative", "内网穿透", "端口转发", "HTTPS", "自定义域名", "moddev.net"],
  metadataBase: new URL("https://tunnel.moddev.net"),
  openGraph: {
    title: "ModTunnel — 公网隧道 / 流量转发按量计费平台",
    description: "一行命令，把本地端口变成公网子域名。HTTP / WS / TCP，免费试用，按量计费。",
    type: "website",
    siteName: "ModTunnel",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#070809" },
    { media: "(prefers-color-scheme: light)", color: "#fafbfc" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ThemeProvider>
          {children}
          <Toaster
            position="bottom-right"
            closeButton
            toastOptions={{
              classNames: {
                toast:
                  "!bg-popover !border-border !text-popover-foreground !rounded-xl !shadow-2xl !shadow-black/30 !font-sans !text-[13px]",
                description: "!text-muted-foreground",
                actionButton: "!bg-primary !text-primary-foreground",
                cancelButton: "!bg-secondary !text-secondary-foreground",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
