import { NextResponse } from "next/server";
import {
  analyzeFinancialMessage,
  type MediaInput,
} from "@/lib/gemini";
import {
  supabase,
  TABLES,
  type BudgetRecord,
  type DebtRecord,
  type MessageContentType,
  type TransactionRecord,
} from "@/lib/supabase";

interface ChatRequestBody {
  text?: string;
  audio?: MediaInput;
  image?: MediaInput;
}

interface FinancialSnapshot {
  contextText: string;
  monthTransactions: TransactionRecord[];
  budgets: BudgetRecord[];
  unpaidDebts: DebtRecord[];
  start: string;
  end: string;
  monthYear: string;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getDateFromOffset(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + (Number.isFinite(offsetDays) ? offsetDays : 0));
  return date.toISOString().slice(0, 10);
}

function getCurrentMonthInfo(): {
  start: string;
  end: string;
  monthYear: string;
} {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .slice(0, 10);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toISOString()
    .slice(0, 10);
  const monthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return { start, end, monthYear };
}

async function fetchFinancialSnapshot(): Promise<FinancialSnapshot> {
  const { start, end, monthYear } = getCurrentMonthInfo();

  const [txRes, budgetRes, debtRes] = await Promise.all([
    supabase
      .from(TABLES.TRANSACTIONS)
      .select("type, amount, category, description, transaction_date")
      .gte("transaction_date", start)
      .lte("transaction_date", end)
      .order("transaction_date", { ascending: false }),
    supabase
      .from(TABLES.BUDGETS)
      .select("id, month_year, category, limit_amount")
      .eq("month_year", monthYear),
    supabase
      .from(TABLES.DEBTS)
      .select("id, debt_type, person_name, amount, description, due_date, status")
      .eq("status", "unpaid"),
  ]);

  const monthTransactions = (txRes.data ?? []) as TransactionRecord[];
  const budgets = (budgetRes.data ?? []) as BudgetRecord[];
  const unpaidDebts = (debtRes.data ?? []) as DebtRecord[];

  const totalIncome = monthTransactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + Number(t.amount), 0);
  const totalExpense = monthTransactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const lines = [
    `Periode bulan ini (${start} s.d. ${end}):`,
    `- Total pemasukan: ${formatRupiah(totalIncome)}`,
    `- Total pengeluaran: ${formatRupiah(totalExpense)}`,
  ];

  if (budgets.length > 0) {
    const budgetList = budgets
      .map((b) => `"${b.category}": ${formatRupiah(Number(b.limit_amount))}`)
      .join(", ");
    lines.push(
      `- Anggaran kategori bulan ini (WAJIB pakai nama kategori yang persis sama jika transaksi cocok): ${budgetList}`
    );
  }

  if (unpaidDebts.length > 0) {
    const debtList = unpaidDebts
      .map(
        (d) =>
          `${d.debt_type === "payable" ? "Hutang ke" : "Piutang dari"} ${d.person_name} ${formatRupiah(Number(d.amount))}${d.due_date ? ` (jatuh tempo ${d.due_date})` : ""}`
      )
      .join("; ");
    lines.push(`- Daftar hutang/piutang belum lunas: ${debtList}`);
  }

  return {
    contextText: lines.join("\n"),
    monthTransactions,
    budgets,
    unpaidDebts,
    start,
    end,
    monthYear,
  };
}

function buildCategoryBudgetWarningFromSnapshot(
  category: string,
  budgets: BudgetRecord[],
  allMonthTransactions: TransactionRecord[]
): string | null {
  const target = category.trim().toLowerCase();
  const budget = budgets.find(
    (b) => b.category.trim().toLowerCase() === target
  );
  if (!budget) return null;

  const totalSpent = allMonthTransactions
    .filter(
      (tx) =>
        tx.type === "expense" && tx.category.trim().toLowerCase() === target
    )
    .reduce((sum, tx) => sum + Number(tx.amount), 0);

  const limit = Number(budget.limit_amount);
  const remaining = limit - totalSpent;

  if (remaining < 0) {
    return `⚠️ Peringatan Budget: Pengeluaran kategori "${budget.category}" bulan ini (${formatRupiah(totalSpent)}) sudah melebihi batas ${formatRupiah(limit)} sebesar ${formatRupiah(Math.abs(remaining))}.`;
  }

  if (limit > 0 && remaining <= limit * 0.2) {
    return `⚠️ Sisa budget "${budget.category}" menipis: tersisa ${formatRupiah(remaining)} dari batas ${formatRupiah(limit)}.`;
  }

  return `ℹ️ Sisa budget "${budget.category}" bulan ini: ${formatRupiah(remaining)} dari ${formatRupiah(limit)}.`;
}

