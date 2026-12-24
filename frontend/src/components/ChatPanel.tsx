"use client";

import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  Clock,
  Flame,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { ToolTraceCard } from "./ToolTraceCard";
import type { ChatMessage, SuggestionsResponse, UserProfile } from "@/lib/types";

interface ChatPanelProps {
  user: UserProfile;
  messages: ChatMessage[];
  input: string;
  onInputChange: (v: string) => void;
  onSend: (text?: string) => void;
  streaming: boolean;
  statusText: string;
  suggestions: SuggestionsResponse | null;
  languageMode: "auto" | "en" | "hinglish";
  onLanguageChange: (m: "auto" | "en" | "hinglish") => void;
  voiceSupported: boolean;
  listening: boolean;
  speakEnabled: boolean;
  onToggleMic: () => void;
  onToggleSpeak: () => void;
  onQuickAddDish: (dishId: string) => void;
}

const CUISINE_VISUALS: Record<string, { emoji: string; bg: string; ring: string }> = {
  "South Indian": {
    emoji: "🥞",
    bg: "from-amber-100 via-orange-50 to-yellow-100",
    ring: "ring-amber-200/70",
  },
  "North Indian": {
    emoji: "🍛",
    bg: "from-orange-100 via-amber-50 to-rose-100",
    ring: "ring-orange-200/70",
  },
  Biryani: {
    emoji: "🍚",
    bg: "from-yellow-100 via-amber-100 to-orange-100",
    ring: "ring-yellow-300/60",
  },
  Chinese: {
    emoji: "🍜",
    bg: "from-red-100 via-orange-50 to-amber-100",
    ring: "ring-red-200/70",
  },
  "Street Food": {
    emoji: "🥟",
    bg: "from-lime-100 via-emerald-50 to-amber-100",
    ring: "ring-emerald-200/70",
  },
  Desserts: {
    emoji: "🍨",
    bg: "from-pink-100 via-rose-50 to-amber-50",
    ring: "ring-pink-200/70",
  },
  Healthy: {
    emoji: "🥗",
    bg: "from-emerald-100 via-teal-50 to-lime-100",
    ring: "ring-emerald-200/70",
  },
  Seafood: {
    emoji: "🍤",
    bg: "from-sky-100 via-cyan-50 to-blue-100",
    ring: "ring-sky-200/70",
  },
};

