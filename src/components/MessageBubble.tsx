"use client";

import { useState } from "react";
import {
  BellRing,
  Check,
  CheckCheck,
  Clock,
  Pencil,
  Receipt,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  formatDateID,
  formatRupiah,
  formatShortTime,
  STANDARD_CATEGORIES,
} from "@/lib/format";
import type {
  BudgetRecord,
  DebtRecord,
  MessageRecord,
  TransactionRecord,
} from "@/lib/supabase";

export type AttachedEntity =
  | { entityType: "transaction"; data: TransactionRecord }
  | { entityType: "transactions"; data: TransactionRecord[] }
  | { entityType: "budget"; data: BudgetRecord }
  | { entityType: "debt"; data: DebtRecord };

export interface ChatMessageItem extends MessageRecord {
  localId?: string;
  entity?: AttachedEntity | null;
  deletedEntity?: boolean;
  isProactive?: boolean;
  pendingSync?: boolean;
}

interface MessageBubbleProps {
  message: ChatMessageItem;
  onUpdateEntity?: (
    messageKey: string,
    updated: AttachedEntity
  ) => Promise<void>;
  onDeleteEntity?: (
    messageKey: string,
    entity: AttachedEntity
  ) => Promise<void>;
  onDeleteTransactionItem?: (
    messageKey: string,
    transactionId: string
  ) => Promise<void>;
}

