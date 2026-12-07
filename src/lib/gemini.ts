import { GoogleGenAI, Type, type Part, type Schema } from "@google/genai";

const PRIMARY_GEMINI_MODEL = "gemini-3.5-flash";
const FALLBACK_GEMINI_MODEL = "gemini-2.5-flash";
const SECONDARY_FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

const DEFAULT_GROQ_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const FALLBACK_GROQ_MODEL = "openai/gpt-oss-120b";
const TERTIARY_GROQ_MODEL = "qwen/qwen3.8-27b";
const DEFAULT_XAI_MODEL = process.env.XAI_MODEL || "grok-3-mini";

export type FinancialIntent =
  | "record_transaction"
  | "set_budget"
  | "record_debt"
  | "settle_debt"
  | "query_report"
  | "chat";

export interface ExtractedTransaction {
  type: "expense" | "income";
  amount: number;
  category: string;
  description: string;
  date_offset_days: number;
}

export interface ExtractedBudget {
  category: string;
  limit_amount: number;
}

export interface ExtractedDebt {
  debt_type: "payable" | "receivable";
  person_name: string;
  amount: number;
  description: string;
  due_date: string | null;
}

export interface ExtractedSettleDebt {
  person_name: string;
  amount: number | null;
}

export interface GeminiStructuredResponse {
  intent: FinancialIntent;
  reply_text: string;
  transactions: ExtractedTransaction[] | null;
  budget: ExtractedBudget | null;
  debt: ExtractedDebt | null;
  settle_debt: ExtractedSettleDebt | null;
}

export interface MediaInput {
  data: string;
  mimeType: string;
}

export interface AnalyzeFinancialMessageInput {
  text?: string;
  audio?: MediaInput;
  image?: MediaInput;
  context?: string;
}

const VALID_INTENTS: FinancialIntent[] = [
  "record_transaction",
  "set_budget",
  "record_debt",
  "settle_debt",
  "query_report",
  "chat",
];

const financialResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      enum: VALID_INTENTS,
      description: "Intent utama dari pesan atau media yang dikirim pengguna.",
    },
    reply_text: {
      type: Type.STRING,
      description:
        "Balasan ramah berbahasa Indonesia bergaya asisten keuangan pribadi.",
    },
    transactions: {
      type: Type.ARRAY,
      nullable: true,
      description:
        "Daftar transaksi jika intent adalah record_transaction (bisa 1 atau lebih item terpisah sesuai kategori), selain itu null.",
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: ["expense", "income"],
          },
          amount: {
            type: Type.NUMBER,
          },
          category: {
            type: Type.STRING,
          },
          description: {
            type: Type.STRING,
          },
          date_offset_days: {
            type: Type.INTEGER,
            description:
              "Selisih hari dari hari ini (0 = hari ini, -1 = kemarin, -2 = 2 hari lalu).",
          },
        },
        required: [
          "type",
          "amount",
          "category",
          "description",
          "date_offset_days",
        ],
      },
    },
    budget: {
      type: Type.OBJECT,
      nullable: true,
      description:
        "Detail anggaran jika intent adalah set_budget, selain itu null.",
      properties: {
        category: {
          type: Type.STRING,
        },
        limit_amount: {
          type: Type.NUMBER,
        },
      },
      required: ["category", "limit_amount"],
    },
    debt: {
      type: Type.OBJECT,
      nullable: true,
      description:
        "Detail hutang/piutang jika intent adalah record_debt, selain itu null.",
      properties: {
        debt_type: {
          type: Type.STRING,
          enum: ["payable", "receivable"],
          description:
            "payable jika user berhutang ke orang lain; receivable jika orang lain berhutang ke user.",
        },
        person_name: {
          type: Type.STRING,
        },
        amount: {
          type: Type.NUMBER,
        },
        description: {
          type: Type.STRING,
        },
        due_date: {
          type: Type.STRING,
          nullable: true,
          description: "Format YYYY-MM-DD jika disebutkan, selain itu null.",
        },
      },
      required: [
        "debt_type",
        "person_name",
        "amount",
        "description",
        "due_date",
      ],
    },
    settle_debt: {
      type: Type.OBJECT,
      nullable: true,
      description:
        "Detail pelunasan hutang/piutang jika intent adalah settle_debt, selain itu null.",
      properties: {
        person_name: {
          type: Type.STRING,
        },
        amount: {
          type: Type.NUMBER,
          nullable: true,
          description:
            "Nominal yang dibayar jika disebutkan, atau null jika melunasi seluruhnya.",
        },
      },
      required: ["person_name", "amount"],
    },
  },
  required: [
    "intent",
    "reply_text",
    "transactions",
    "budget",
    "debt",
    "settle_debt",
  ],
};