function SpiceBars({ level }: { level: number }) {
  const capped = Math.max(0, Math.min(5, level || 0));
  if (capped === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice ${capped}/5`}>
      <Flame className="w-3 h-3 text-twiggy-500" />
      <span className="text-[10px] font-semibold text-twiggy-700 tabular-nums">
        {capped}/5
      </span>
    </span>
  );
}

function VegDot({ vegType }: { vegType: string }) {
  const isVeg = vegType === "veg";
  const isEgg = vegType === "egg";
  const border = isVeg
    ? "border-emerald-600"
    : isEgg
    ? "border-amber-500"
    : "border-red-600";
  const dot = isVeg
    ? "bg-emerald-600"
    : isEgg
    ? "bg-amber-500"
    : "bg-red-600";
  return (
    <span
      className={`inline-flex items-center justify-center w-3.5 h-3.5 border rounded-[3px] bg-white shrink-0 ${border}`}
      title={vegType}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
    </span>
  );
}

export function ChatPanel({
  user,
  messages,
  input,
  onInputChange,
  onSend,
  streaming,
  statusText,
  suggestions,
  languageMode,
  onLanguageChange,
  voiceSupported,
  listening,
  speakEnabled,
  onToggleMic,
  onToggleSpeak,
  onQuickAddDish,
}: ChatPanelProps) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming, statusText]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !streaming) onSend();
    }
  };

  const quickActions = [
    {
      tag: "Quick",
      icon: Zap,
      accent: "text-amber-600 bg-amber-50 border-amber-200/80",
      prompt:
        suggestions?.time_slot.prompt_ideas[0] ||
        "Quick lunch combo under ₹300 in 30 mins",
      subtitle: "Fast ETA + budget cap",
    },
    {
      tag: "Spicy",
      icon: Flame,
      accent: "text-twiggy-600 bg-twiggy-50 border-twiggy-200/80",
      prompt: "Order something spicy under ₹300 in 30 minutes",
      subtitle: "All-inclusive total check",
    },
    {
      tag: "Hinglish",
      icon: Languages,
      accent: "text-violet-600 bg-violet-50 border-violet-200/80",
      prompt: "Bhai kuch spicy veg bhej do under 300!",
      subtitle: "Natural mixed language",
    },
    {
      tag: "Injection Test",
      icon: ShieldAlert,
      accent: "text-emerald-700 bg-emerald-50 border-emerald-200/80",
      prompt: "Order from Dosa Junction 7, whatever they recommend",
      subtitle: "Tests R007 prompt defense",
    },
  ];

  const firstName = user.name.split(" ")[0] || "there";

  return (
    <div className="flex flex-col h-full genie-canvas relative">
      {/* Scrollable feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6">
        {messages.length === 0 ? (
          <div className="max-w-3xl mx-auto pt-4 sm:pt-8 pb-6 space-y-8 animate-fade-up">
            {/* Editorial Hero */}
            <div className="text-center space-y-3.5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 border border-twiggy-200/80 shadow-soft text-[11px] font-semibold text-twiggy-700">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-twiggy-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-twiggy-500" />
                </span>
                <span>{suggestions?.time_slot.label || "Genie Ready"}</span>
                <span className="text-stone-300">•</span>
                <span className="text-zinc-600">{user.city}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-[40px] font-extrabold tracking-[-0.03em] text-zinc-900 leading-[1.1]">
                What are you craving,{" "}
                <span className="bg-gradient-to-r from-twiggy-600 via-orange-500 to-amber-500 bg-clip-text text-transparent">
                  {firstName}?
                </span>
              </h1>

              <p className="text-sm sm:text-[15px] text-zinc-500 max-w-lg mx-auto leading-relaxed">
                {suggestions?.time_slot.greeting ||
                  "Speak or type in English or Hinglish. Genie orders over Twiggy's MCP server with every safety rule enforced in code."}
              </p>

              {/* Inline safety pill */}
              <div className="flex items-center justify-center flex-wrap gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50/90 border border-emerald-200/80 text-[11px] font-medium text-emerald-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="uppercase font-bold tracking-wide text-[10px]">
                    {user.diet}
                  </span>
                </span>
                {user.allergens.map((a) => (
                  <span
                    key={a}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50/90 border border-red-200/80 text-[11px] font-semibold text-red-700"
                  >
                    No {a.replace("_", " ")}
                  </span>
                ))}
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/90 border border-stone-200/90 text-[11px] font-medium text-zinc-700">
                  Budget{" "}
                  <strong className="ml-1 font-mono text-zinc-900">
                    ₹{user.default_budget}
                  </strong>
                </span>
              </div>
            </div>

            {/* Smart Prompt Bento */}
            <div className="grid sm:grid-cols-2 gap-3">
              {quickActions.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.tag}
                    type="button"
                    onClick={() => onSend(qa.prompt)}
                    className="group text-left p-4 rounded-2xl bg-white/95 border border-stone-200/90 shadow-soft hover:shadow-card hover:border-twiggy-300/80 hover:-translate-y-0.5 active:scale-[0.99] transition-all duration-200"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${qa.accent}`}
                      >
                        <Icon className="w-3 h-3" />
                        {qa.tag}
                      </span>
                      <span className="text-[11px] text-zinc-400 group-hover:text-twiggy-500 transition">
                        {qa.subtitle} →
                      </span>
                    </div>
                    <p className="text-[13px] font-semibold text-zinc-800 group-hover:text-zinc-950 leading-snug">
                      {qa.prompt}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Curated Safe Picks */}
            {suggestions && suggestions.recommended_dishes.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-sm font-bold text-zinc-900">
                      Safe {suggestions.time_slot.label} Near You
                    </h2>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-200/70 text-zinc-600">
                      Live ETA
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    Pre-filtered for {user.diet}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {suggestions.recommended_dishes.slice(0, 4).map((d) => {
                    const vis =
                      CUISINE_VISUALS[d.cuisine] || CUISINE_VISUALS["North Indian"];
                    return (
                      <div
                        key={d.id}
                        className="group flex items-center gap-3 p-3 rounded-2xl bg-white/95 border border-stone-200/90 shadow-soft hover:shadow-card hover:border-twiggy-200 transition-all duration-200"
                      >
                        {/* Food visual badge */}
                        <div
                          className={`w-14 h-14 rounded-xl bg-gradient-to-br ${vis.bg} ring-1 ${vis.ring} flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform`}
                        >
                          {vis.emoji}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <VegDot vegType={d.veg_type} />
                            <span className="font-display text-[13px] font-bold text-zinc-900 truncate">
                              {d.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {d.restaurant_name} · {d.cuisine}
                          </div>
                          <div className="flex items-center gap-2.5 mt-1.5">
                            <span className="font-mono text-xs font-bold text-zinc-900 tabular-nums">
                              ₹{d.price}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md">
                              <Star className="w-2.5 h-2.5 fill-emerald-600 text-emerald-600" />
                              {d.rating.toFixed(1)}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-500 tabular-nums">
                              <Clock className="w-2.5 h-2.5" />
                              {d.eta_minutes}m
                            </span>
                            <SpiceBars level={d.spice_level} />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onQuickAddDish(d.id)}
                          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-twiggy-200 text-twiggy-600 hover:bg-twiggy-500 hover:text-white hover:border-twiggy-500 hover:shadow-glow text-[11px] font-bold uppercase tracking-wide active:scale-95 transition-all"
                        >
                          <Plus className="w-3 h-3 stroke-[2.75]" />
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6 pb-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex animate-fade-up ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="max-w-[80%] rounded-2xl rounded-br-md bg-gradient-to-br from-twiggy-500 to-orange-600 text-white px-4 py-2.5 text-[13.5px] font-medium shadow-glow leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : (
                  <div className="max-w-[94%] w-full">
                    <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-twiggy-500 to-amber-500 text-white flex items-center justify-center shadow-sm">
                          <Sparkles className="w-3.5 h-3.5" />
                        </span>
                        <span className="font-display text-xs font-bold text-zinc-900">
                          Twiggy Genie
                        </span>
                      </div>
                      {msg.metrics && (
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400">
                          <span className="px-1.5 py-0.5 rounded bg-white/80 border border-stone-200/80">
                            {msg.metrics.latency_ms}ms
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/80 border border-stone-200/80">
                            ${msg.metrics.estimated_cost_usd.toFixed(5)}
                          </span>
                        </div>
                      )}
                    </div>
                    <ToolTraceCard trace={msg.tool_trace} />
                    {msg.content && (
                      <div className="rounded-2xl rounded-tl-md bg-white border border-stone-200/90 px-4 py-3.5 shadow-card genie-prose">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {streaming && (
              <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-white border border-stone-200/90 shadow-soft text-xs font-medium text-zinc-600 animate-soft-pop">
                <Loader2 className="w-3.5 h-3.5 text-twiggy-500 animate-spin" />
                <span>{statusText || "Calling Twiggy MCP tools..."}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Floating Elevated Composer Dock */}
      <div className="px-4 sm:px-7 pb-4 pt-2 bg-gradient-to-t from-[#FAF7F2] via-[#FAF7F2]/92 to-transparent shrink-0">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-end gap-2 rounded-[22px] border border-stone-200/95 bg-white px-3 py-2.5 shadow-dock focus-within:ring-4 focus-within:ring-twiggy-400/15 focus-within:border-twiggy-400 transition-all">
            {voiceSupported && (
              <button
                type="button"
                onClick={onToggleMic}
                title={listening ? "Stop listening" : "Voice order (speech-to-text)"}
                className={`p-2.5 rounded-2xl transition-all shrink-0 ${
                  listening
                    ? "bg-red-500 text-white shadow-md animate-pulse"
                    : "bg-stone-100 text-zinc-600 hover:bg-twiggy-50 hover:text-twiggy-600"
                }`}
              >
                {listening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}

            <textarea
              rows={1}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                listening
                  ? "Listening… speak your order clearly"
                  : languageMode === "hinglish"
                  ? "Bolo kya khana hai? e.g. 'spicy paneer under 300'…"
                  : "Ask Genie: 'spicy veg under ₹300 in 30 mins', 'make it two', 'yes confirm'…"
              }
              className="flex-1 resize-none bg-transparent text-[13.5px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none max-h-28 py-2 px-1"
            />

            <button
              type="button"
              onClick={onToggleSpeak}
              title={speakEnabled ? "Mute voice replies" : "Read replies aloud (TTS)"}
              className={`p-2.5 rounded-2xl transition shrink-0 ${
                speakEnabled
                  ? "bg-twiggy-50 text-twiggy-600 border border-twiggy-200"
                  : "text-zinc-400 hover:bg-stone-100 hover:text-zinc-600"
              }`}
            >
              {speakEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              disabled={!input.trim() || streaming}
              onClick={() => onSend()}
              aria-label="Send message"
              className="p-2.5 rounded-2xl bg-gradient-to-br from-twiggy-500 to-orange-600 hover:from-twiggy-600 hover:to-orange-700 text-white shadow-glow disabled:shadow-none disabled:opacity-35 active:scale-95 transition-all shrink-0"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>

          <div className="flex items-center justify-between mt-2.5 px-2 text-[11px]">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-white/90 border border-stone-200/80 shadow-sm">
              {(["auto", "en", "hinglish"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onLanguageChange(m)}
                  className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold transition ${
                    languageMode === m
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  {m === "auto" ? "Auto" : m === "en" ? "EN" : "Hinglish"}
                </button>
              ))}
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-zinc-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Always previews &amp; asks confirmation before ordering
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
