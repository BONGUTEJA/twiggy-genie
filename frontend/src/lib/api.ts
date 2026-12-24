import type {
  CartView,
  ChatMessage,
  ConversationSummary,
  DietType,
  GuardrailEvent,
  OrderPreview,
  OrderView,
  SuggestionsResponse,
  ToolTraceEntry,
  UserProfile,
} from "./types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

export const TOKEN_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const tok = token ?? getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (tok) headers["Authorization"] = `Bearer ${tok}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") msg = data.detail;
      else if (data.detail && typeof data.detail === "object") {
        msg = data.detail.message || JSON.stringify(data.detail);
        code = data.detail.code;
      } else if (data.message) msg = data.message;
    } catch {
      // ignore non-json error
    }
    throw new ApiError(res.status, msg, code);
  }
  return res.json() as Promise<T>;
}

export const api = {
  signup: (body: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) => request<{ token: string; user: UserProfile }>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(body),
  }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  getMe: () => request<{ user: UserProfile }>("/api/auth/me"),

  updateProfile: (body: Partial<UserProfile>) =>
    request<{ user: UserProfile }>("/api/auth/me", {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  getSuggestions: () => request<SuggestionsResponse>("/api/suggestions"),

  getCart: () => request<CartView>("/api/cart"),

  addToCart: (dish_id: string, quantity = 1, replace_other_restaurant = false) =>
    request<CartView>(
      `/api/cart/items?replace_other_restaurant=${replace_other_restaurant}`,
      {
        method: "POST",
        body: JSON.stringify({ dish_id, quantity }),
      }
    ),

  updateCartItem: (dish_id: string, quantity: number) =>
    request<CartView>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: "PUT",
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<CartView>("/api/cart", { method: "DELETE" }),

  previewOrder: () => request<OrderPreview>("/api/orders/preview", { method: "POST" }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    request<OrderView>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  listOrders: () => request<{ orders: OrderView[] }>("/api/orders"),

  cancelOrder: (order_id: string) =>
    request<OrderView>(`/api/orders/${encodeURIComponent(order_id)}/cancel`, {
      method: "POST",
    }),

  getGuardrailEvents: () => request<{ events: GuardrailEvent[] }>("/api/guardrails/events"),

  listConversations: () => request<{ conversations: ConversationSummary[] }>("/api/conversations"),

  getMessages: (conversation_id: string) =>
    request<{
      conversation: ConversationSummary;
      messages: { id: number; role: "user" | "assistant"; content: string; tool_trace: ToolTraceEntry[]; created_at: string }[];
    }>(`/api/conversations/${encodeURIComponent(conversation_id)}/messages`),
};

export interface StreamCallbacks {
  onMeta?: (conversationId: string) => void;
  onStatus?: (text: string) => void;
  onToolStart?: (evt: { call_id: string; tool: string; args: Record<string, unknown> }) => void;
  onToolEnd?: (evt: ToolTraceEntry) => void;
  onCartUpdate?: (cart: CartView) => void;
  onPreviewUpdate?: (preview: OrderPreview) => void;
  onOrderUpdate?: (order: OrderView) => void;
  onToken?: (text: string) => void;
  onDone?: (evt: {
    reply: string;
    tool_trace: ToolTraceEntry[];
    cart: CartView;
    preview: OrderPreview | null;
    order: OrderView | null;
    metrics: ChatMessage["metrics"];
  }) => void;
  onError?: (message: string) => void;
}

export async function streamChatTurn(
  payload: {
    message: string;
    conversation_id?: string | null;
    language_mode: "auto" | "en" | "hinglish";
  },
  callbacks: StreamCallbacks
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    let msg = `Chat stream failed (${res.status})`;
    try {
      const data = await res.json();
      msg = data.detail || data.message || msg;
    } catch {
      // ignore
    }
    callbacks.onError?.(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx: number;
    while ((sepIdx = buffer.indexOf("\n\n")) !== -1) {
      const rawBlock = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (!rawBlock.startsWith("data:")) continue;
      const jsonStr = rawBlock.replace(/^data:\s*/, "");
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr);
        switch (evt.type) {
          case "meta":
            callbacks.onMeta?.(evt.conversation_id);
            break;
          case "status":
            callbacks.onStatus?.(evt.text);
            break;
          case "tool_start":
            callbacks.onToolStart?.(evt);
            break;
          case "tool_end":
            callbacks.onToolEnd?.(evt);
            break;
          case "cart_update":
            callbacks.onCartUpdate?.(evt.cart);
            break;
          case "preview_update":
            callbacks.onPreviewUpdate?.(evt.preview);
            break;
          case "order_update":
            callbacks.onOrderUpdate?.(evt.order);
            break;
          case "token":
            callbacks.onToken?.(evt.text);
            break;
          case "done":
            callbacks.onDone?.(evt);
            break;
          case "error":
            callbacks.onError?.(evt.message);
            break;
        }
      } catch {
        // ignore malformed keepalive lines
      }
    }
  }
}
