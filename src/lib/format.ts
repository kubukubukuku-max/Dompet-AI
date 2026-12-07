export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortTime(isoString?: string): string {
  if (!isoString) {
    return new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateID(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const date = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getMonthBounds(year: number, monthIndex: number): {
  start: string;
  end: string;
} {
  const start = new Date(year, monthIndex, 1).toISOString().slice(0, 10);
  const end = new Date(year, monthIndex + 1, 0).toISOString().slice(0, 10);
  return { start, end };
}

export function getMonthYearString(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

export const STANDARD_CATEGORIES = [
  "Makanan & Minuman",
  "Olahraga & Kebugaran",
  "Transportasi",
  "Belanja & Kebutuhan",
  "Tagihan & Utilitas",
  "Kesehatan",
  "Pendidikan",
  "Hiburan & Hobi",
  "Keluarga & Sosial",
  "Perawatan Diri",
  "Tabungan & Investasi",
  "Gaji",
  "Bonus & Usaha",
  "Lainnya",
] as const;

export const MIN_REPORT_YEAR = 2026;

export function getReportYearOptions(activeYear: number): number[] {
  const maxYear = Math.max(MIN_REPORT_YEAR, activeYear) + 1;
  const years: number[] = [];
  for (let y = MIN_REPORT_YEAR; y <= maxYear; y++) {
    years.push(y);
  }
  return years;
}