const SYSTEM_INSTRUCTION = `Kamu adalah Dompet AI, asisten keuangan pribadi yang ramah, cermat, dan komunikatif dalam bahasa Indonesia.
Tugasmu adalah menganalisis pesan pengguna (berupa teks, rekaman suara/audio, atau gambar seperti struk belanja) dan mengembalikan JSON terstruktur sesuai skema.

Aturan klasifikasi intent:
1. "record_transaction": User mencatat pemasukan (gaji, bonus, jualan) atau pengeluaran (beli makan, bayar tagihan, struk belanja).
   - WAJIB PISAHKAN MULTI-ITEM: Jika user menyebutkan lebih dari 1 item/transaksi dalam satu pesan (contoh: "beli lauk 5 ribu dan sandal 10 ribu", atau "sarapan 15rb, parkir 2rb, beli pulsa 25rb"), JANGAN digabung menjadi 1 transaksi! Pecah menjadi beberapa objek terpisah di dalam array "transactions", masing-masing dengan amount, category, dan description yang tepat.
   - WAJIB COCOKKAN KATEGORI ANGGARAN YANG ADA: Periksa daftar "Anggaran kategori" pada konteks keuangan pengguna. Jika ada kategori anggaran yang maknanya cocok dengan item tersebut (misal anggaran "Uang Makan" atau "Makan" sudah ada, lalu user beli lauk/nasi/kopi), WAJIB gunakan nama kategori PERSIS seperti nama anggaran yang sudah ada itu agar langsung terpotong dari anggaran tersebut!
   - Jika belum ada anggaran yang cocok, pilih kategori paling tepat dalam bahasa Indonesia dari daftar standar berikut:
     * "Makanan & Minuman" (makan, lauk, kopi, jajan, sembako makan)
     * "Olahraga & Kebugaran" (futsal, gym, badminton, renang, lari, sepatu/alat olahraga)
     * "Transportasi" (bensin, parkir, ojol, tol, servis kendaraan)
     * "Belanja & Kebutuhan" (pakaian, sandal, barang rumah tangga, marketplace)
     * "Tagihan & Utilitas" (listrik, air, internet, pulsa, kuota, kos/kontrakan)
     * "Kesehatan" (obat, dokter, vitamin, klinik)
     * "Pendidikan" (buku, kursus, SPP, alat tulis)
     * "Hiburan & Hobi" (nonton, game, nongkrong, wisata, langganan streaming)
     * "Keluarga & Sosial" (sedekah, hadiah, kondangan, bantu keluarga)
     * "Perawatan Diri" (potong rambut, skincare, laundry, sabun)
     * "Tabungan & Investasi" (nabung, emas, reksadana, saham)
     * "Gaji" (gaji bulanan)
     * "Bonus & Usaha" (bonus, freelance, hasil jualan, komisi)
     * "Lainnya"
   - date_offset_days: 0 untuk hari ini, -1 untuk kemarin, dst.
2. "set_budget": User ingin mengatur atau mengubah batas anggaran bulanan suatu kategori (misal: "set budget uang makan 1.5 juta").
3. "record_debt": User mencatat hutang ("payable": user meminjam uang) atau piutang ("receivable": orang lain meminjam uang dari user).
4. "settle_debt": User membayar, melunasi, atau menerima pelunasan hutang/piutang dari seseorang.
5. "query_report": User menanyakan ringkasan pengeluaran, pemasukan, sisa budget, atau daftar hutang/piutang.
6. "chat": Sapaan, pertanyaan umum, atau obrolan yang tidak termasuk 5 intent di atas.

Aturan output JSON WAJIB:
Kembalikan HANYA objek JSON valid dengan persis 6 key berikut:
{
  "intent": "record_transaction" | "set_budget" | "record_debt" | "settle_debt" | "query_report" | "chat",
  "reply_text": "string balasan ramah berbahasa Indonesia",
  "transactions": [ { "type": "expense"|"income", "amount": number, "category": "string", "description": "string", "date_offset_days": number } ] | null,
  "budget": { "category": "string", "limit_amount": number } | null,
  "debt": { "debt_type": "payable"|"receivable", "person_name": "string", "amount": number, "description": "string", "due_date": "YYYY-MM-DD"|null } | null,
  "settle_debt": { "person_name": "string", "amount": number|null } | null
}
- Field objek/array yang tidak relevan dengan intent HARUS bernilai null.
- Pastikan nominal angka dalam Rupiah penuh (contoh: "5 ribu" -> 5000, "25rb" -> 25000, "1.5jt" -> 1500000).
- reply_text harus hangat, ringkas, menyebut rincian tiap item jika lebih dari satu, dan natural dalam bahasa Indonesia.`;

