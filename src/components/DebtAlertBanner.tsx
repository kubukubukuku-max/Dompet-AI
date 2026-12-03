"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import type { DebtRecord } from "@/lib/supabase";

interface DebtAlertBannerProps {
  debts: DebtRecord[];
  onSettleDebt: (debtId: string) => Promise<void>;
}

export function DebtAlertBanner({
  debts,
  onSettleDebt,
}: DebtAlertBannerProps) {
  const [expanded, setExpanded] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);

  if (debts.length === 0) return null;

  const totalNominal = debts.reduce((sum, d) => sum + Number(d.amount), 0);
  const payableCount = debts.filter((d) => d.debt_type === "payable").length;
  const receivableCount = debts.filter(
    (d) => d.debt_type === "receivable"
  ).length;

  const handleSettle = async (id?: string) => {
    if (!id) return;
    setSettlingId(id);
    try {
      await onSettleDebt(id);
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="sticky top-[56px] sm:top-[60px] z-20 bg-amber-50/95 dark:bg-[#2a2417]/95 border-b border-amber-200/80 dark:border-amber-700/40 backdrop-blur-sm">
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
            <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-100 truncate">
              <span className="font-semibold">{debts.length} catatan belum lunas</span>
              {" "}
              <span className="text-amber-700 dark:text-amber-300/90">
                ({payableCount > 0 ? `${payableCount} hutang` : ""}
                {payableCount > 0 && receivableCount > 0 ? ", " : ""}
                {receivableCount > 0 ? `${receivableCount} piutang` : ""}) • Total{" "}
                {formatRupiah(totalNominal)}
              </span>
            </p>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 flex-shrink-0">
            {expanded ? "Tutup" : "Kelola"}
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {expanded && (
          <div className="mt-2.5 pt-2 border-t border-amber-200/70 dark:border-amber-700/40 space-y-2 max-h-56 overflow-y-auto">
            {debts.map((debt) => (
              <div
                key={debt.id}
                className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#1f2c33]/80 rounded-lg px-2.5 py-2 text-xs border border-amber-200/60 dark:border-amber-800/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        debt.debt_type === "payable"
                          ? "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                          : "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"
                      }`}
                    >
                      {debt.debt_type === "payable" ? "Hutang" : "Piutang"}
                    </span>
                    <span className="font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                      {debt.person_name}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#667781] dark:text-[#8696a0] mt-0.5 truncate">
                    {formatRupiah(Number(debt.amount))}
                    {debt.due_date
                      ? ` • Jatuh tempo ${formatDateID(debt.due_date)}`
                      : ""}
                    {debt.description ? ` • ${debt.description}` : ""}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={settlingId === debt.id}
                  onClick={() => handleSettle(debt.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#008069] hover:bg-[#017561] text-white text-[11px] font-medium flex-shrink-0 disabled:opacity-50 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {settlingId === debt.id ? "..." : "Lunas"}
                </button>
              </div>
            ))}

            <div className="flex justify-end pt-1">
              <Link
                href="/laporan#debts"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:underline"
              >
                Lihat semua di halaman Laporan
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
