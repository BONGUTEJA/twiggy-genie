"use client";

import { Check, Clock, Package, Radio, XCircle } from "lucide-react";
import type { OrderStatus, OrderView } from "@/lib/types";

const STEPS: { key: OrderStatus; label: string }[] = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Cooking" },
  { key: "OUT_FOR_DELIVERY", label: "On way" },
  { key: "DELIVERED", label: "Delivered" },
];

const CANCELLABLE = new Set<OrderStatus>(["PLACED", "ACCEPTED", "PREPARING"]);

export function OrderTracker({
  orders,
  onCancel,
  busy,
}: {
  orders: OrderView[];
  onCancel: (orderId: string) => void;
  busy: boolean;
}) {
  if (!orders || orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center h-full px-6">
        <div className="w-16 h-16 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center mb-4">
          <Package className="w-7 h-7 text-zinc-400" />
        </div>
        <h3 className="font-display font-bold text-base text-zinc-900">
          No orders yet
        </h3>
        <p className="text-xs text-zinc-500 mt-1.5 max-w-[220px] leading-relaxed">
          Confirm a preview and live SSE delivery updates will stream here in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-y-auto px-3.5 py-3 space-y-3 h-full">
      {orders.map((order) => {
        const isCancelled = order.status === "CANCELLED";
        const isDelivered = order.status === "DELIVERED";
        const isLive = !isCancelled && !isDelivered;
        const activeIdx = STEPS.findIndex((s) => s.key === order.status);

        return (
          <div
            key={order.id}
            className={`rounded-2xl border bg-white p-3.5 space-y-3 shadow-soft animate-soft-pop ${
              isLive ? "border-twiggy-200/90" : "border-stone-200/90"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-zinc-900">
                    {order.id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wide ${
                      isCancelled
                        ? "bg-red-50 text-red-700"
                        : isDelivered
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-twiggy-50 text-twiggy-700"
                    }`}
                  >
                    {isLive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-twiggy-500 animate-pulse" />
                    )}
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="font-display text-xs font-bold text-zinc-800 mt-1 truncate">
                  {order.restaurant_name}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-xs font-extrabold tabular-nums text-zinc-900">
                  ₹{order.total_amount}
                </div>
                <div className="text-[10px] text-zinc-500 flex items-center justify-end gap-0.5 mt-0.5">
                  <Clock className="w-2.5 h-2.5" /> {order.eta_minutes}m
                </div>
              </div>
            </div>

            {/* Connected Progress Track */}
            {isCancelled ? (
              <div className="flex items-center gap-2 text-[11px] font-medium text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                Order was cancelled.
              </div>
            ) : (
              <div className="relative pt-1 pb-0.5">
                <div className="absolute top-[11px] left-3 right-3 h-0.5 bg-stone-200 rounded-full" />
                <div
                  className="absolute top-[11px] left-3 h-0.5 bg-emerald-500 rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.max(0, (activeIdx / (STEPS.length - 1)) * 88)}%`,
                  }}
                />
                <div className="relative flex justify-between">
                  {STEPS.map((step, idx) => {
                    const done = idx < activeIdx || isDelivered;
                    const active = idx === activeIdx && !isDelivered;
                    return (
                      <div key={step.key} className="flex flex-col items-center gap-1.5">
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center transition-all duration-500 ${
                            done
                              ? "bg-emerald-500 text-white shadow-sm"
                              : active
                              ? "bg-twiggy-500 text-white ring-4 ring-twiggy-100"
                              : "bg-white border-2 border-stone-200"
                          }`}
                        >
                          {done ? (
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          ) : active ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          ) : null}
                        </span>
                        <span
                          className={`text-[9.5px] font-semibold ${
                            done || active ? "text-zinc-900" : "text-zinc-400"
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live SSE feed note */}
            {order.status_history?.length > 0 && (
              <div className="text-[11px] text-zinc-600 flex items-center gap-2 bg-stone-50 border border-stone-200/60 rounded-xl px-2.5 py-2">
                <Radio
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isLive ? "text-emerald-600 animate-pulse" : "text-zinc-400"
                  }`}
                />
                <span className="truncate">
                  {order.status_history[order.status_history.length - 1].note}
                </span>
              </div>
            )}

            {/* Items */}
            <div className="text-[11px] text-zinc-600 space-y-1 pt-2 receipt-divider">
              {order.items.map((it) => (
                <div key={it.dish_id} className="flex justify-between gap-2">
                  <span className="truncate font-medium">
                    {it.quantity}× {it.dish_name}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    ₹{it.line_total}
                  </span>
                </div>
              ))}
            </div>

            {CANCELLABLE.has(order.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onCancel(order.id)}
                className="w-full py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-semibold transition"
              >
                Cancel Order
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
