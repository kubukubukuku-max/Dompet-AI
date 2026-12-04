import { GoogleGenAI, Type, type Part, type Schema } from "@google/genai";

const PRIMARY_MODEL = "gemini-3.5-flash";
const FALLBACK_MODEL = "gemini-2.5-flash";
const SECONDARY_FALLBACK_MODEL = "gemini-3.5-flash-lite";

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
  transaction: ExtractedTransaction | null;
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

const financialResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      enum: [
        "record_transaction",
        "set_budget",
        "record_debt",
        "settle_debt",
        "query_report",
        "chat",
      ],
      description: "Intent utama dari pesan atau media yang dikirim pengguna.",
    },
    reply_text: {
      type: Type.STRING,
      description:
        "Balasan ramah berbahasa Indonesia bergaya asisten keuangan pribadi.",
    },
    transaction: {
      type: Type.OBJECT,
      nullable: true,
      description:
        "Detail transaksi jika intent adalah record_transaction, selain itu null.",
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
    "transaction",
    "budget",
    "debt",
    "settle_debt",
  ],
};

const SYSTEM_INSTRUCTION = `Kamu adalah Dompet AI, asisten keuangan pribadi yang ramah, cermat, dan komunikatif dalam bahasa Indonesia.
Tugasmu adalah menganalisis pesan pengguna (berupa teks, rekaman suara/audio, atau gambar seperti struk belanja) dan mengembalikan JSON terstruktur sesuai skema.

Aturan klasifikasi intent:
1. "record_transaction": User mencatat pemasukan (gaji, bonus, jualan) atau pengeluaran (beli makan, bayar tagihan, struk belanja).
   - Normalisasi kategori secara konsisten dalam bahasa Indonesia yang rapi, misalnya: "Makanan & Minuman", "Transportasi", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Gaji", "Pendapatan Lainnya", "Lainnya".
   - date_offset_days: 0 untuk hari ini, -1 untuk kemarin, dst.
2. "set_budget": User ingin mengatur atau mengubah batas anggaran bulanan suatu kategori (misal: "set budget makan 1.5 juta").
3. "record_debt": User mencatat hutang ("payable": user meminjam uang) atau piutang ("receivable": orang lain meminjam uang dari user).
4. "settle_debt": User membayar, melunasi, atau menerima pelunasan hutang/piutang dari seseorang.
5. "query_report": User menanyakan ringkasan pengeluaran, pemasukan, sisa budget, atau daftar hutang/piutang.
6. "chat": Sapaan, pertanyaan umum, atau obrolan yang tidak termasuk 5 intent di atas.

Aturan output:
- Field objek yang tidak relevan dengan intent HARUS bernilai null.
- Pastikan nominal angka dalam Rupiah penuh (contoh: "25rb" -> 25000, "1.5jt" -> 1500000).
- reply_text harus hangat, ringkas, dan natural dalam bahasa Indonesia.`;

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
  if (errObj.status === 503 || errObj.status === 429 || errObj.code === 503 || errObj.code === 429) {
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

  let modelUsed = PRIMARY_MODEL;
  let response;

  const runFallbackChain = async () => {
    try {
      modelUsed = FALLBACK_MODEL;
      return await generateWithModel(FALLBACK_MODEL);
    } catch (fallbackErr) {
      if (isModelNotFoundError(fallbackErr) || isTransientError(fallbackErr)) {
        modelUsed = SECONDARY_FALLBACK_MODEL;
        return await generateWithModel(SECONDARY_FALLBACK_MODEL);
      }
      throw fallbackErr;
    }
  };

  try {
    response = await generateWithModel(PRIMARY_MODEL);
  } catch (error) {
    if (isModelNotFoundError(error)) {
      response = await runFallbackChain();
    } else if (isTransientError(error)) {
      await sleep(1000);
      try {
        response = await generateWithModel(PRIMARY_MODEL);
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

  const parsed = JSON.parse(rawText) as GeminiStructuredResponse;
  return {
    ...parsed,
    model_used: modelUsed,
  };
}
