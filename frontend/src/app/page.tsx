"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  History,
  MessageSquarePlus,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  UtensilsCrossed,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { CartPanel } from "@/components/CartPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { OrderTracker } from "@/components/OrderTracker";
import { ProfileModal } from "@/components/ProfileModal";
import { useVoice } from "@/hooks/useVoice";
import {
  API_BASE,
  api,
  getStoredToken,
  setStoredToken,
  streamChatTurn,
} from "@/lib/api";
import type {
  CartView,
  ChatMessage,
  ConversationSummary,
  GuardrailEvent,
  OrderPreview,
  OrderView,
  SuggestionsResponse,
  ToolTraceEntry,
  UserProfile,
} from "@/lib/types";

const CUISINE_CHIPS = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Desserts",
];

export default function HomePage() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse | null>(null);
  const [guardrailEvents, setGuardrailEvents] = useState<GuardrailEvent[]>([]);

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [panelBusy, setPanelBusy] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [rightTab, setRightTab] = useState<"cart" | "orders">("cart");
  const [mobilePane, setMobilePane] = useState<"chat" | "side">("chat");
  const [languageMode, setLanguageMode] = useState<"auto" | "en" | "hinglish">("auto");
  const [profileModal, setProfileModal] = useState<null | "profile" | "mcp">(null);

  const sseSourcesRef = useRef<Map<string, EventSource>>(new Map());
  const voice = useVoice(languageMode);

  const showToast = useCallback((text: string, type: "ok" | "err" = "ok") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const [c, o, convs, sug, gev] = await Promise.all([
      api.getCart(),
      api.listOrders(),
      api.listConversations(),
      api.getSuggestions(),
      api.getGuardrailEvents(),
    ]);
    setCart(c);
    setOrders(o.orders);
    setConversations(convs.conversations);
    setSuggestions(sug);
    setGuardrailEvents(gev.events);
  }, []);

  // Subscribe to SSE live order updates for active orders (G3)
  useEffect(() => {
    const token = getStoredToken();
    if (!token || !user) return;

    const active = orders.filter(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    const sources = sseSourcesRef.current;

    for (const order of active) {
      if (sources.has(order.id)) continue;
      const es = new EventSource(
        `${API_BASE}/api/orders/${encodeURIComponent(order.id)}/stream?token=${encodeURIComponent(token)}`
      );
      es.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          setOrders((prev) =>
            prev.map((item) => {
              if (item.id !== (data.order_id || data.id)) return item;
              const nextStatus = data.status || item.status;
              return {
                ...item,
                status: nextStatus,
                updated_at: data.updated_at || item.updated_at,
                status_history: data.status_history || item.status_history,
              };
            })
          );
          if (data.status === "DELIVERED" || data.status === "CANCELLED") {
            es.close();
            sources.delete(order.id);
          }
        } catch {
          // ignore keepalive
        }
      };
      es.onerror = () => {
        es.close();
        sources.delete(order.id);
      };
      sources.set(order.id, es);
    }
  }, [orders, user]);

  useEffect(() => {
    return () => {
      sseSourcesRef.current.forEach((es) => es.close());
      sseSourcesRef.current.clear();
    };
  }, []);

  // Initial session hydration
  useEffect(() => {
    const tok = getStoredToken();
    if (!tok) {
      setBooting(false);
      return;
    }
    api
      .getMe()
      .then(async (res) => {
        setUser(res.user);
        await refreshWorkspace();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setBooting(false));
  }, [refreshWorkspace]);

  const handleAuthenticated = async (u: UserProfile) => {
    setUser(u);
    await refreshWorkspace();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    sseSourcesRef.current.forEach((es) => es.close());
    sseSourcesRef.current.clear();
    setStoredToken(null);
    setUser(null);
    setMessages([]);
    setActiveConvId(null);
    setCart(null);
    setOrders([]);
    setPreview(null);
    setProfileModal(null);
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
  };

  const handleLoadConversation = async (convId: string) => {
    const data = await api.getMessages(convId);
    setActiveConvId(convId);
    setMessages(
      data.messages.map((m) => ({
        id: String(m.id),
        role: m.role,
        content: m.content,
        tool_trace: m.tool_trace || [],
        created_at: m.created_at,
      }))
    );
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || streaming || !user) return;
    setInput("");
    setStreaming(true);
    setStatusText("Connecting to Twiggy MCP…");

    const userMsgId = `u_${Date.now()}`;
    const asstMsgId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text, tool_trace: [] },
      { id: asstMsgId, role: "assistant", content: "", tool_trace: [] },
    ]);

    let finalSpoken = "";

    await streamChatTurn(
      { message: text, conversation_id: activeConvId, language_mode: languageMode },
      {
        onMeta: (cid) => setActiveConvId(cid),
        onStatus: (s) => setStatusText(s),
        onToolStart: (evt) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id !== asstMsgId
                ? m
                : {
                    ...m,
                    tool_trace: [
                      ...m.tool_trace,
                      {
                        call_id: evt.call_id,
                        tool: evt.tool,
                        args: evt.args,
                        result_summary: "",
                        ok: true,
                        latency_ms: 0,
                        pending: true,
                      },
                    ],
                  }
            )
          );
        },
        onToolEnd: (evt: ToolTraceEntry) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id !== asstMsgId
                ? m
                : {
                    ...m,
                    tool_trace: m.tool_trace.map((t) =>
                      t.call_id === evt.call_id ? { ...evt, pending: false } : t
                    ),
                  }
            )
          );
        },
        onCartUpdate: (c) => {
          setCart(c);
          setPreview(null);
        },
        onPreviewUpdate: (p) => {
          setPreview(p);
          setRightTab("cart");
        },
        onOrderUpdate: (o) => {
          setOrders((prev) => {
            const exists = prev.some((x) => x.id === o.id);
            return exists ? prev.map((x) => (x.id === o.id ? o : x)) : [o, ...prev];
          });
          setPreview(null);
          setRightTab("orders");
        },
        onToken: (tok) => {
          finalSpoken += tok;
          setMessages((prev) =>
            prev.map((m) =>
              m.id !== asstMsgId ? m : { ...m, content: m.content + tok }
            )
          );
        },
        onDone: (evt) => {
          setCart(evt.cart);
          setMessages((prev) =>
            prev.map((m) =>
              m.id !== asstMsgId
                ? m
                : {
                    ...m,
                    content: evt.reply,
                    tool_trace: evt.tool_trace,
                    metrics: evt.metrics,
                  }
            )
          );
          if (finalSpoken || evt.reply) voice.speak(evt.reply);
          refreshWorkspace().catch(() => {});
        },
        onError: (errMsg) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id !== asstMsgId
                ? m
                : { ...m, content: `**Error:** ${errMsg}` }
            )
          );
          showToast(errMsg, "err");
        },
      }
    );

    setStreaming(false);
    setStatusText("");
  };

  const handleToggleMic = () => {
    if (voice.listening) {
      voice.stopListening();
    } else {
      voice.startListening((transcript, isFinal) => {
        setInput(transcript);
        if (isFinal && transcript) {
          handleSend(transcript);
        }
      });
    }
  };

  const handleQuickAddDish = async (dishId: string) => {
    setPanelBusy(true);
    try {
      const updated = await api.addToCart(dishId, 1, false);
      setCart(updated);
      setPreview(null);
      setRightTab("cart");
      showToast("Added to cart");
    } catch (err: any) {
      if (err?.code === "DIFFERENT_RESTAURANT") {
        const updated = await api.addToCart(dishId, 1, true);
        setCart(updated);
        setPreview(null);
        setRightTab("cart");
        showToast("Switched cart to new restaurant");
      } else {
        showToast(err?.message || "Blocked by guardrail", "err");
      }
    } finally {
      setPanelBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setPanelBusy(true);
    try {
      const updated = await api.updateCartItem(dishId, Math.max(0, qty));
      setCart(updated);
      setPreview(null);
    } catch (err: any) {
      showToast(err?.message || "Failed to update cart", "err");
    } finally {
      setPanelBusy(false);
    }
  };

  const handleClearCart = async () => {
    setPanelBusy(true);
    try {
      const updated = await api.clearCart();
      setCart(updated);
      setPreview(null);
    } finally {
      setPanelBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    setPanelBusy(true);
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setCart(p.cart);
      showToast("Confirmation ID locked");
    } catch (err: any) {
      showToast(err?.message || "Preview blocked", "err");
    } finally {
      setPanelBusy(false);
    }
  };

  const handlePlaceOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    setPanelBusy(true);
    try {
      const o = await api.placeOrder(confirmationId, confirmHighValue);
      setOrders((prev) => [o, ...prev]);
      setPreview(null);
      await refreshWorkspace();
      setRightTab("orders");
      showToast(`Order ${o.id} placed!`);
    } catch (err: any) {
      showToast(err?.message || "Order blocked", "err");
    } finally {
      setPanelBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setPanelBusy(true);
    try {
      const updated = await api.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      showToast(`Order ${orderId} cancelled`);
    } catch (err: any) {
      showToast(err?.message || "Cannot cancel order", "err");
    } finally {
      setPanelBusy(false);
    }
  };

  const handleSaveProfile = async (patch: Partial<UserProfile>) => {
    const res = await api.updateProfile(patch);
    setUser(res.user);
    await refreshWorkspace();
    showToast("Safety profile updated");
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center genie-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-twiggy-500 to-orange-600 text-white flex items-center justify-center shadow-glow animate-pulse">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <span className="font-display text-xs font-semibold text-zinc-500 tracking-wide">
            Starting Twiggy Genie…
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="h-screen flex flex-col bg-[#FAF7F2] overflow-hidden">
      {/* Sleek Translucent Navbar */}
      <header className="h-[60px] shrink-0 border-b border-stone-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-5 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-twiggy-500 via-orange-500 to-amber-500 text-white flex items-center justify-center shadow-glow shrink-0">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-[15px] tracking-tight text-zinc-900">
                Twiggy Genie
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                MCP Live
              </span>
            </div>
            <div className="text-[10.5px] text-zinc-500 truncate hidden sm:block">
              {user.city} · Streamable HTTP{" "}
              <span className="font-mono text-zinc-400">/mcp</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setProfileModal("profile")}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50/90 border border-emerald-200/90 text-emerald-900 text-[11px] font-semibold hover:bg-emerald-100/80 transition shadow-sm"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span className="uppercase tracking-wide font-bold">{user.diet}</span>
            {user.allergens.length > 0 && (
              <span className="text-red-700 font-semibold">
                · No {user.allergens.join(", ")}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setProfileModal("mcp")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 hover:border-stone-300 text-zinc-800 text-[11px] font-semibold shadow-sm transition"
          >
            <Terminal className="w-3.5 h-3.5 text-twiggy-500" />
            <span className="hidden sm:inline">MCP Client</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileModal("profile")}
            className="w-8 h-8 rounded-full bg-gradient-to-br from-twiggy-100 to-amber-100 border border-twiggy-200 text-twiggy-800 font-display font-bold text-xs flex items-center justify-center hover:ring-2 hover:ring-twiggy-300 transition"
            title={`${user.name} — Edit safety profile`}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </button>

          {/* Mobile pane toggle */}
          <button
            type="button"
            onClick={() => setMobilePane(mobilePane === "chat" ? "side" : "chat")}
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-twiggy-500 text-white text-[11px] font-bold shadow-sm"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            {cart?.item_count ? cart.item_count : ""}
          </button>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-50 animate-soft-pop">
          <div
            className={`px-4 py-2 rounded-full text-xs font-semibold shadow-dock border ${
              toast.type === "err"
                ? "bg-red-600 text-white border-red-700"
                : "bg-zinc-900 text-white border-zinc-800"
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Main 3-column workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Command Rail (desktop) */}
        <aside className="hidden xl:flex w-[268px] shrink-0 flex-col border-r border-stone-200/80 bg-white/90 p-3.5 gap-4 overflow-y-auto pb-5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 hover:from-twiggy-600 hover:to-orange-700 text-white text-xs font-bold shadow-glow active:scale-[0.98] transition-all"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New Order Chat
          </button>

          {/* Active Safety Matrix */}
          <div className="rounded-2xl border border-stone-200/90 bg-gradient-to-b from-emerald-50/60 to-white p-3 space-y-2 shadow-soft">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-800 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Active Guardrails
              </span>
              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                CODE
              </span>
            </div>
            <div className="space-y-1.5 text-[11px] text-zinc-700">
              {[
                { label: "Strict diet", val: user.diet.toUpperCase() },
                {
                  label: "Allergens",
                  val: user.allergens.length ? user.allergens.join(", ") : "None",
                },
                { label: "High-value lock", val: "> ₹2,000" },
                { label: "Prompt shield", val: "8/8 active" },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-zinc-500">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                    {row.label}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-zinc-800 truncate">
                    {row.val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Preference Memory (G2) */}
          {suggestions?.preference_memory.has_history && (
            <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50 to-orange-50/50 p-3 space-y-1.5 shadow-soft">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-amber-800">
                <Sparkles className="w-3 h-3" />
                Your Usual
              </div>
              <div className="font-display text-xs font-bold text-zinc-900 truncate">
                {suggestions.preference_memory.usual_restaurant?.restaurant_name}
              </div>
              <button
                type="button"
                onClick={() =>
                  handleSend(
                    `Order my usual from ${suggestions.preference_memory.usual_restaurant?.restaurant_name}`
                  )
                }
                className="text-[11px] font-bold text-twiggy-700 hover:text-twiggy-800 hover:underline"
              >
                Reorder usual →
              </button>
            </div>
          )}

          {/* Cuisine Explorer */}
          <div className="space-y-2">
            <div className="px-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
              Explore Cuisines
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(suggestions?.available_cuisines?.length
                ? suggestions.available_cuisines
                : CUISINE_CHIPS
              ).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    handleSend(`Show top-rated safe ${c} options under ₹${user.default_budget}`)
                  }
                  className="px-2.5 py-1 rounded-full bg-stone-50 hover:bg-twiggy-50 border border-stone-200/90 hover:border-twiggy-200 text-[11px] font-medium text-zinc-700 hover:text-twiggy-700 transition"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Conversations */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
              <History className="w-3 h-3" /> Recent Chats
            </div>
            {conversations.length === 0 ? (
              <p className="text-[11px] text-zinc-400 px-1">
                Your order threads will appear here.
              </p>
            ) : (
              <div className="space-y-0.5">
                {conversations.slice(0, 8).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleLoadConversation(c.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs truncate transition ${
                      activeConvId === c.id
                        ? "bg-twiggy-50 border border-twiggy-200/70 font-semibold text-twiggy-900"
                        : "text-zinc-600 hover:bg-stone-100 border border-transparent"
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Guardrails Audit Log */}
          <div className="mt-auto pt-3 border-t border-stone-200/80 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                <ShieldAlert className="w-3 h-3 text-emerald-600" />
                Guardrail Log
              </span>
              {guardrailEvents.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9.5px] font-bold font-mono">
                  {guardrailEvents.length}
                </span>
              )}
            </div>
            {guardrailEvents.length === 0 ? (
              <div className="rounded-xl bg-stone-50 border border-stone-200/70 px-2.5 py-2 text-[11px] text-zinc-500">
                All clear — blocked allergen, diet &amp; injection events log here live.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                {guardrailEvents.slice(0, 5).map((e) => (
                  <div
                    key={e.id}
                    className="rounded-xl bg-stone-50 border border-stone-200/80 p-2 text-[10px]"
                  >
                    <div className="font-mono font-bold text-zinc-800">{e.rule}</div>
                    <div className="text-zinc-500 truncate mt-0.5">{e.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Center Chat Panel */}
        <main
          className={`flex-1 min-w-0 flex flex-col ${
            mobilePane === "side" ? "hidden lg:flex" : "flex"
          }`}
        >
          <ChatPanel
            user={user}
            messages={messages}
            input={input}
            onInputChange={setInput}
            onSend={handleSend}
            streaming={streaming}
            statusText={statusText}
            suggestions={suggestions}
            languageMode={languageMode}
            onLanguageChange={setLanguageMode}
            voiceSupported={voice.supported}
            listening={voice.listening}
            speakEnabled={voice.speakEnabled}
            onToggleMic={handleToggleMic}
            onToggleSpeak={() => voice.setSpeakEnabled((v) => !v)}
            onQuickAddDish={handleQuickAddDish}
          />
        </main>

        {/* Right Live Cart / Order Tracker Panel */}
        <aside
          className={`w-full lg:w-[356px] shrink-0 border-l border-stone-200/80 bg-white flex flex-col min-h-0 ${
            mobilePane === "chat" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="p-2 border-b border-stone-200/80 bg-stone-50/70 shrink-0">
            <div className="grid grid-cols-2 bg-stone-200/60 p-0.5 rounded-xl gap-0.5">
              <button
                type="button"
                onClick={() => setRightTab("cart")}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-xs font-bold transition ${
                  rightTab === "cart"
                    ? "bg-white text-zinc-900 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-700"
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 text-twiggy-500" />
                Cart
                {cart?.item_count ? (
                  <span className="px-1.5 py-0 rounded-full bg-twiggy-100 text-twiggy-700 text-[10px] font-mono">
                    {cart.item_count}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => setRightTab("orders")}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-xs font-bold transition ${
                  rightTab === "orders"
                    ? "bg-white text-zinc-900 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-700"
                }`}
              >
                <Package className="w-3.5 h-3.5 text-twiggy-500" />
                Orders
                {orders.length ? (
                  <span className="px-1.5 py-0 rounded-full bg-stone-200 text-zinc-700 text-[10px] font-mono">
                    {orders.length}
                  </span>
                ) : null}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {rightTab === "cart" ? (
              <CartPanel
                cart={cart}
                preview={preview}
                busy={panelBusy}
                onUpdateQty={handleUpdateQty}
                onClearCart={handleClearCart}
                onPreviewOrder={handlePreviewOrder}
                onPlaceOrder={handlePlaceOrder}
                onDismissPreview={() => setPreview(null)}
              />
            ) : (
              <OrderTracker
                orders={orders}
                onCancel={handleCancelOrder}
                busy={panelBusy}
              />
            )}
          </div>
        </aside>
      </div>

      {profileModal && (
        <ProfileModal
          user={user}
          defaultTab={profileModal}
          onClose={() => setProfileModal(null)}
          onSave={handleSaveProfile}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
