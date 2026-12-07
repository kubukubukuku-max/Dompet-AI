"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Sparkles, WifiOff } from "lucide-react";
import { ChatHeader } from "@/components/ChatHeader";
import { ChatInputBar } from "@/components/ChatInputBar";
import { DebtAlertBanner } from "@/components/DebtAlertBanner";
import {
  MessageBubble,
  type AttachedEntity,
  type ChatMessageItem,
} from "@/components/MessageBubble";
import type { MediaInput } from "@/lib/gemini";
import { formatDateID, formatRupiah, getMonthBounds } from "@/lib/format";
import { supabase, TABLES, type DebtRecord } from "@/lib/supabase";

const ENTITY_STORAGE_KEY = "dompet_ai_message_entities_v1";
const CHAT_CACHE_KEY = "dompet_ai_chat_cache_v1";
const OFFLINE_QUEUE_KEY = "dompet_ai_offline_queue_v1";

const QUICK_PROMPTS = [
  "Makan siang 35rb",
  "Main futsal 50rb",
  "Gaji masuk 8jt",
  "Set budget makan 1.5jt",
];

interface CachedChatSnapshot {
  messages: ChatMessageItem[];
  monthlyBalance: number;
  unpaidDebts: DebtRecord[];
}

interface OfflineQueueItem {
  queueId: string;
  text: string;
  createdAt: string;
}

function loadSavedEntityMap(): Record<string, AttachedEntity> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ENTITY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, AttachedEntity>) : {};
  } catch {
    return {};
  }
}

