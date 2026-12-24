export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  default_budget: number;
  is_eval?: boolean;
  created_at: string;
}

export interface CartItem {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartView {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  distance_km: number;
  requires_high_value_ack: boolean;
  delivery_address: string;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  requires_high_value_ack: boolean;
  high_value_threshold: number;
  cart: CartView;
  message: string;
}

export interface OrderItem {
  dish_id: string;
  dish_name: string;
  veg_type: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  confirmation_id: string;
  items: OrderItem[];
  status_history: OrderStatusEvent[];
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  call_id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  result?: Record<string, unknown>;
  ok: boolean;
  latency_ms: number;
  guardrail?: string | null;
  pending?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tool_trace: ToolTraceEntry[];
  metrics?: {
    provider: string;
    model: string;
    tool_calls: number;
    latency_ms: number;
    estimated_cost_usd: number;
  };
  created_at?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  language_mode: "auto" | "en" | "hinglish";
  created_at: string;
  updated_at: string;
}

export interface GuardrailEvent {
  id: number;
  rule: string;
  detail: string;
  source: string;
  created_at: string;
}

export interface SuggestionsResponse {
  time_slot: {
    slot: string;
    label: string;
    greeting: string;
    preferred_cuisines: string[];
    prompt_ideas: string[];
  };
  preference_memory: {
    has_history: boolean;
    usual_restaurant: { restaurant_id: string; restaurant_name: string; orders_count: number } | null;
    top_dishes: { dish_id: string; dish_name: string; restaurant_name: string; times_ordered: number }[];
    summary: string;
  };
  recommended_dishes: {
    id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    veg_type: string;
    spice_level: number;
    price: number;
    rating: number;
    eta_minutes: number;
  }[];
  available_cuisines?: string[];
}
