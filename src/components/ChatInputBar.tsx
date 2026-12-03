"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Mic, Send, Square, Trash2, X } from "lucide-react";
import type { MediaInput } from "@/lib/gemini";

interface ChatInputBarProps {
  disabled?: boolean;
  onSend: (payload: {
    text?: string;
    image?: MediaInput;
    audio?: MediaInput;
  }) => Promise<void>;
}

async function compressImageToBase64(
  file: File,
  maxWidth = 1024,
  quality = 0.75
): Promise<{ dataUrl: string; media: MediaInput }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetWidth = Math.round(img.width * scale);
        const targetHeight = Math.round(img.height * scale);

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context tidak tersedia."));
          return;
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        const compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({
          dataUrl: compressedDataUrl,
          media: {
            data: compressedDataUrl,
            mimeType: "image/jpeg",
          },
        });
      };
      img.onerror = () => reject(new Error("Gagal membaca gambar."));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("Gagal memuat file gambar."));
    reader.readAsDataURL(file);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Gagal mengonversi audio."));
    reader.readAsDataURL(blob);
  });
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ChatInputBar({ disabled = false, onSend }: ChatInputBarProps) {
  const [text, setText] = useState("");
  const [imagePreview, setImagePreview] = useState<{
    dataUrl: string;
    media: MediaInput;
  } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shouldSendAudioRef = useRef(true);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleImageSelect = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      setMicError(null);
      const compressed = await compressImageToBase64(file);
      setImagePreview(compressed);
    } catch (error) {
      setMicError(
        error instanceof Error ? error.message : "Gagal memproses gambar."
      );
    }
  };

  const handleSendTextOrImage = async () => {
    const trimmed = text.trim();
    if ((!trimmed && !imagePreview) || disabled) return;

    const currentText = trimmed || undefined;
    const currentImage = imagePreview?.media;

    setText("");
    setImagePreview(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    await onSend({
      text: currentText,
      image: currentImage,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSendTextOrImage();
    }
  };

  const startRecording = async () => {
    setMicError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError("Browser tidak mendukung perekaman suara.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      shouldSendAudioRef.current = true;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setIsRecording(false);

        if (!shouldSendAudioRef.current || audioChunksRef.current.length === 0) {
          return;
        }

        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const base64 = await blobToBase64(blob);
        await onSend({
          audio: {
            data: base64,
            mimeType,
          },
        });
      };

      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setMicError("Izin mikrofon ditolak atau perangkat audio tidak tersedia.");
    }
  };

  const cancelRecording = () => {
    shouldSendAudioRef.current = false;
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const stopAndSendRecording = () => {
    shouldSendAudioRef.current = true;
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const hasTextOrImage = Boolean(text.trim() || imagePreview);

  return (
    <footer className="sticky bottom-0 z-20 bg-[#f0f2f5] dark:bg-[#1f2c33] border-t border-black/8 dark:border-white/10 px-2.5 sm:px-4 py-2">
      <div className="max-w-3xl mx-auto">
        {micError && (
          <div className="mb-2 px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between">
            <span>{micError}</span>
            <button
              type="button"
              onClick={() => setMicError(null)}
              aria-label="Tutup peringatan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {imagePreview && (
          <div className="mb-2 flex items-center gap-2.5 bg-white dark:bg-[#2a3942] p-2 rounded-xl border border-black/8 dark:border-white/10 w-fit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imagePreview.dataUrl}
              alt="Pratinjau struk"
              className="w-12 h-12 object-cover rounded-lg"
            />
            <div className="text-xs pr-1">
              <p className="font-medium">Foto struk siap dikirim</p>
              <p className="text-[11px] text-[#667781] dark:text-[#8696a0]">
                Terkompresi otomatis
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImagePreview(null)}
              className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656f] dark:text-[#aebac1]"
              aria-label="Hapus gambar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {isRecording ? (
          <div className="flex items-center justify-between gap-3 bg-white dark:bg-[#2a3942] rounded-full px-4 py-2 shadow-xs border border-rose-200 dark:border-rose-800/60">
            <button
              type="button"
              onClick={cancelRecording}
              className="p-1.5 rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              title="Batalkan rekaman"
              aria-label="Batalkan rekaman"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm font-medium tabular-nums">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span>Merekam suara... {formatDuration(recordSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={stopAndSendRecording}
              disabled={disabled}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white text-xs font-semibold transition-colors disabled:opacity-50"
              aria-label="Kirim voice note"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Kirim
            </button>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <div className="flex-1 flex items-end gap-1.5 bg-white dark:bg-[#2a3942] rounded-3xl px-3 py-1.5 shadow-xs border border-black/5 dark:border-white/5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageSelect}
                className="hidden"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-full text-[#54656f] dark:text-[#8696a0] hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex-shrink-0 disabled:opacity-50"
                title="Lampirkan foto struk"
                aria-label="Lampirkan foto struk"
              >
                <Camera className="w-5 h-5" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={text}
                disabled={disabled}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Catat pengeluaran, pemasukan, budget, atau hutang..."
                className="flex-1 bg-transparent resize-none outline-none py-2 text-sm max-h-32 placeholder:text-[#667781] dark:placeholder:text-[#8696a0] disabled:opacity-50"
              />
            </div>

            {hasTextOrImage ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => void handleSendTextOrImage()}
                className="w-11 h-11 rounded-full bg-[#00a884] hover:bg-[#008f6f] active:scale-95 text-white flex items-center justify-center shadow-sm transition-all flex-shrink-0 disabled:opacity-50"
                title="Kirim pesan"
                aria-label="Kirim pesan"
              >
                <Send className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => void startRecording()}
                className="w-11 h-11 rounded-full bg-[#00a884] hover:bg-[#008f6f] active:scale-95 text-white flex items-center justify-center shadow-sm transition-all flex-shrink-0 disabled:opacity-50"
                title="Rekam Voice Note"
                aria-label="Rekam Voice Note"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </div>
        )}
      </div>
    </footer>
  );
}