function saveEntityToMap(messageId: string, entity: AttachedEntity) {
  if (typeof window === "undefined" || !messageId) return;
  try {
    const current = loadSavedEntityMap();
    current[messageId] = entity;
    window.localStorage.setItem(ENTITY_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

function removeEntityFromMap(messageId: string) {
  if (typeof window === "undefined" || !messageId) return;
  try {
    const current = loadSavedEntityMap();
    delete current[messageId];
    window.localStorage.setItem(ENTITY_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
}

function loadChatCache(): CachedChatSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedChatSnapshot) : null;
  } catch {
    return null;
  }
}

function saveChatCache(snapshot: CachedChatSnapshot) {
  if (typeof window === "undefined") return;
  try {
    const cleanMessages = snapshot.messages
      .filter((m) => !m.isProactive && !m.pendingSync)
      .slice(-80);
    window.localStorage.setItem(
      CHAT_CACHE_KEY,
      JSON.stringify({
        messages: cleanMessages,
        monthlyBalance: snapshot.monthlyBalance,
        unpaidDebts: snapshot.unpaidDebts,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function loadOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: OfflineQueueItem[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export default function HomePage() {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [unpaidDebts, setUnpaidDebts] = useState<DebtRecord[]>([]);
  const [monthlyBalance, setMonthlyBalance] = useState<number>(0);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [syncingQueue, setSyncingQueue] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const localSeqRef = useRef<number>(0);
  const flushingRef = useRef<boolean>(false);

  const nextLocalId = (prefix: string) => {
    localSeqRef.current += 1;
    return `${prefix}-${localSeqRef.current}`;
  };

  const refreshFinancialSummary = useCallback(async () => {
    const now = new Date();
    const { start, end } = getMonthBounds(now.getFullYear(), now.getMonth());

    const [txRes, debtRes] = await Promise.all([
      supabase
        .from(TABLES.TRANSACTIONS)
        .select("type, amount")
        .gte("transaction_date", start)
        .lte("transaction_date", end),
      supabase
        .from(TABLES.DEBTS)
        .select("*")
        .eq("status", "unpaid")
        .order("due_date", { ascending: true, nullsFirst: false }),
    ]);

    let balance = 0;
    if (txRes.data) {
      balance = txRes.data.reduce((acc, row) => {
        const val = Number(row.amount) || 0;
        return row.type === "income" ? acc + val : acc - val;
      }, 0);
      setMonthlyBalance(balance);
    }

    const debts = (debtRes.data ?? []) as DebtRecord[];
    if (debtRes.data) {
      setUnpaidDebts(debts);
    }
    return { balance, debts };
  }, []);

  const buildProactiveReminder = useCallback(
    (debts: DebtRecord[]): ChatMessageItem | null => {
      if (debts.length === 0) return null;

      const today = new Date();
      const threeDaysLater = new Date(today);
      threeDaysLater.setDate(today.getDate() + 3);
      const todayStr = today.toISOString().slice(0, 10);
      const soonStr = threeDaysLater.toISOString().slice(0, 10);

      const dueSoonOrOverdue = debts.filter(
        (d) => d.due_date && d.due_date <= soonStr
      );

      if (dueSoonOrOverdue.length === 0) return null;

      const lines = dueSoonOrOverdue.map((d) => {
        const isOverdue = d.due_date && d.due_date < todayStr;
        const label =
          d.debt_type === "payable" ? "Hutang ke" : "Piutang dari";
        return `• ${label} ${d.person_name}: ${formatRupiah(Number(d.amount))} (${isOverdue ? "lewat jatuh tempo" : "jatuh tempo"} ${formatDateID(d.due_date)})`;
      });

      return {
        localId: "proactive-debt-reminder",
        sender: "bot",
        content_type: "text",
        isProactive: true,
        text_content: `Halo! Ada ${dueSoonOrOverdue.length} catatan hutang/piutang yang mendekati atau melewati jatuh tempo:\n${lines.join("\n")}\n\nKamu bisa langsung ketik "Lunasi hutang Budi" atau klik banner kuning di atas untuk menandai lunas.`,
        created_at: new Date().toISOString(),
      };
    },
    []
  );

  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const queue = loadOfflineQueue();
    if (queue.length === 0) {
      setPendingCount(0);
      return;
    }

    flushingRef.current = true;
    setSyncingQueue(true);
    setPendingCount(queue.length);

    const remaining = [...queue];

    try {
      for (const item of queue) {
        if (typeof navigator !== "undefined" && !navigator.onLine) break;

        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: item.text }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Gagal menyinkronkan antrean.");
        }

        remaining.shift();
        saveOfflineQueue(remaining);
        setPendingCount(remaining.length);

        const savedAssistantId: string | undefined = data.assistantMessage?.id;
        const entity = (data.entity as AttachedEntity | null) ?? null;
        if (savedAssistantId && entity) {
          saveEntityToMap(savedAssistantId, entity);
        }

        const botMsg: ChatMessageItem = {
          id: savedAssistantId,
          localId: `bot-sync-${item.queueId}`,
          sender: "bot",
          content_type: "text",
          text_content: data.reply,
          created_at:
            data.assistantMessage?.created_at ?? new Date().toISOString(),
          entity,
        };

        setMessages((prev) => [
          ...prev.map((m) =>
            m.localId === item.queueId
              ? {
                  ...m,
                  id: data.userMessage?.id,
                  created_at: data.userMessage?.created_at ?? m.created_at,
                  pendingSync: false,
                }
              : m
          ),
          botMsg,
        ]);
      }

      await refreshFinancialSummary();
      setErrorBanner(null);
    } catch {
      // Keep remaining items in queue for next retry
    } finally {
      flushingRef.current = false;
      setSyncingQueue(false);
    }
  }, [refreshFinancialSummary]);

  // Monitor online/offline state & auto-flush queue on reconnect
  useEffect(() => {
    queueMicrotask(() => {
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      setIsOffline(offlineNow);
      setPendingCount(loadOfflineQueue().length);
      if (!offlineNow) {
        void flushOfflineQueue();
      }
    });

    const handleOnline = () => {
      setIsOffline(false);
      setErrorBanner(null);
      void flushOfflineQueue();
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [flushOfflineQueue]);

  // Initial load with instant local cache (stale-while-revalidate)
  useEffect(() => {
    let active = true;

    async function init() {
      const cached = loadChatCache();
      const queued = loadOfflineQueue();
      const queuedBubbles: ChatMessageItem[] = queued.map((q) => ({
        localId: q.queueId,
        sender: "user",
        content_type: "text",
        text_content: q.text,
        created_at: q.createdAt,
        pendingSync: true,
      }));

      if (cached && active) {
        const entityMap = loadSavedEntityMap();
        const hydrated = cached.messages.map((m) => ({
          ...m,
          entity: m.id ? (entityMap[m.id] ?? m.entity ?? null) : (m.entity ?? null),
        }));
        setMessages([...hydrated, ...queuedBubbles]);
        setMonthlyBalance(cached.monthlyBalance);
        setUnpaidDebts(cached.unpaidDebts);
        setLoadingInitial(false);
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (active) setLoadingInitial(false);
        return;
      }

      try {
        const [msgRes, summary] = await Promise.all([
          supabase
            .from(TABLES.MESSAGES)
            .select("*")
            .order("created_at", { ascending: true })
            .limit(80),
          refreshFinancialSummary(),
        ]);

        if (!active) return;
        if (msgRes.error) throw msgRes.error;

        const entityMap = loadSavedEntityMap();
        const loadedMessages: ChatMessageItem[] = (msgRes.data ?? []).map(
          (m) => ({
            ...m,
            entity: m.id ? (entityMap[m.id] ?? null) : null,
          })
        );

        saveChatCache({
          messages: loadedMessages,
          monthlyBalance: summary.balance,
          unpaidDebts: summary.debts,
        });

        const currentQueue = loadOfflineQueue();
        const pendingBubbles: ChatMessageItem[] = currentQueue.map((q) => ({
          localId: q.queueId,
          sender: "user",
          content_type: "text",
          text_content: q.text,
          created_at: q.createdAt,
          pendingSync: true,
        }));

        const proactive = buildProactiveReminder(summary.debts);
        if (proactive) {
          loadedMessages.push(proactive);
        }

        setMessages([...loadedMessages, ...pendingBubbles]);
      } catch (err) {
        if (!active) return;
        if (!cached) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : "Gagal memuat riwayat percakapan."
          );
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [buildProactiveReminder, refreshFinancialSummary]);

  // Keep local snapshot updated whenever messages/balance/debts change
  useEffect(() => {
    if (loadingInitial) return;
    saveChatCache({
      messages,
      monthlyBalance,
      unpaidDebts,
    });
  }, [messages, monthlyBalance, unpaidDebts, loadingInitial]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const enqueueOfflineText = (localId: string, textValue: string, createdAt: string) => {
    const queue = loadOfflineQueue();
    queue.push({ queueId: localId, text: textValue, createdAt });
    saveOfflineQueue(queue);
    setPendingCount(queue.length);
    setMessages((prev) =>
      prev.map((m) =>
        m.localId === localId ? { ...m, pendingSync: true } : m
      )
    );
  };

  const handleSendMessage = async (payload: {
    text?: string;
    image?: MediaInput;
    audio?: MediaInput;
  }) => {
    setErrorBanner(null);
    const optimisticId = nextLocalId("temp-user");
    const nowIso = new Date().toISOString();
    const trimmedText = payload.text?.trim();
    const displayContent =
      trimmedText ||
      (payload.image ? "[Mengirim gambar struk]" : "[Mengirim pesan suara]");

    const currentlyOffline =
      typeof navigator !== "undefined" && !navigator.onLine;

    // Offline handling: queue text messages seamlessly; inform politely for media
    if (currentlyOffline) {
      if (trimmedText && !payload.image && !payload.audio) {
        const queuedMsg: ChatMessageItem = {
          localId: optimisticId,
          sender: "user",
          content_type: "text",
          text_content: trimmedText,
          created_at: nowIso,
          pendingSync: true,
        };
        setMessages((prev) => [...prev, queuedMsg]);
        const queue = loadOfflineQueue();
        queue.push({ queueId: optimisticId, text: trimmedText, createdAt: nowIso });
        saveOfflineQueue(queue);
        setPendingCount(queue.length);
        return;
      }

      setErrorBanner(
        "Foto struk & pesan suara membutuhkan koneksi internet. Catatan teks tetap bisa dikirim saat offline!"
      );
      return;
    }

    const optimisticUserMsg: ChatMessageItem = {
      localId: optimisticId,
      sender: "user",
      content_type: payload.image ? "image" : payload.audio ? "audio" : "text",
      text_content: displayContent,
      created_at: nowIso,
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Gagal memproses pesan.");
      }

      const savedAssistantId: string | undefined = data.assistantMessage?.id;
      const entity = (data.entity as AttachedEntity | null) ?? null;

      if (savedAssistantId && entity) {
        saveEntityToMap(savedAssistantId, entity);
      }

      const botMsg: ChatMessageItem = {
        id: savedAssistantId,
        localId: nextLocalId("bot"),
        sender: "bot",
        content_type: "text",
        text_content: data.reply,
        created_at:
          data.assistantMessage?.created_at ?? new Date().toISOString(),
        entity,
      };

      setMessages((prev) => [
        ...prev.map((m) =>
          m.localId === optimisticId && data.userMessage
            ? {
                ...m,
                id: data.userMessage.id,
                created_at: data.userMessage.created_at,
              }
            : m
        ),
        botMsg,
      ]);

      await refreshFinancialSummary();
    } catch (error) {
      // If connection dropped mid-request on a text message, move to offline queue!
      const lostConnection =
        (typeof navigator !== "undefined" && !navigator.onLine) ||
        error instanceof TypeError;

      if (lostConnection && trimmedText && !payload.image && !payload.audio) {
        setIsOffline(true);
        enqueueOfflineText(optimisticId, trimmedText, nowIso);
        return;
      }

      const msg =
        error instanceof Error ? error.message : "Terjadi kesalahan jaringan.";
      setErrorBanner(msg);
      setMessages((prev) => [
        ...prev,
        {
          localId: nextLocalId("err"),
          sender: "bot",
          content_type: "text",
          text_content: `Maaf, terjadi kendala: ${msg}`,
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSettleDebt = async (debtId: string) => {
    const { error } = await supabase
      .from(TABLES.DEBTS)
      .update({ status: "paid", settled_at: new Date().toISOString() })
      .eq("id", debtId);

    if (error) {
      setErrorBanner(`Gagal melunasi hutang: ${error.message}`);
      return;
    }

    await refreshFinancialSummary();
  };

  const handleDeleteTransactionItem = async (
    messageKey: string,
    transactionId: string
  ) => {
    const { error } = await supabase
      .from(TABLES.TRANSACTIONS)
      .delete()
      .eq("id", transactionId);

    if (error) {
      setErrorBanner(`Gagal menghapus transaksi: ${error.message}`);
      return;
    }

    setMessages((prev) =>
      prev.map((m) => {
        if ((m.id ?? m.localId) !== messageKey) return m;
        if (m.entity?.entityType !== "transactions") return m;
        const remaining = m.entity.data.filter((tx) => tx.id !== transactionId);
        if (remaining.length === 0) {
          removeEntityFromMap(messageKey);
          return { ...m, entity: null, deletedEntity: true };
        }
        const nextEntity: AttachedEntity = {
          entityType: "transactions",
          data: remaining,
        };
        saveEntityToMap(messageKey, nextEntity);
        return { ...m, entity: nextEntity };
      })
    );
    await refreshFinancialSummary();
  };

  const handleUpdateEntity = async (
    messageKey: string,
    updated: AttachedEntity
  ) => {
    if (updated.entityType === "transactions" || !updated.data.id) return;

    if (updated.entityType === "transaction") {
      const { error } = await supabase
        .from(TABLES.TRANSACTIONS)
        .update({
          amount: updated.data.amount,
          category: updated.data.category,
          description: updated.data.description,
          transaction_date: updated.data.transaction_date,
        })
        .eq("id", updated.data.id);
      if (error) throw new Error(error.message);
    } else if (updated.entityType === "budget") {
      const { error } = await supabase
        .from(TABLES.BUDGETS)
        .update({
          category: updated.data.category,
          limit_amount: updated.data.limit_amount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", updated.data.id);
      if (error) throw new Error(error.message);
    } else if (updated.entityType === "debt") {
      const { error } = await supabase
        .from(TABLES.DEBTS)
        .update({
          person_name: updated.data.person_name,
          amount: updated.data.amount,
          description: updated.data.description,
          due_date: updated.data.due_date,
        })
        .eq("id", updated.data.id);
      if (error) throw new Error(error.message);
    }

    saveEntityToMap(messageKey, updated);
    setMessages((prev) =>
      prev.map((m) =>
        (m.id ?? m.localId) === messageKey ? { ...m, entity: updated } : m
      )
    );
    await refreshFinancialSummary();
  };

  const handleDeleteEntity = async (
    messageKey: string,
    entity: AttachedEntity
  ) => {
    if (entity.entityType === "transactions" || !entity.data.id) return;

    const table =
      entity.entityType === "transaction"
        ? TABLES.TRANSACTIONS
        : entity.entityType === "budget"
          ? TABLES.BUDGETS
          : TABLES.DEBTS;

    const { error } = await supabase
      .from(table)
      .delete()
      .eq("id", entity.data.id);

    if (error) {
      setErrorBanner(`Gagal menghapus data: ${error.message}`);
      return;
    }

    removeEntityFromMap(messageKey);
    setMessages((prev) =>
      prev.map((m) =>
        (m.id ?? m.localId) === messageKey
          ? { ...m, entity: null, deletedEntity: true }
          : m
      )
    );
    await refreshFinancialSummary();
  };

  const showEmptyWelcome = useMemo(
    () => !loadingInitial && messages.length === 0,
    [loadingInitial, messages.length]
  );

  return (
    <div className="flex flex-col h-dvh chat-wallpaper">
      <ChatHeader
        monthlyBalance={monthlyBalance}
        loadingBalance={loadingInitial}
        isOffline={isOffline}
        syncingQueue={syncingQueue}
        pendingCount={pendingCount}
      />

      {isOffline && (
        <div className="bg-slate-800 text-amber-200 px-3 py-1.5 text-center text-xs flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5 flex-shrink-0" />
          <span>
            Tidak ada internet — catatan teks tetap bisa diketik & otomatis
            dikirim saat online.
          </span>
        </div>
      )}

      <DebtAlertBanner
        debts={unpaidDebts}
        onSettleDebt={handleSettleDebt}
      />

      <main className="flex-1 overflow-y-auto px-3 sm:px-4 py-4">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {errorBanner && (
            <div className="mx-auto max-w-md rounded-xl bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 text-center">
              {errorBanner}
            </div>
          )}

          {loadingInitial && (
            <div className="flex items-center justify-center py-12 text-xs text-[#667781] dark:text-[#8696a0] gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat percakapan...</span>
            </div>
          )}

          {showEmptyWelcome && (
            <div className="max-w-md mx-auto my-6 bg-white/95 dark:bg-[#202c33]/95 rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-[#008069]/10 dark:bg-[#00a884]/15 text-[#008069] dark:text-[#00a884] flex items-center justify-center mx-auto">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-semibold text-sm">
                  Halo! Saya Dompet AI
                </h2>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">
                  Catat transaksi lewat teks, foto struk, atau voice note. Coba
                  salah satu contoh di bawah:
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSendMessage({ text: prompt })}
                    className="px-3 py-1.5 rounded-full bg-[#f0f2f5] dark:bg-[#2a3942] hover:bg-[#d9fdd3] dark:hover:bg-[#005c4b] text-xs font-medium transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <MessageBubble
              key={msg.id ?? msg.localId ?? `msg-${idx}`}
              message={msg}
              onUpdateEntity={handleUpdateEntity}
              onDeleteEntity={handleDeleteEntity}
              onDeleteTransactionItem={handleDeleteTransactionItem}
            />
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-white dark:bg-[#202c33] rounded-2xl rounded-tl-xs px-4 py-2.5 shadow-xs border border-black/5 dark:border-white/5 flex items-center gap-2 text-xs text-[#667781] dark:text-[#8696a0]">
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce" />
                </span>
                <span>Dompet AI sedang memproses...</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} className="h-1" />
        </div>
      </main>

      <ChatInputBar disabled={sending} onSend={handleSendMessage} />
    </div>
  );
}