function formatUnpaidDebtsWarning(unpaid: DebtRecord[]): string | null {
  if (unpaid.length === 0) return null;

  const today = new Date().toISOString().slice(0, 10);
  const overdue = unpaid.filter((d) => d.due_date && d.due_date <= today);

  if (overdue.length > 0) {
    const detail = overdue
      .map(
        (d) =>
          `${d.debt_type === "payable" ? "Hutang ke" : "Piutang dari"} ${d.person_name} (${formatRupiah(Number(d.amount))})`
      )
      .join(", ");
    return `🔔 Pengingat Hutang Jatuh Tempo: ${detail}.`;
  }

  const totalPayable = unpaid
    .filter((d) => d.debt_type === "payable")
    .reduce((sum, d) => sum + Number(d.amount), 0);
  const totalReceivable = unpaid
    .filter((d) => d.debt_type === "receivable")
    .reduce((sum, d) => sum + Number(d.amount), 0);

  const parts: string[] = [];
  if (totalPayable > 0) parts.push(`hutang ${formatRupiah(totalPayable)}`);
  if (totalReceivable > 0)
    parts.push(`piutang ${formatRupiah(totalReceivable)}`);

  return `📌 Catatan aktif belum lunas: ${parts.join(" & ")} (${unpaid.length} catatan).`;
}

async function settleMatchingDebts(
  personName: string,
  paymentAmount: number | null
): Promise<DebtRecord[]> {
  const { data: matchingDebts, error } = await supabase
    .from(TABLES.DEBTS)
    .select("*")
    .eq("status", "unpaid")
    .ilike("person_name", `%${personName}%`)
    .order("created_at", { ascending: true });

  if (error) throw error;

  const debts = (matchingDebts ?? []) as DebtRecord[];
  const nowIso = new Date().toISOString();

  if (debts.length > 0) {
    if (paymentAmount === null || paymentAmount <= 0) {
      const ids = debts.map((d) => d.id).filter(Boolean) as string[];
      if (ids.length > 0) {
        const { error: updateError } = await supabase
          .from(TABLES.DEBTS)
          .update({ status: "paid", settled_at: nowIso })
          .in("id", ids);
        if (updateError) throw updateError;
      }
    } else {
      let remainingPayment = paymentAmount;
      for (const debt of debts) {
        if (remainingPayment <= 0 || !debt.id) break;
        const debtAmount = Number(debt.amount);

        if (remainingPayment >= debtAmount) {
          await supabase
            .from(TABLES.DEBTS)
            .update({ status: "paid", settled_at: nowIso })
            .eq("id", debt.id);
          remainingPayment -= debtAmount;
        } else {
          await supabase
            .from(TABLES.DEBTS)
            .update({ amount: debtAmount - remainingPayment })
            .eq("id", debt.id);
          remainingPayment = 0;
        }
      }
    }
  }

  const { data: remainingRows } = await supabase
    .from(TABLES.DEBTS)
    .select("id, debt_type, person_name, amount, description, due_date, status")
    .eq("status", "unpaid");

  return (remainingRows ?? []) as DebtRecord[];
}

