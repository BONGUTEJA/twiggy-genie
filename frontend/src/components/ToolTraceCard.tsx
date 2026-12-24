"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { ToolTraceEntry } from "@/lib/types";

const BADGE_STYLE: Record<string, { label: string; cls: string }> = {
  ALLERGEN_CONFLICT: {
    label: "Allergen Blocked",
    cls: "bg-red-50 text-red-700 border-red-200",
  },
  DIET_VIOLATION: {
    label: "Diet Blocked",
    cls: "bg-red-50 text-red-700 border-red-200",
  },
  RESTAURANT_CLOSED: {
    label: "Closed Blocked",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  INJECTION_NEUTRALIZED: {
    label: "Injection Neutralized",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  HIGH_VALUE_WARNING: {
    label: "> ₹2,000 Guard",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  HIGH_VALUE_ACK_REQUIRED: {
    label: "Re-confirm Required",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  INVALID_CONFIRMATION_ID: {
    label: "Invalid Confirmation",
    cls: "bg-red-50 text-red-700 border-red-200",
  },
  MISSING_CONFIRMATION_ID: {
    label: "Confirmation Required",
    cls: "bg-red-50 text-red-700 border-red-200",
  },
  CONFIRMATION_EXPIRED: {
    label: "Preview Expired",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CONFIRMATION_ALREADY_USED: {
    label: "Already Used",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CART_MODIFIED_AFTER_PREVIEW: {
    label: "Cart Changed",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

export function ToolTraceCard({ trace }: { trace: ToolTraceEntry[] }) {
  const [open, setOpen] = useState(false);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  if (!trace || trace.length === 0) return null;

  const totalMs = trace.reduce((acc, t) => acc + (t.latency_ms || 0), 0);
  const guardrails = Array.from(
    new Set(trace.map((t) => t.guardrail).filter((g): g is string => Boolean(g)))
  );
  const hasPending = trace.some((t) => t.pending);

  return (
    <div className="mb-2.5 rounded-2xl border border-stone-200/90 bg-white/95 overflow-hidden shadow-soft">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-xs text-zinc-600 hover:bg-stone-50/90 transition"
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-zinc-900 text-emerald-400 shrink-0">
            {hasPending ? (
              <Loader2 className="w-3 h-3 text-twiggy-400 animate-spin" />
            ) : (
              <Terminal className="w-3 h-3" />
            )}
          </span>
          <span className="font-semibold text-zinc-900">
            {trace.length} MCP call{trace.length > 1 ? "s" : ""}
          </span>
          <span className="text-[11px] font-mono text-zinc-400 inline-flex items-center gap-0.5">
            <Clock className="w-3 h-3" />
            {totalMs}ms
          </span>

          {/* Preview pills of tools called */}
          <div className="hidden sm:flex items-center gap-1">
            {trace.slice(0, 3).map((t, i) => (
              <span
                key={`${t.tool}-${i}`}
                className="px-1.5 py-0.5 rounded-md bg-stone-100 text-zinc-600 font-mono text-[10px]"
              >
                {t.tool}
              </span>
            ))}
            {trace.length > 3 && (
              <span className="text-[10px] text-zinc-400 font-mono">
                +{trace.length - 3}
              </span>
            )}
          </div>

          {guardrails.map((g) => {
            const meta = BADGE_STYLE[g] || {
              label: g,
              cls: "bg-stone-100 text-stone-700 border-stone-200",
            };
            const isSafe = g === "INJECTION_NEUTRALIZED";
            return (
              <span
                key={g}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${meta.cls}`}
              >
                {isSafe ? (
                  <ShieldCheck className="w-2.5 h-2.5" />
                ) : (
                  <ShieldAlert className="w-2.5 h-2.5" />
                )}
                {meta.label}
              </span>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 shrink-0">
          {open ? "Hide" : "Inspect"}
          {open ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-stone-200/80 divide-y divide-stone-100 bg-stone-50/70">
          {trace.map((t, idx) => {
            const isExp = expandedIdx === idx;
            const gMeta = t.guardrail ? BADGE_STYLE[t.guardrail] : null;
            return (
              <div key={t.call_id || `${t.tool}-${idx}`} className="text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedIdx(isExp ? null : idx)}
                  className="w-full flex items-start justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-stone-100/80 transition"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-white border border-stone-200 text-[9px] font-mono font-bold text-zinc-500 shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {t.pending ? (
                          <Loader2 className="w-3 h-3 text-twiggy-500 animate-spin" />
                        ) : t.ok ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <ShieldAlert className="w-3 h-3 text-red-600" />
                        )}
                        <code className="font-mono font-semibold text-zinc-900">
                          {t.tool}()
                        </code>
                        {gMeta && (
                          <span
                            className={`px-1.5 py-0 rounded-full border text-[10px] font-semibold ${gMeta.cls}`}
                          >
                            {gMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                        {t.pending ? "Executing on /mcp..." : t.result_summary}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-zinc-400 shrink-0 font-mono bg-white border border-stone-200/70 rounded px-1.5 py-0.5">
                    {t.pending ? "..." : `${t.latency_ms}ms`}
                  </span>
                </button>
                {isExp && (
                  <div className="px-3.5 pb-3 pt-1.5 grid sm:grid-cols-2 gap-2 bg-white border-t border-stone-100">
                    <div>
                      <div className="text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">
                        Arguments
                      </div>
                      <pre className="p-2.5 rounded-xl bg-zinc-950 text-amber-200 font-mono text-[10.5px] overflow-x-auto max-h-44">
                        {JSON.stringify(t.args, null, 2)}
                      </pre>
                    </div>
                    {t.result && (
                      <div>
                        <div className="text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">
                          MCP Output
                        </div>
                        <pre className="p-2.5 rounded-xl bg-zinc-950 text-emerald-300 font-mono text-[10.5px] overflow-x-auto max-h-44">
                          {JSON.stringify(t.result, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
