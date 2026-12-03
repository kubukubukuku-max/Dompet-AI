"use client";

import { useCallback, useEffect, useState } from "react";
import { Delete, Lock, ShieldCheck } from "lucide-react";

const UNLOCK_STORAGE_KEY = "dompet_ai_unlocked_v1";
const EXPECTED_PIN = process.env.NEXT_PUBLIC_APP_PIN || "1234";

export function PinLockGuard({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = window.localStorage.getItem(UNLOCK_STORAGE_KEY) === "true";
      setUnlocked(saved);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDigit = useCallback(
    (digit: string) => {
      if (pin.length >= 4) return;
      const next = pin + digit;
      setPin(next);
      setError(null);

      if (next.length === 4) {
        if (next === EXPECTED_PIN) {
          window.localStorage.setItem(UNLOCK_STORAGE_KEY, "true");
          setUnlocked(true);
        } else {
          setError("PIN salah, silakan coba lagi.");
          setTimeout(() => {
            setPin("");
          }, 350);
        }
      }
    },
    [pin]
  );

  const handleBackspace = useCallback(() => {
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  }, []);

  useEffect(() => {
    if (!ready || unlocked) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        handleBackspace();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, unlocked, handleDigit, handleBackspace]);

  if (!ready) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#efeae2] dark:bg-[#0b141a]">
        <div className="w-10 h-10 rounded-full border-2 border-[#008069] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (unlocked) {
    return <>{children}</>;
  }

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[#efeae2] dark:bg-[#0b141a] px-4 py-8">
      <div className="w-full max-w-xs bg-white dark:bg-[#1f2c33] rounded-3xl p-6 shadow-md border border-black/5 dark:border-white/10 text-center space-y-5">
        <div className="w-14 h-14 rounded-full bg-[#008069]/10 dark:bg-[#00a884]/15 text-[#008069] dark:text-[#00a884] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>

        <div>
          <h1 className="font-semibold text-lg text-[#111b21] dark:text-[#e9edef]">
            Dompet AI Terkunci
          </h1>
          <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">
            Masukkan 4-digit PIN untuk membuka catatan keuanganmu
          </p>
        </div>

        {/* PIN dots */}
        <div className="flex items-center justify-center gap-3.5 py-1">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all ${
                  error
                    ? "bg-rose-500 scale-110"
                    : filled
                      ? "bg-[#008069] dark:bg-[#00a884] scale-110"
                      : "bg-black/15 dark:bg-white/20"
                }`}
              />
            );
          })}
        </div>

        {error ? (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        ) : (
          <p className="text-[11px] text-[#667781] dark:text-[#8696a0] flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#008069] dark:text-[#00a884]" />
            <span>Tersimpan aman di perangkat ini</span>
          </p>
        )}

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {digits.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-12 rounded-2xl bg-[#f4f6f8] dark:bg-[#2a3942] hover:bg-[#d9fdd3] dark:hover:bg-[#005c4b] active:scale-95 text-base font-semibold transition-all"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => handleDigit("0")}
            className="h-12 rounded-2xl bg-[#f4f6f8] dark:bg-[#2a3942] hover:bg-[#d9fdd3] dark:hover:bg-[#005c4b] active:scale-95 text-base font-semibold transition-all"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Hapus digit"
            className="h-12 rounded-2xl bg-[#f4f6f8] dark:bg-[#2a3942] hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95 flex items-center justify-center text-[#54656f] dark:text-[#aebac1] transition-all"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