export async function GET() {
  try {
    const { data, error } = await supabase
      .from(TABLES.MESSAGES)
      .select("*")
      .order("created_at", { ascending: true })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ messages: data ?? [] });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mengambil riwayat pesan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequestBody;
    const text = body.text?.trim();
    const audio = body.audio;
    const image = body.image;

    if (!text && !audio?.data && !image?.data) {
      return NextResponse.json(
        { error: "Harap kirimkan teks, audio, atau gambar." },
        { status: 400 }
      );
    }

    const contentType: MessageContentType = image?.data
      ? "image"
      : audio?.data
        ? "audio"
        : "text";

    const userMessageContent =
      text || (image?.data ? "[Mengirim gambar struk]" : "[Mengirim pesan suara]");

    // Parallel Wave 1: insert user message AND fetch financial snapshot simultaneously
    const [userMsgRes, snapshot] = await Promise.all([
      supabase
        .from(TABLES.MESSAGES)
        .insert({
          sender: "user",
          content_type: contentType,
          text_content: userMessageContent,
          media_url: null,
        })
        .select()
        .single(),
      fetchFinancialSnapshot().catch(() => null),
    ]);

    if (userMsgRes.error) {
      throw new Error(
        `Gagal menyimpan pesan user: ${userMsgRes.error.message}`
      );
    }

    const userMsgData = userMsgRes.data;

    // Wave 2: Fast AI analysis
    const aiResult = await analyzeFinancialMessage({
      text,
      audio,
      image,
      context: snapshot?.contextText,
    });

    const warnings: string[] = [];
    let createdEntity:
      | { entityType: "transaction"; data: TransactionRecord }
      | { entityType: "transactions"; data: TransactionRecord[] }
      | { entityType: "budget"; data: BudgetRecord }
      | { entityType: "debt"; data: DebtRecord }
      | null = null;

    if (
      aiResult.intent === "record_transaction" &&
      aiResult.transactions &&
      aiResult.transactions.length > 0
    ) {
      const rowsToInsert = aiResult.transactions.map((tx) => ({
        message_id: userMsgData?.id ?? null,
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        description: tx.description,
        transaction_date: getDateFromOffset(tx.date_offset_days),
      }));

      const { data: insertedRows, error: txError } = await supabase
        .from(TABLES.TRANSACTIONS)
        .insert(rowsToInsert)
        .select();

      if (txError) {
        throw new Error(`Gagal mencatat transaksi: ${txError.message}`);
      }

      const savedTxs = (insertedRows ?? []) as TransactionRecord[];
      if (savedTxs.length === 1) {
        createdEntity = {
          entityType: "transaction",
          data: savedTxs[0],
        };
      } else if (savedTxs.length > 1) {
        createdEntity = {
          entityType: "transactions",
          data: savedTxs,
        };
      }

      if (snapshot) {
        const inMonthNewTxs = savedTxs.filter(
          (tx) =>
            tx.transaction_date >= snapshot.start &&
            tx.transaction_date <= snapshot.end
        );
        const combinedMonthTxs = [
          ...snapshot.monthTransactions,
          ...inMonthNewTxs,
        ];

        const uniqueExpenseCategories = Array.from(
          new Set(
            aiResult.transactions
              .filter((tx) => tx.type === "expense")
              .map((tx) => tx.category.trim())
              .filter(Boolean)
          )
        );

        for (const category of uniqueExpenseCategories) {
          const budgetWarning = buildCategoryBudgetWarningFromSnapshot(
            category,
            snapshot.budgets,
            combinedMonthTxs
          );
          if (budgetWarning) warnings.push(budgetWarning);
        }

        const debtWarning = formatUnpaidDebtsWarning(snapshot.unpaidDebts);
        if (debtWarning) warnings.push(debtWarning);
      }
    } else if (aiResult.intent === "set_budget" && aiResult.budget) {
      const { category, limit_amount } = aiResult.budget;
      const { monthYear } = snapshot ?? getCurrentMonthInfo();
      const nowIso = new Date().toISOString();

      const existing = snapshot?.budgets.find(
        (b) => b.category.trim().toLowerCase() === category.trim().toLowerCase()
      );

      if (existing?.id) {
        const { data: updatedBudget, error: updateError } = await supabase
          .from(TABLES.BUDGETS)
          .update({ limit_amount, updated_at: nowIso })
          .eq("id", existing.id)
          .select()
          .single();
        if (updateError) {
          throw new Error(`Gagal memperbarui budget: ${updateError.message}`);
        }
        if (updatedBudget) {
          createdEntity = {
            entityType: "budget",
            data: updatedBudget as BudgetRecord,
          };
        }
      } else {
        const { data: insertedBudget, error: insertError } = await supabase
          .from(TABLES.BUDGETS)
          .insert({
            month_year: monthYear,
            category,
            limit_amount,
            updated_at: nowIso,
          })
          .select()
          .single();
        if (insertError) {
          throw new Error(`Gagal menyimpan budget: ${insertError.message}`);
        }
        if (insertedBudget) {
          createdEntity = {
            entityType: "budget",
            data: insertedBudget as BudgetRecord,
          };
        }
      }
    } else if (aiResult.intent === "record_debt" && aiResult.debt) {
      const d = aiResult.debt;
      const { data: insertedDebt, error: debtError } = await supabase
        .from(TABLES.DEBTS)
        .insert({
          message_id: userMsgData?.id ?? null,
          debt_type: d.debt_type,
          person_name: d.person_name,
          amount: d.amount,
          description: d.description,
          due_date: d.due_date,
          status: "unpaid",
        })
        .select()
        .single();

      if (debtError) {
        throw new Error(`Gagal mencatat hutang/piutang: ${debtError.message}`);
      }
      if (insertedDebt) {
        createdEntity = {
          entityType: "debt",
          data: insertedDebt as DebtRecord,
        };
      }
    } else if (aiResult.intent === "settle_debt" && aiResult.settle_debt) {
      const remainingUnpaid = await settleMatchingDebts(
        aiResult.settle_debt.person_name,
        aiResult.settle_debt.amount
      );
      const debtWarning = formatUnpaidDebtsWarning(remainingUnpaid);
      if (debtWarning) warnings.push(debtWarning);
    } else if (aiResult.intent === "query_report" && snapshot) {
      const debtWarning = formatUnpaidDebtsWarning(snapshot.unpaidDebts);
      if (debtWarning) warnings.push(debtWarning);
    }

    const finalReply =
      warnings.length > 0
        ? `${aiResult.reply_text}\n\n${warnings.join("\n")}`
        : aiResult.reply_text;

    const { data: botMsgData, error: botMsgError } = await supabase
      .from(TABLES.MESSAGES)
      .insert({
        sender: "bot",
        content_type: "text",
        text_content: finalReply,
        media_url: null,
      })
      .select()
      .single();

    if (botMsgError) {
      throw new Error(
        `Gagal menyimpan balasan bot: ${botMsgError.message}`
      );
    }

    return NextResponse.json({
      reply: finalReply,
      intent: aiResult.intent,
      model_used: aiResult.model_used,
      userMessage: userMsgData,
      assistantMessage: botMsgData,
      entity: createdEntity,
      extracted: {
        transactions: aiResult.transactions,
        transaction: aiResult.transactions?.[0] ?? null,
        budget: aiResult.budget,
        debt: aiResult.debt,
        settle_debt: aiResult.settle_debt,
      },
    });
  } catch (error) {
    console.error("Chat API error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat memproses permintaan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
