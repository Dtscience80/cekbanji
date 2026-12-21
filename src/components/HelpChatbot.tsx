import { useEffect, useRef, useState } from "react";
import { MessageSquare, RotateCcw, Send, X } from "lucide-react";
import { authFetch } from "../utils/authClient";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface HelpChatbotProps {
  context: {
    locationName: string;
    inaRiskLabel: string;
    reportCount: number;
    radiusKm: number;
    trafficStatus?: string;
    trafficSpeedKmh?: number;
    ispuValue?: number;
    ispuCategory?: string;
    pm25?: number;
    isDemoMode: boolean;
  };
}

const STARTER_QUESTIONS = [
  "Arti warna layer Traffic TomTom?",
  "Skala kategori ISPU Indonesia (KLH)?",
  "Cara membaca indeks inaRISK?",
  "Tips berkendara saat hujan & macet?",
];

const INITIAL_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Halo! Saya Asisten CekBanjir ID. Anda bisa menanyakan kondisi banjir & inaRISK, lalu lintas (Traffic TomTom), kualitas udara (ISPU KLH), fitur peta, atau informasi umum lainnya.",
};

function stripChatMarkdown(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^[ \t]*\*{1,3}[ \t]+/gm, "- ")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/\*{1,3}/g, "")
    .replace(/`+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function HelpChatbot({ context }: HelpChatbotProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, isLoading]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };

    const historyForServer = messages
      .filter((m) => m.id !== "welcome")
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setError(null);
    setIsLoading(true);

    try {
      const res = await authFetch("/api/chat-help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: historyForServer,
          context,
        }),
        signal: AbortSignal.timeout(26000),
      });

      const json = (await res.json()) as {
        ok: boolean;
        reply?: string;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.reply) {
        setError(
          json.error || "Gagal mendapatkan jawaban dari asisten. Silakan coba lagi."
        );
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: stripChatMarkdown(json.reply!),
        },
      ]);
    } catch {
      setError("Koneksi terganggu atau waktu tunggu habis. Silakan coba lagi.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleReset = () => {
    setMessages([INITIAL_MESSAGE]);
    setError(null);
  };

  return (
    <div className="fixed bottom-4 right-4 z-[500] flex flex-col items-end">
      {isOpen && (
        <div
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[380px] h-[480px] max-h-[75vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Asisten Bantuan CekBanjir ID"
        >
          {/* Chat Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                Bantuan &amp; Informasi AI
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                Tanya banjir, traffic, kualitas udara &amp; info umum
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                title="Mulai percakapan baru"
                aria-label="Mulai percakapan baru"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup jendela bantuan"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    msg.role === "user"
                      ? "bg-sky-600 text-white"
                      : "bg-white border border-slate-200 text-slate-800"
                  }`}
                >
                  {msg.role === "assistant" ? stripChatMarkdown(msg.text) : msg.text}
                </div>
              </div>
            ))}

            {messages.length === 1 && !isLoading && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Pertanyaan cepat:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="text-left text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-sky-300 hover:bg-sky-50 text-slate-700 transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-500">
                  Menyiapkan jawaban...
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tulis pertanyaan Anda..."
              maxLength={1500}
              className="flex-1 min-w-0 h-10 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Kirim pesan"
              className="h-10 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Kirim</span>
            </button>
          </form>
        </div>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Tutup Bantuan AI" : "Buka Bantuan & Tanya AI"}
        className="h-11 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white shadow-lg border border-slate-700/50 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" />
            <span>Tutup Bantuan</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4 text-sky-400" />
            <span>Bantuan AI</span>
          </>
        )}
      </button>
    </div>
  );
}
