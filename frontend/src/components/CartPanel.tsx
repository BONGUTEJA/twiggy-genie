"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import type { CartView, OrderPreview } from "@/lib/types";

interface CartPanelProps {
  cart: CartView | null;
  preview: OrderPreview | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onPlaceOrder: (confirmationId: string, confirmHighValue: boolean) => void;
  onDismissPreview: () => void;
}

function VegDot({ vegType }: { vegType: string }) {
  const color =
    vegType === "veg"
      ? "border-emerald-600"
      : vegType === "egg"
      ? "border-amber-500"
      : "border-red-600";
  const fill =
    vegType === "veg"
      ? "bg-emerald-600"
      : vegType === "egg"
      ? "bg-amber-500"
      : "bg-red-600";
  return (
    <span
      className={`inline-flex items-center justify-center w-3.5 h-3.5 border rounded-[3px] bg-white shrink-0 ${color}`}
      title={vegType}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${fill}`} />
    </span>
  );
}

function ExpiryCountdown({ expiresAt }: { expiresAt: string }) {
  const [secsLeft, setSecsLeft] = useState<number>(() =>
    Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    const id = setInterval(() => {
      setSecsLeft(
        Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000))
      );
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const mins = Math.floor(secsLeft / 60);
  const secs = secsLeft % 60;
  return (
    <span
      className={`font-mono font-bold tabular-nums ${
        secsLeft < 45 ? "text-red-600" : "text-emerald-700"
      }`}
    >
      {mins}:{String(secs).padStart(2, "0")}
    </span>
  );
}

export function CartPanel({
  cart,
  preview,
  busy,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onPlaceOrder,
  onDismissPreview,
}: CartPanelProps) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="flex flex-col h-full justify-between p-5">
        <div className="flex-1 flex flex-col items-center justify-center text-center">
          <div className="relative mb-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-twiggy-50 to-amber-50 border border-twiggy-100 shadow-soft flex items-center justify-center">
              <ShoppingBag className="w-7 h-7 text-twiggy-500" />
            </div>
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm ring-2 ring-white">
              <ShieldCheck className="w-3.5 h-3.5" />
            </span>
          </div>
          <h3 className="font-display font-bold text-base text-zinc-900">
            Your cart is empty
          </h3>
          <p className="text-xs text-zinc-500 mt-1.5 max-w-[230px] leading-relaxed">
            Ask Genie for dishes or tap <strong className="text-zinc-700">+ Add</strong> on a safe pick — updates sync live over MCP.
          </p>
        </div>

        {/* Subtle trust card at bottom */}
        <div className="rounded-2xl bg-stone-50/90 border border-stone-200/80 p-3.5 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
            Protected Checkout
          </div>
          {[
            "Allergen & diet enforced in code",
            "Single-use confirmation_id required",
            "Extra confirm step above ₹2,000",
          ].map((line) => (
            <div key={line} className="flex items-center gap-2 text-[11px] text-zinc-600">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{line}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const canPlace =
    preview &&
    (!preview.requires_high_value_ack || highValueChecked) &&
    cart.restaurant_is_open !== false;

  return (
    <div className="flex flex-col h-full">
      {/* Restaurant header */}
      <div className="px-4 py-3.5 border-b border-stone-200/80 bg-gradient-to-r from-stone-50 to-white">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-zinc-900 truncate">
              {cart.restaurant_name}
            </h3>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mt-1 flex-wrap">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white border border-stone-200 font-medium text-zinc-700">
                <Clock className="w-3 h-3 text-twiggy-500" />
                {cart.eta_minutes} min
              </span>
              <span className="text-zinc-400">·</span>
              <span>{cart.distance_km} km</span>
              <span className="text-zinc-400">·</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  cart.restaurant_is_open ? "text-emerald-600" : "text-red-600"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    cart.restaurant_is_open ? "bg-emerald-500" : "bg-red-500"
                  }`}
                />
                {cart.restaurant_is_open ? "Open" : "Closed"}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClearCart}
            title="Clear cart"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-red-600 hover:bg-red-50 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
        {cart.items.map((item) => (
          <div
            key={item.dish_id}
            className="flex items-start justify-between gap-2.5 p-3 rounded-2xl bg-white border border-stone-200/80 shadow-soft animate-soft-pop"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <VegDot vegType={item.veg_type} />
                <span className="text-xs font-bold text-zinc-900 truncate">
                  {item.dish_name}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-1.5">
                <span className="font-mono font-medium">₹{item.unit_price}</span>
                {item.spice_level > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-twiggy-600 font-semibold">
                    <Flame className="w-2.5 h-2.5" />
                    {item.spice_level}/5
                  </span>
                )}
                {item.jain_friendly && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[9.5px] font-bold uppercase tracking-wide">
                    Jain
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div className="inline-flex items-center rounded-xl border border-twiggy-200/80 bg-twiggy-50/60 overflow-hidden">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                  className="p-1.5 text-twiggy-700 hover:bg-twiggy-100 disabled:opacity-40 transition"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="px-2 text-xs font-bold font-mono text-twiggy-800 tabular-nums">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                  className="p-1.5 text-twiggy-700 hover:bg-twiggy-100 disabled:opacity-40 transition"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <span className="font-mono text-xs font-bold text-zinc-900 tabular-nums">
                ₹{item.line_total}
              </span>
            </div>
          </div>
        ))}

        {/* Warnings */}
        {cart.warnings.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {cart.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200/90 text-[11px] text-amber-900"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span className="leading-snug">{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Active Confirmation Preview Card */}
        {preview && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/60 border border-emerald-200 shadow-soft space-y-2 animate-soft-pop">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                Confirmation Locked
              </span>
              <div className="flex items-center gap-2">
                <ExpiryCountdown expiresAt={preview.expires_at} />
                <button
                  type="button"
                  onClick={() => {
                    setHighValueChecked(false);
                    onDismissPreview();
                  }}
                  className="text-[10px] font-semibold text-emerald-700 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-emerald-200/70 text-[10.5px] font-mono text-emerald-900 truncate">
              {preview.confirmation_id}
            </div>
            {preview.requires_high_value_ack && (
              <label className="flex items-start gap-2 text-[11px] text-amber-950 bg-amber-50 border border-amber-300/80 rounded-xl p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={highValueChecked}
                  onChange={(e) => setHighValueChecked(e.target.checked)}
                  className="mt-0.5 accent-twiggy-600"
                />
                <span>
                  I confirm placing this high-value order of{" "}
                  <strong>₹{preview.cart.total_amount}</strong> (above ₹
                  {preview.high_value_threshold}).
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Receipt Totals & CTA */}
      <div className="border-t border-stone-200/80 bg-white px-4 py-3.5 space-y-3">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200/70 text-[11px] text-zinc-600">
          <MapPin className="w-3.5 h-3.5 text-twiggy-500 shrink-0" />
          <span className="truncate font-medium">{cart.delivery_address}</span>
        </div>

        <div className="space-y-1.5 text-xs text-zinc-600">
          <div className="flex justify-between">
            <span>Item total</span>
            <span className="font-mono tabular-nums">₹{cart.subtotal}</span>
          </div>
          <div className="flex justify-between">
            <span>Delivery partner fee</span>
            <span className="font-mono tabular-nums">
              {cart.delivery_fee === 0 ? (
                <span className="text-emerald-600 font-bold">FREE</span>
              ) : (
                `₹${cart.delivery_fee}`
              )}
            </span>
          </div>
          <div className="flex justify-between">
            <span>GST (5%)</span>
            <span className="font-mono tabular-nums">₹{cart.taxes}</span>
          </div>
          <div className="flex justify-between pt-2.5 receipt-divider text-sm font-extrabold text-zinc-900">
            <span className="font-display">To Pay</span>
            <span className="font-mono tabular-nums">₹{cart.total_amount}</span>
          </div>
        </div>

        {!preview ? (
          <button
            type="button"
            disabled={busy || cart.restaurant_is_open === false}
            onClick={onPreviewOrder}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 hover:from-twiggy-600 hover:to-orange-700 text-white text-xs font-bold shadow-glow active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {busy ? "Verifying guardrails…" : "Preview Order & Lock Confirmation"}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !canPlace}
            onClick={() => {
              onPlaceOrder(preview.confirmation_id, highValueChecked);
              setHighValueChecked(false);
            }}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-md active:scale-[0.99] transition-all disabled:opacity-45"
          >
            {busy
              ? "Placing order…"
              : `Confirm & Pay ₹${cart.total_amount}`}
          </button>
        )}
      </div>
    </div>
  );
}
