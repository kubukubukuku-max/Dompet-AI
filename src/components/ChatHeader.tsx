"use client";

import Link from "next/link";
import { BarChart3, Wallet, WifiOff } from "lucide-react";
import { formatRupiah } from "@/lib/format";

interface ChatHeaderProps {
  monthlyBalance: number;
  loadingBalance?: boolean;
  isOffline?: boolean;
  syncingQueue?: boolean;
  pendingCount?: number;
}

export function ChatHeader({
  monthlyBalance,
  loadingBalance = false,
  isOffline = false,
  syncingQueue = false,
  pendingCount = 0,
}: ChatHeaderProps) {
  const statusText = isOffline
    ? pendingCount > 0
      ? `Offline • ${pendingCount} pesan menunggu sinyal`
      : "Mode Offline • Catatan disimpan di antrean"
    : syncingQueue
      ? `Menyinkronkan ${pendingCount} catatan...`
      : "Online • Asisten Keuangan Cepat";

  return (
    <header className="sticky top-0 z-30 bg-[#008069] dark:bg-[#1f2c33] text-white shadow-sm">
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex-shrink-0 w-10 h-10 rounded-full bg-white/15 flex items-center justify-center border border-white/20">
            <Wallet className="w-5 h-5 text-white" />
            <span
              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[#008069] dark:ring-[#1f2c33] ${
                isOffline ? "bg-amber-400" : "bg-[#25d366]"
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-semibold text-base leading-tight truncate">
                Dompet AI
              </h1>
              {isOffline && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[10px] font-medium">
                  <WifiOff className="w-2.5 h-2.5" />
                  Offline
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-emerald-100/90 dark:text-[#8696a0] truncate">
              {statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <div className="text-right hidden xs:block sm:block">
            <p className="text-[10px] uppercase tracking-wide text-emerald-100/80 dark:text-[#8696a0]">
              Saldo Bulan Ini
            </p>
            <p
              className={`text-xs sm:text-sm font-semibold tabular-nums ${
                monthlyBalance < 0 ? "text-rose-200" : "text-white"
              }`}
            >
              {loadingBalance ? "..." : formatRupiah(monthlyBalance)}
            </p>
          </div>

          <Link
            href="/laporan"
            prefetch={true}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 active:bg-white/30 transition-colors text-xs font-medium backdrop-blur-xs border border-white/15"
            title="Buka Laporan & Anggaran"
          >
            <BarChart3 className="w-4 h-4" />
            <span>Laporan</span>
          </Link>
        </div>
      </div>

      {/* Compact balance bar on very small screens */}
      <div className="sm:hidden bg-black/10 px-3 py-1 flex items-center justify-between text-[11px]">
        <span className="text-emerald-100/85">Saldo Bulan Ini</span>
        <span className="font-semibold tabular-nums">
          {loadingBalance ? "..." : formatRupiah(monthlyBalance)}
        </span>
      </div>
    </header>
  );
}
