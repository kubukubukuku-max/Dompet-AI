"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  Users,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import {
  formatDateID,
  formatRupiah,
  getMonthBounds,
  getMonthYearString,
  getReportYearOptions,
  MIN_REPORT_YEAR,
  STANDARD_CATEGORIES,
} from "@/lib/format";
import {
  supabase,
  TABLES,
  type BudgetRecord,
  type DebtRecord,
  type TransactionRecord,
} from "@/lib/supabase";

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

interface CachedReportSnapshot {
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  debts: DebtRecord[];
}

function getReportCacheKey(monthYear: string): string {
  return `dompet_ai_report_cache_v1_${monthYear}`;
}

function loadReportCache(monthYear: string): CachedReportSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getReportCacheKey(monthYear));
    return raw ? (JSON.parse(raw) as CachedReportSnapshot) : null;
  } catch {
    return null;
  }
}

function saveReportCache(monthYear: string, snapshot: CachedReportSnapshot) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getReportCacheKey(monthYear),
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export default function LaporanPage() {
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Budget form state
  const [budgetCategory, setBudgetCategory] = useState("");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  // Transaction filter & inline edit state
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [savingTx, setSavingTx] = useState(false);

  const loadData = useCallback(async () => {
    if (selectedMonth === null || selectedYear === null) return;
    setLoading(true);
    setErrorMsg(null);
    const { start, end } = getMonthBounds(selectedYear, selectedMonth);
    const monthYear = getMonthYearString(selectedYear, selectedMonth);

    try {
      const [txRes, budgetRes, debtRes] = await Promise.all([
        supabase
          .from(TABLES.TRANSACTIONS)
          .select("*")
          .gte("transaction_date", start)
          .lte("transaction_date", end)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from(TABLES.BUDGETS)
          .select("*")
          .eq("month_year", monthYear)
          .order("category", { ascending: true }),
        supabase
          .from(TABLES.DEBTS)
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      if (txRes.error) throw txRes.error;
      if (budgetRes.error) throw budgetRes.error;
      if (debtRes.error) throw debtRes.error;

      const nextTxs = (txRes.data ?? []) as TransactionRecord[];
      const nextBudgets = (budgetRes.data ?? []) as BudgetRecord[];
      const nextDebts = (debtRes.data ?? []) as DebtRecord[];

      setTransactions(nextTxs);
      setBudgets(nextBudgets);
      setDebts(nextDebts);
      saveReportCache(monthYear, {
        transactions: nextTxs,
        budgets: nextBudgets,
        debts: nextDebts,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat data laporan."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    queueMicrotask(() => {
      setIsOffline(typeof navigator !== "undefined" && !navigator.onLine);
    });
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const nowLocal = new Date();
    const targetMonth = selectedMonth ?? nowLocal.getMonth();
    const targetYear = Math.max(
      MIN_REPORT_YEAR,
      selectedYear ?? nowLocal.getFullYear()
    );
    const { start, end } = getMonthBounds(targetYear, targetMonth);
    const monthYear = getMonthYearString(targetYear, targetMonth);

    async function fetchMonthData() {
      const cached = loadReportCache(monthYear);
      if (cached && active) {
        if (selectedMonth === null) setSelectedMonth(targetMonth);
        if (selectedYear === null) setSelectedYear(targetYear);
        setTransactions(cached.transactions);
        setBudgets(cached.budgets);
        setDebts(cached.debts);
        setLoading(false);
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (active) {
          if (selectedMonth === null) setSelectedMonth(targetMonth);
          if (selectedYear === null) setSelectedYear(targetYear);
          setLoading(false);
        }
        return;
      }

      try {
        const [txRes, budgetRes, debtRes] = await Promise.all([
          supabase
            .from(TABLES.TRANSACTIONS)
            .select("*")
            .gte("transaction_date", start)
            .lte("transaction_date", end)
            .order("transaction_date", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase
            .from(TABLES.BUDGETS)
            .select("*")
            .eq("month_year", monthYear)
            .order("category", { ascending: true }),
          supabase
            .from(TABLES.DEBTS)
            .select("*")
            .order("created_at", { ascending: false }),
        ]);

        if (!active) return;
        if (selectedMonth === null) setSelectedMonth(targetMonth);
        if (selectedYear === null) setSelectedYear(targetYear);
        if (txRes.error) throw txRes.error;
        if (budgetRes.error) throw budgetRes.error;
        if (debtRes.error) throw debtRes.error;

        const nextTxs = (txRes.data ?? []) as TransactionRecord[];
        const nextBudgets = (budgetRes.data ?? []) as BudgetRecord[];
        const nextDebts = (debtRes.data ?? []) as DebtRecord[];

        setTransactions(nextTxs);
        setBudgets(nextBudgets);
        setDebts(nextDebts);
        setErrorMsg(null);
        saveReportCache(monthYear, {
          transactions: nextTxs,
          budgets: nextBudgets,
          debts: nextDebts,
        });
      } catch (err) {
        if (!active) return;
        if (!cached) {
          setErrorMsg(
            err instanceof Error ? err.message : "Gagal memuat data laporan."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchMonthData();
    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear]);

  // KPI calculations
  const totalIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.type === "income")
        .reduce((sum, t) => sum + Number(t.amount), 0),
    [transactions]
  );

  const totalExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.type === "expense")
        .reduce((sum, t) => sum + Number(t.amount), 0),
    [transactions]
  );

  const netBalance = totalIncome - totalExpense;

  const unpaidDebts = useMemo(
    () => debts.filter((d) => d.status === "unpaid"),
    [debts]
  );
  const paidDebts = useMemo(
    () => debts.filter((d) => d.status === "paid"),
    [debts]
  );

  const totalActiveDebt = useMemo(
    () => unpaidDebts.reduce((sum, d) => sum + Number(d.amount), 0),
    [unpaidDebts]
  );

  // Expense per category map for Budgets progress bars
  const spentByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of transactions) {
      if (tx.type !== "expense") continue;
      const key = tx.category.trim().toLowerCase();
      map[key] = (map[key] ?? 0) + Number(tx.amount);
    }
    return map;
  }, [transactions]);

  // Unique categories for transaction filter
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => set.add(t.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((t) => {
      if (categoryFilter !== "ALL" && t.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [transactions, categoryFilter, searchQuery]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = budgetCategory.trim();
    const limit = Number(budgetLimit);
    if (!cat || !Number.isFinite(limit) || limit <= 0) return;

    setSavingBudget(true);
    try {
      const monthYear = getMonthYearString(currentYear, currentMonth);
      const nowIso = new Date().toISOString();
      const existing = budgets.find(
        (b) => b.category.toLowerCase() === cat.toLowerCase()
      );
      if (existing?.id) {
        const { error } = await supabase
          .from(TABLES.BUDGETS)
          .update({ limit_amount: limit, updated_at: nowIso })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(TABLES.BUDGETS).insert({
          month_year: monthYear,
          category: cat,
          limit_amount: limit,
          updated_at: nowIso,
        });
        if (error) throw error;
      }

      setBudgetCategory("");
      setBudgetLimit("");
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan anggaran."
      );
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (id?: string) => {
    if (!id) return;
    const { error } = await supabase.from(TABLES.BUDGETS).delete().eq("id", id);
    if (error) {
      setErrorMsg(`Gagal menghapus anggaran: ${error.message}`);
      return;
    }
    await loadData();
  };

  const handleMarkDebtPaid = async (id?: string) => {
    if (!id) return;
    const { error } = await supabase
      .from(TABLES.DEBTS)
      .update({ status: "paid", settled_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      setErrorMsg(`Gagal menandai lunas: ${error.message}`);
      return;
    }
    await loadData();
  };

  const handleSaveTxEdit = async () => {
    if (!editingTx?.id) return;
    const amount = Number(editingTx.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;

    setSavingTx(true);
    try {
      const { error } = await supabase
        .from(TABLES.TRANSACTIONS)
        .update({
          amount,
          category: editingTx.category.trim() || "Lainnya",
          description: editingTx.description.trim(),
          transaction_date: editingTx.transaction_date,
        })
        .eq("id", editingTx.id);
      if (error) throw error;
      setEditingTx(null);
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memperbarui transaksi."
      );
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (id?: string) => {
    if (!id) return;
    const { error } = await supabase
      .from(TABLES.TRANSACTIONS)
      .delete()
      .eq("id", id);
    if (error) {
      setErrorMsg(`Gagal menghapus transaksi: ${error.message}`);
      return;
    }
    await loadData();
  };

  const currentYear = Math.max(MIN_REPORT_YEAR, selectedYear ?? MIN_REPORT_YEAR);
  const currentMonth = selectedMonth ?? 11;
  const yearOptions = getReportYearOptions(currentYear);

  return (
    <div className="min-h-dvh bg-[#f4f6f8] dark:bg-[#0b141a] text-[#111b21] dark:text-[#e9edef]">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#008069] dark:bg-[#1f2c33] text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              prefetch={true}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 transition-colors text-xs font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Chat</span>
            </Link>
            <div>
              <h1 className="font-semibold text-base sm:text-lg leading-tight">
                Laporan & Anggaran
              </h1>
              <p className="text-[11px] text-emerald-100/85 dark:text-[#8696a0]">
                Ringkasan keuangan pribadi terpadu
              </p>
            </div>
          </div>

          {/* Month & Year Filter */}
          <div className="flex items-center gap-2 bg-white/15 rounded-xl px-2.5 py-1.5 border border-white/15">
            <Calendar className="w-4 h-4 text-emerald-100" />
            <select
              aria-label="Pilih Bulan"
              value={currentMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-medium outline-none cursor-pointer [&>option]:text-[#111b21]"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="Pilih Tahun"
              value={currentYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-medium outline-none cursor-pointer [&>option]:text-[#111b21]"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-6">
        <datalist id="dompet-standard-categories">
          {STANDARD_CATEGORIES.map((cat) => (
            <option key={cat} value={cat} />
          ))}
        </datalist>

        {isOffline && (
          <div className="rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/50 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="w-4 h-4 flex-shrink-0" />
            <span>
              Mode Offline — menampilkan data laporan terakhir yang tersimpan di
              perangkat ini.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/50 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-[#667781] dark:text-[#8696a0] gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Memuat laporan keuangan...</span>
          </div>
        ) : (
          <>
            {/* 4 KPI Cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between text-xs text-[#667781] dark:text-[#8696a0]">
                  <span>Total Pemasukan</span>
                  <span className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                    <ArrowDownLeft className="w-4 h-4" />
                  </span>
                </div>
                <p className="mt-2 text-lg sm:text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatRupiah(totalIncome)}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between text-xs text-[#667781] dark:text-[#8696a0]">
                  <span>Total Pengeluaran</span>
                  <span className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                </div>
                <p className="mt-2 text-lg sm:text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatRupiah(totalExpense)}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between text-xs text-[#667781] dark:text-[#8696a0]">
                  <span>Sisa Saldo Bersih</span>
                  <span className="p-1.5 rounded-lg bg-teal-100 dark:bg-teal-900/40 text-[#008069] dark:text-[#00a884]">
                    <Wallet className="w-4 h-4" />
                  </span>
                </div>
                <p
                  className={`mt-2 text-lg sm:text-xl font-bold tabular-nums ${
                    netBalance < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-[#111b21] dark:text-[#e9edef]"
                  }`}
                >
                  {formatRupiah(netBalance)}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between text-xs text-[#667781] dark:text-[#8696a0]">
                  <span>Total Hutang Aktif</span>
                  <span className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                    <Users className="w-4 h-4" />
                  </span>
                </div>
                <p className="mt-2 text-lg sm:text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {formatRupiah(totalActiveDebt)}
                </p>
                <p className="text-[11px] text-[#667781] dark:text-[#8696a0] mt-0.5">
                  {unpaidDebts.length} catatan belum lunas
                </p>
              </div>
            </section>

            {/* Budgets & Debts 2-column grid on desktop */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Monthly Budgets Section */}
              <section className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4">
                <div className="flex items-center gap-2">
                  <Target className="w-5 h-5 text-[#008069] dark:text-[#00a884]" />
                  <h2 className="font-semibold text-base">
                    Perencanaan Anggaran Bulanan
                  </h2>
                </div>

                {/* Add / Update Budget Form */}
                <form
                  onSubmit={handleSaveBudget}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    list="dompet-standard-categories"
                    placeholder="Pilih/ketik kategori (mis: Olahraga & Kebugaran)"
                    value={budgetCategory}
                    onChange={(e) => setBudgetCategory(e.target.value)}
                    required
                    className="flex-1 px-3 py-2 rounded-xl text-xs bg-[#f4f6f8] dark:bg-[#2a3942] border border-black/8 dark:border-white/10 outline-none focus:border-[#008069]"
                  />
                  <input
                    type="number"
                    placeholder="Batas (Rp)"
                    value={budgetLimit}
                    onChange={(e) => setBudgetLimit(e.target.value)}
                    required
                    min={1}
                    className="sm:w-36 px-3 py-2 rounded-xl text-xs bg-[#f4f6f8] dark:bg-[#2a3942] border border-black/8 dark:border-white/10 outline-none focus:border-[#008069]"
                  />
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-[#008069] hover:bg-[#017561] text-white text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Simpan</span>
                  </button>
                </form>

                {budgets.length === 0 ? (
                  <p className="text-xs text-[#667781] dark:text-[#8696a0] py-4 text-center">
                    Belum ada anggaran kategori. Tambahkan di atas atau lewat
                    chat!
                  </p>
                ) : (
                  <div className="space-y-3">
                    {budgets.map((b) => {
                      const spent =
                        spentByCategory[b.category.trim().toLowerCase()] ?? 0;
                      const limit = Number(b.limit_amount) || 1;
                      const pct = Math.round((spent / limit) * 100);
                      const barWidth = Math.min(pct, 100);
                      const barColor =
                        pct > 100
                          ? "bg-rose-500"
                          : pct > 80
                            ? "bg-amber-500"
                            : "bg-[#00a884]";

                      return (
                        <div
                          key={b.id ?? b.category}
                          className="p-3 rounded-xl bg-[#f7f8fa] dark:bg-[#111b21]/50 border border-black/5 dark:border-white/5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold">{b.category}</span>
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums text-[#54656f] dark:text-[#aebac1]">
                                {formatRupiah(spent)} / {formatRupiah(limit)} (
                                {pct}%)
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleDeleteBudget(b.id)}
                                className="text-[#8696a0] hover:text-rose-500 transition-colors"
                                title="Hapus anggaran"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 h-2 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Debts Management Section */}
              <section
                id="debts"
                className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    <h2 className="font-semibold text-base">
                      Manajemen Hutang & Piutang
                    </h2>
                  </div>
                  <span className="text-xs text-[#667781] dark:text-[#8696a0]">
                    {unpaidDebts.length} aktif
                  </span>
                </div>

                {unpaidDebts.length === 0 ? (
                  <p className="text-xs text-[#667781] dark:text-[#8696a0] py-4 text-center">
                    Tidak ada hutang atau piutang aktif. Keuangan aman!
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {unpaidDebts.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50/70 dark:bg-[#2a2417]/60 border border-amber-200/70 dark:border-amber-800/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                d.debt_type === "payable"
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300"
                                  : "bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300"
                              }`}
                            >
                              {d.debt_type === "payable" ? "Hutang" : "Piutang"}
                            </span>
                            <span className="font-semibold text-xs sm:text-sm truncate">
                              {d.person_name}
                            </span>
                          </div>
                          <p className="text-xs font-bold tabular-nums mt-1">
                            {formatRupiah(Number(d.amount))}
                          </p>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
                            {d.due_date
                              ? `Jatuh tempo ${formatDateID(d.due_date)}`
                              : "Tanpa jatuh tempo"}
                            {d.description ? ` • ${d.description}` : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleMarkDebtPaid(d.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#008069] hover:bg-[#017561] text-white text-xs font-medium flex-shrink-0 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tandai Lunas</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {paidDebts.length > 0 && (
                  <div className="pt-2 border-t border-black/5 dark:border-white/10">
                    <p className="text-xs font-medium text-[#667781] dark:text-[#8696a0] mb-2">
                      Riwayat Lunas ({paidDebts.length})
                    </p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {paidDebts.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[#f7f8fa] dark:bg-[#111b21]/40 text-[#667781] dark:text-[#8696a0]"
                        >
                          <span className="truncate">
                            {d.debt_type === "payable" ? "Hutang" : "Piutang"} •{" "}
                            {d.person_name}
                          </span>
                          <span className="tabular-nums line-through">
                            {formatRupiah(Number(d.amount))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* All Transactions Section */}
            <section className="bg-white dark:bg-[#1f2c33] rounded-2xl p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-semibold text-base">
                  Rincian Transaksi ({MONTH_NAMES[currentMonth]} {currentYear})
                </h2>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-[#667781] absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Cari deskripsi atau kategori..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full sm:w-56 pl-9 pr-3 py-2 rounded-xl text-xs bg-[#f4f6f8] dark:bg-[#2a3942] border border-black/8 dark:border-white/10 outline-none focus:border-[#008069]"
                    />
                  </div>

                  <select
                    aria-label="Filter Kategori"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl text-xs bg-[#f4f6f8] dark:bg-[#2a3942] border border-black/8 dark:border-white/10 outline-none whitespace-nowrap"
                  >
                    <option value="ALL">Semua Kategori</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredTransactions.length === 0 ? (
                <p className="text-xs text-[#667781] dark:text-[#8696a0] py-8 text-center">
                  Belum ada transaksi yang sesuai untuk bulan ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-black/8 dark:border-white/10 text-[11px] uppercase tracking-wide text-[#667781] dark:text-[#8696a0]">
                        <th className="py-2.5 pr-3">Tanggal</th>
                        <th className="py-2.5 pr-3">Kategori</th>
                        <th className="py-2.5 pr-3">Keterangan</th>
                        <th className="py-2.5 pr-3 text-right">Nominal</th>
                        <th className="py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/5">
                      {filteredTransactions.map((tx) => {
                        const isEditing = editingTx?.id === tx.id;
                        if (isEditing && editingTx) {
                          return (
                            <tr key={tx.id} className="bg-[#f7f8fa] dark:bg-[#111b21]/50">
                              <td className="py-2 pr-2">
                                <input
                                  type="date"
                                  value={editingTx.transaction_date}
                                  onChange={(e) =>
                                    setEditingTx({
                                      ...editingTx,
                                      transaction_date: e.target.value,
                                    })
                                  }
                                  className="px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="text"
                                  list="dompet-standard-categories"
                                  value={editingTx.category}
                                  onChange={(e) =>
                                    setEditingTx({
                                      ...editingTx,
                                      category: e.target.value,
                                    })
                                  }
                                  className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="text"
                                  value={editingTx.description}
                                  onChange={(e) =>
                                    setEditingTx({
                                      ...editingTx,
                                      description: e.target.value,
                                    })
                                  }
                                  className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                                />
                              </td>
                              <td className="py-2 pr-2 text-right">
                                <input
                                  type="number"
                                  value={editingTx.amount}
                                  onChange={(e) =>
                                    setEditingTx({
                                      ...editingTx,
                                      amount: Number(e.target.value),
                                    })
                                  }
                                  className="w-28 px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs text-right"
                                />
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  disabled={savingTx}
                                  onClick={() => void handleSaveTxEdit()}
                                  className="p-1.5 rounded-md bg-[#008069] text-white mr-1"
                                  title="Simpan"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTx(null)}
                                  className="p-1.5 rounded-md border border-black/15 dark:border-white/15"
                                  title="Batal"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr
                            key={tx.id}
                            className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                          >
                            <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-[#667781] dark:text-[#8696a0]">
                              {formatDateID(tx.transaction_date)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#f0f2f5] dark:bg-[#2a3942]">
                                {tx.category}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 max-w-xs truncate">
                              {tx.description || "-"}
                            </td>
                            <td
                              className={`py-2.5 pr-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                                tx.type === "income"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {tx.type === "income" ? "+" : "-"}
                              {formatRupiah(Number(tx.amount))}
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setEditingTx(tx)}
                                className="p-1.5 rounded-md text-[#667781] hover:text-[#008069] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                                title="Edit transaksi"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteTx(tx.id)}
                                className="p-1.5 rounded-md text-[#667781] hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                                title="Hapus transaksi"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
