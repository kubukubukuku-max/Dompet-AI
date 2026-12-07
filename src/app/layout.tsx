import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PinLockGuard } from "@/components/PinLockGuard";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Dompet AI — Asisten Keuangan Pribadi",
  description:
    "Catat pengeluaran, pemasukan, struk belanja, voice note, anggaran, dan hutang piutang semudah chat WhatsApp.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Dompet AI",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#008069" },
    { media: "(prefers-color-scheme: dark)", color: "#1f2c33" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#efeae2] dark:bg-[#0b141a] text-[#111b21] dark:text-[#e9edef] selection:bg-[#00a884]/25">
        <PwaRegistrar />
        <PinLockGuard>{children}</PinLockGuard>
      </body>
    </html>
  );
}
