import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables."
  );
}

export const TABLES = {
  MESSAGES: "messages",
  TRANSACTIONS: "transactions",
  BUDGETS: "budgets",
  DEBTS: "debts",
} as const;

export type MessageSender = "user" | "bot";
export type MessageContentType = "text" | "audio" | "image";

export interface MessageRecord {
  id?: string;
  sender: MessageSender;
  content_type: MessageContentType;
  text_content: string;
  media_url?: string | null;
  created_at?: string;
}

export type TransactionType = "expense" | "income";

export interface TransactionRecord {
  id?: string;
  message_id?: string | null;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  transaction_date: string;
  created_at?: string;
}

export interface BudgetRecord {
  id?: string;
  month_year: string;
  category: string;
  limit_amount: number;
  updated_at?: string;
}

export type DebtType = "payable" | "receivable";
export type DebtStatus = "unpaid" | "paid";

export interface DebtRecord {
  id?: string;
  message_id?: string | null;
  debt_type: DebtType;
  person_name: string;
  amount: number;
  description: string;
  due_date: string | null;
  status: DebtStatus;
  settled_at?: string | null;
  created_at?: string;
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