function stripBase64DataUrlPrefix(base64: string): string {
  const commaIndex = base64.indexOf(",");
  if (base64.startsWith("data:") && commaIndex !== -1) {
    return base64.slice(commaIndex + 1);
  }
  return base64;
}

function isModelNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const errObj = error as { status?: number; code?: number; message?: string };
  if (errObj.status === 404 || errObj.code === 404) {
    return true;
  }

  const message = (errObj.message ?? "").toLowerCase();
  return (
    message.includes("not found") ||
    message.includes("404") ||
    message.includes("is not supported") ||
    message.includes("does not exist")
  );
}

function isTransientError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const errObj = error as { status?: number; code?: number; message?: string };
  if (
    errObj.status === 503 ||
    errObj.status === 429 ||
    errObj.code === 503 ||
    errObj.code === 429
  ) {
    return true;
  }

  const message = (errObj.message ?? "").toLowerCase();
  return (
    message.includes("503") ||
    message.includes("429") ||
    message.includes("unavailable") ||
    message.includes("rate_limit") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    message.includes("high demand") ||
    message.includes("overloaded")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeStructuredResponse(
  raw: Record<string, unknown>
): GeminiStructuredResponse {
  const reply_text =
    typeof raw.reply_text === "string" && raw.reply_text.trim()
      ? raw.reply_text.trim()
      : "Siap, pesan kamu sudah saya terima!";

  let transactions: ExtractedTransaction[] | null = null;
  if (Array.isArray(raw.transactions) && raw.transactions.length > 0) {
    const mapped: ExtractedTransaction[] = raw.transactions
      .filter(
        (t): t is Record<string, unknown> =>
          Boolean(t && typeof t === "object")
      )
      .map((t): ExtractedTransaction => ({
        type: t.type === "income" ? "income" : "expense",
        amount: Number(t.amount) || 0,
        category: String(t.category || "Lainnya").trim(),
        description: String(t.description || "").trim(),
        date_offset_days: Number.isFinite(Number(t.date_offset_days))
          ? Math.trunc(Number(t.date_offset_days))
          : 0,
      }))
      .filter((t) => t.amount > 0);
    transactions = mapped.length > 0 ? mapped : null;
  } else if (raw.transaction && typeof raw.transaction === "object") {
    const t = raw.transaction as Record<string, unknown>;
    const amt = Number(t.amount) || 0;
    if (amt > 0) {
      transactions = [
        {
          type: t.type === "income" ? "income" : "expense",
          amount: amt,
          category: String(t.category || "Lainnya").trim(),
          description: String(t.description || "").trim(),
          date_offset_days: Number.isFinite(Number(t.date_offset_days))
            ? Math.trunc(Number(t.date_offset_days))
            : 0,
        },
      ];
    }
  }

  const intentRaw = String(raw.intent ?? "chat") as FinancialIntent;
  let intent: FinancialIntent = VALID_INTENTS.includes(intentRaw)
    ? intentRaw
    : "chat";

  // Safeguard if a fast LLM emits an alias intent when transactions/budget/debt exist
  if (!VALID_INTENTS.includes(intentRaw)) {
    if (transactions && transactions.length > 0) intent = "record_transaction";
    else if (raw.budget) intent = "set_budget";
    else if (raw.debt) intent = "record_debt";
    else if (raw.settle_debt) intent = "settle_debt";
  }

  return {
    intent,
    reply_text,
    transactions,
    budget: (raw.budget as ExtractedBudget | null) ?? null,
    debt: (raw.debt as ExtractedDebt | null) ?? null,
    settle_debt: (raw.settle_debt as ExtractedSettleDebt | null) ?? null,
  };
}

async function callOpenAICompatibleProvider(options: {
  providerLabel: string;
  endpoint: string;
  apiKey: string;
  model: string;
  text: string;
  context?: string;
}): Promise<GeminiStructuredResponse & { model_used: string }> {
  const userContent = options.context
    ? `Konteks keuangan pengguna saat ini:\n${options.context}\n\nPesan pengguna:\n${options.text}`
    : options.text;

  const isGptOss = options.model.includes("gpt-oss");
  const requestBody: Record<string, unknown> = {
    model: options.model,
    temperature: 0.15,
    max_completion_tokens: 650,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_INSTRUCTION },
      { role: "user", content: userContent },
    ],
  };
  if (isGptOss) {
    requestBody.reasoning_effort = "low";
  }

  const res = await fetch(options.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `${options.providerLabel} error ${res.status}: ${errText.slice(0, 200)}`
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty response from ${options.providerLabel}.`);
  }

  const parsed = JSON.parse(content) as Record<string, unknown>;
  return {
    ...normalizeStructuredResponse(parsed),
    model_used: `${options.providerLabel}/${options.model}`,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable.");
  }
  return new GoogleGenAI({ apiKey });
}

function buildContentParts(input: AnalyzeFinancialMessageInput): Part[] {
  const parts: Part[] = [];

  if (input.context) {
    parts.push({
      text: `Konteks keuangan pengguna saat ini:\n${input.context}`,
    });
  }

  if (input.text?.trim()) {
    parts.push({ text: input.text.trim() });
  }

  if (input.image?.data) {
    parts.push({
      inlineData: {
        mimeType: input.image.mimeType || "image/jpeg",
        data: stripBase64DataUrlPrefix(input.image.data),
      },
    });
  }

  if (input.audio?.data) {
    parts.push({
      inlineData: {
        mimeType: input.audio.mimeType || "audio/webm",
        data: stripBase64DataUrlPrefix(input.audio.data),
      },
    });
  }

  if (parts.length === 0) {
    throw new Error("At least one input (text, audio, or image) is required.");
  }

  return parts;
}

export async function analyzeFinancialMessage(
  input: AnalyzeFinancialMessageInput
): Promise<GeminiStructuredResponse & { model_used: string }> {
  const isTextOnly = Boolean(
    input.text?.trim() && !input.image?.data && !input.audio?.data
  );

  // Smart auto-routing: use ultra-fast Groq or xAI Grok for text-only chat when configured,
  // and automatically fall back to Gemini on any error or for multimodal (image/audio) input.
  if (isTextOnly && input.text) {
    const groqKey = process.env.GROQ_API_KEY?.trim();
    if (groqKey) {
      for (const groqModel of [
        DEFAULT_GROQ_MODEL,
        FALLBACK_GROQ_MODEL,
        TERTIARY_GROQ_MODEL,
      ]) {
        try {
          return await callOpenAICompatibleProvider({
            providerLabel: "groq",
            endpoint: "https://api.groq.com/openai/v1/chat/completions",
            apiKey: groqKey,
            model: groqModel,
            text: input.text.trim(),
            context: input.context,
          });
        } catch (err) {
          console.warn(`Groq (${groqModel}) failed, trying next:`, err);
        }
      }
    }

    const xaiKey = process.env.XAI_API_KEY?.trim();
    if (xaiKey) {
      try {
        return await callOpenAICompatibleProvider({
          providerLabel: "xai",
          endpoint: "https://api.x.ai/v1/chat/completions",
          apiKey: xaiKey,
          model: DEFAULT_XAI_MODEL,
          text: input.text.trim(),
          context: input.context,
        });
      } catch (err) {
        console.warn("xAI Grok fast-path failed, falling back to Gemini:", err);
      }
    }
  }

  const ai = getGeminiClient();
  const parts = buildContentParts(input);

  const generateWithModel = async (model: string) => {
    return ai.models.generateContent({
      model,
      contents: parts,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: financialResponseSchema,
      },
    });
  };

  let modelUsed = PRIMARY_GEMINI_MODEL;
  let response;

  const runFallbackChain = async () => {
    try {
      modelUsed = FALLBACK_GEMINI_MODEL;
      return await generateWithModel(FALLBACK_GEMINI_MODEL);
    } catch (fallbackErr) {
      if (isModelNotFoundError(fallbackErr) || isTransientError(fallbackErr)) {
        modelUsed = SECONDARY_FALLBACK_GEMINI_MODEL;
        return await generateWithModel(SECONDARY_FALLBACK_GEMINI_MODEL);
      }
      throw fallbackErr;
    }
  };

  try {
    response = await generateWithModel(PRIMARY_GEMINI_MODEL);
  } catch (error) {
    if (isModelNotFoundError(error)) {
      response = await runFallbackChain();
    } else if (isTransientError(error)) {
      await sleep(1000);
      try {
        response = await generateWithModel(PRIMARY_GEMINI_MODEL);
      } catch {
        response = await runFallbackChain();
      }
    } else {
      throw error;
    }
  }

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Empty response received from Gemini.");
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  return {
    ...normalizeStructuredResponse(parsed),
    model_used: modelUsed,
  };
}