export function MessageBubble({
  message,
  onUpdateEntity,
  onDeleteEntity,
  onDeleteTransactionItem,
}: MessageBubbleProps) {
  const isUser = message.sender === "user";
  const messageKey = message.id ?? message.localId ?? "";
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const entity = message.entity;
  const [amountInput, setAmountInput] = useState<string>(() => {
    if (!entity || entity.entityType === "transactions") return "";
    if (entity.entityType === "budget") return String(entity.data.limit_amount);
    return String(entity.data.amount);
  });
  const [labelInput, setLabelInput] = useState<string>(() => {
    if (!entity || entity.entityType === "transactions") return "";
    if (entity.entityType === "debt") return entity.data.person_name;
    return entity.data.category;
  });
  const [descInput, setDescInput] = useState<string>(() => {
    if (
      !entity ||
      entity.entityType === "budget" ||
      entity.entityType === "transactions"
    )
      return "";
    return entity.data.description ?? "";
  });
  const [dateInput, setDateInput] = useState<string>(() => {
    if (!entity || entity.entityType === "transactions") return "";
    if (entity.entityType === "transaction")
      return entity.data.transaction_date;
    if (entity.entityType === "debt") return entity.data.due_date ?? "";
    return "";
  });

  const startEdit = () => {
    if (!entity || entity.entityType === "transactions") return;
    setAmountInput(
      entity.entityType === "budget"
        ? String(entity.data.limit_amount)
        : String(entity.data.amount)
    );
    setLabelInput(
      entity.entityType === "debt"
        ? entity.data.person_name
        : entity.data.category
    );
    setDescInput(
      entity.entityType === "budget" ? "" : (entity.data.description ?? "")
    );
    setDateInput(
      entity.entityType === "transaction"
        ? entity.data.transaction_date
        : entity.entityType === "debt"
          ? (entity.data.due_date ?? "")
          : ""
    );
    setEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!entity || !onUpdateEntity) return;
    const parsedAmount = Number(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;

    setSaving(true);
    try {
      if (entity.entityType === "transaction") {
        await onUpdateEntity(messageKey, {
          entityType: "transaction",
          data: {
            ...entity.data,
            amount: parsedAmount,
            category: labelInput.trim() || entity.data.category,
            description: descInput.trim(),
            transaction_date: dateInput || entity.data.transaction_date,
          },
        });
      } else if (entity.entityType === "budget") {
        await onUpdateEntity(messageKey, {
          entityType: "budget",
          data: {
            ...entity.data,
            category: labelInput.trim() || entity.data.category,
            limit_amount: parsedAmount,
          },
        });
      } else if (entity.entityType === "debt") {
        await onUpdateEntity(messageKey, {
          entityType: "debt",
          data: {
            ...entity.data,
            person_name: labelInput.trim() || entity.data.person_name,
            amount: parsedAmount,
            description: descInput.trim(),
            due_date: dateInput ? dateInput : null,
          },
        });
      }
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entity || !onDeleteEntity) return;
    setSaving(true);
    try {
      await onDeleteEntity(messageKey, entity);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`relative max-w-[86%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-xs text-sm leading-relaxed ${
          isUser
            ? "bg-[#d9fdd3] dark:bg-[#005c4b] text-[#111b21] dark:text-[#e9edef] rounded-tr-xs"
            : "bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] rounded-tl-xs border border-black/5 dark:border-white/5"
        }`}
      >
        {message.isProactive && (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 mb-1.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 text-[10px] font-semibold">
            <BellRing className="w-3 h-3" />
            <span>Pengingat Proaktif</span>
          </div>
        )}

        <p className="whitespace-pre-wrap break-words">{message.text_content}</p>

        {/* Multi-Transaction Interactive Confirmation Card */}
        {!isUser &&
          entity &&
          entity.entityType === "transactions" &&
          entity.data.length > 0 &&
          !message.deletedEntity && (
            <div className="mt-2.5 rounded-xl bg-[#f7f8fa] dark:bg-[#111b21]/70 border border-black/8 dark:border-white/10 p-2.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-black/5 dark:border-white/10">
                <div className="flex items-center gap-1.5 font-semibold text-[#008069] dark:text-[#00a884]">
                  <Receipt className="w-3.5 h-3.5" />
                  <span>{entity.data.length} Transaksi Tercatat</span>
                </div>
                <span className="font-bold tabular-nums text-[#111b21] dark:text-[#e9edef]">
                  Total{" "}
                  {formatRupiah(
                    entity.data.reduce((sum, item) => sum + Number(item.amount), 0)
                  )}
                </span>
              </div>

              <div className="space-y-1.5">
                {entity.data.map((item, itemIdx) => (
                  <div
                    key={item.id ?? `${item.category}-${itemIdx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#202c33] px-2 py-1.5 border border-black/5 dark:border-white/5"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                        {item.description || item.category}
                      </p>
                      <p className="text-[10px] text-[#54656f] dark:text-[#aebac1]">
                        {item.category} • {formatDateID(item.transaction_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span
                        className={`font-semibold tabular-nums ${
                          item.type === "income"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-[#111b21] dark:text-[#e9edef]"
                        }`}
                      >
                        {item.type === "income" ? "+" : "-"}
                        {formatRupiah(Number(item.amount))}
                      </span>
                      {item.id && onDeleteTransactionItem && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void onDeleteTransactionItem(messageKey, item.id!)
                          }
                          title="Hapus item ini"
                          className="p-1 rounded text-[#8696a0] hover:text-rose-500 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Single-Entity Interactive Confirmation Card */}
        {!isUser &&
          entity &&
          entity.entityType !== "transactions" &&
          !message.deletedEntity && (
          <div className="mt-2.5 rounded-xl bg-[#f7f8fa] dark:bg-[#111b21]/70 border border-black/8 dark:border-white/10 p-2.5 text-xs">
            {!editing ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#008069] dark:text-[#00a884]">
                    {entity.entityType === "transaction" && (
                      <>
                        <Receipt className="w-3.5 h-3.5" />
                        <span>
                          {entity.data.type === "income"
                            ? "Pemasukan Tercatat"
                            : "Pengeluaran Tercatat"}
                        </span>
                      </>
                    )}
                    {entity.entityType === "budget" && (
                      <>
                        <Target className="w-3.5 h-3.5" />
                        <span>Anggaran Disimpan</span>
                      </>
                    )}
                    {entity.entityType === "debt" && (
                      <>
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {entity.data.debt_type === "payable"
                            ? "Hutang Tercatat"
                            : "Piutang Tercatat"}
                        </span>
                      </>
                    )}
                  </div>

                  <span className="font-bold text-sm tabular-nums text-[#111b21] dark:text-[#e9edef]">
                    {formatRupiah(
                      entity.entityType === "budget"
                        ? Number(entity.data.limit_amount)
                        : Number(entity.data.amount)
                    )}
                  </span>
                </div>

                <div className="mt-1.5 space-y-0.5 text-[11px] text-[#54656f] dark:text-[#aebac1]">
                  {entity.entityType === "transaction" && (
                    <>
                      <p>
                        Kategori:{" "}
                        <span className="font-medium text-[#111b21] dark:text-[#e9edef]">
                          {entity.data.category}
                        </span>
                      </p>
                      <p>
                        Tanggal: {formatDateID(entity.data.transaction_date)}
                      </p>
                      {entity.data.description && (
                        <p>Catatan: {entity.data.description}</p>
                      )}
                    </>
                  )}

                  {entity.entityType === "budget" && (
                    <p>
                      Kategori:{" "}
                      <span className="font-medium text-[#111b21] dark:text-[#e9edef]">
                        {entity.data.category}
                      </span>
                    </p>
                  )}

                  {entity.entityType === "debt" && (
                    <>
                      <p>
                        Pihak:{" "}
                        <span className="font-medium text-[#111b21] dark:text-[#e9edef]">
                          {entity.data.person_name}
                        </span>
                      </p>
                      {entity.data.due_date && (
                        <p>Jatuh tempo: {formatDateID(entity.data.due_date)}</p>
                      )}
                      {entity.data.description && (
                        <p>Catatan: {entity.data.description}</p>
                      )}
                    </>
                  )}
                </div>

                {entity.data.id && (
                  <div className="mt-2 pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={startEdit}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#202c33] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-[11px] font-medium transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50 text-[11px] font-medium transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Hapus
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2">
                <p className="font-semibold text-[#008069] dark:text-[#00a884]">
                  Edit Data
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#667781] dark:text-[#8696a0] mb-0.5">
                      Nominal (Rp)
                    </label>
                    <input
                      type="number"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#667781] dark:text-[#8696a0] mb-0.5">
                      {entity.entityType === "debt" ? "Nama Pihak" : "Kategori"}
                    </label>
                    <input
                      type="text"
                      list={
                        entity.entityType !== "debt"
                          ? "dompet-bubble-categories"
                          : undefined
                      }
                      value={labelInput}
                      onChange={(e) => setLabelInput(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                    />
                    {entity.entityType !== "debt" && (
                      <datalist id="dompet-bubble-categories">
                        {STANDARD_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat} />
                        ))}
                      </datalist>
                    )}
                  </div>
                </div>

                {entity.entityType !== "budget" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-[#667781] dark:text-[#8696a0] mb-0.5">
                        {entity.entityType === "debt"
                          ? "Jatuh Tempo"
                          : "Tanggal"}
                      </label>
                      <input
                        type="date"
                        value={dateInput}
                        onChange={(e) => setDateInput(e.target.value)}
                        className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#667781] dark:text-[#8696a0] mb-0.5">
                        Keterangan
                      </label>
                      <input
                        type="text"
                        value={descInput}
                        onChange={(e) => setDescInput(e.target.value)}
                        className="w-full px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#202c33] text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-black/10 dark:border-white/15 text-[11px] hover:bg-black/5"
                  >
                    <X className="w-3 h-3" />
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#008069] hover:bg-[#017561] text-white text-[11px] font-medium disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" />
                    {saving ? "Menyimpan..." : "Simpan"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {message.deletedEntity && (
          <p className="mt-1.5 text-[11px] italic text-[#667781] dark:text-[#8696a0]">
            Data terkait telah dihapus dari database.
          </p>
        )}

        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781] dark:text-[#8696a0]">
          <span>
            {message.pendingSync
              ? "Menunggu sinyal..."
              : formatShortTime(message.created_at)}
          </span>
          {isUser &&
            (message.pendingSync ? (
              <Clock
                className="w-3.5 h-3.5 text-amber-500"
                aria-label="Menunggu sinkronisasi"
              />
            ) : (
              <CheckCheck
                className="w-3.5 h-3.5 text-[#53bdeb]"
                aria-label="Terkirim"
              />
            ))}
        </div>
      </div>
    </div>
  );
}
