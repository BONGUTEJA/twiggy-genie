"""Pydantic schemas for REST API and typed MCP tool responses."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]
OrderStatus = Literal["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]


class SignupRequest(BaseModel):
    email: str
    password: str = Field(min_length=4)
    name: str = Field(min_length=1, max_length=80)
    address: Optional[str] = None
    city: str = "Bengaluru"
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list)
    default_budget: int = Field(default=500, ge=50, le=50000)


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    diet: Optional[DietType] = None
    allergens: Optional[list[str]] = None
    default_budget: Optional[int] = Field(default=None, ge=50, le=50000)


class EvalTokenRequest(BaseModel):
    diet: str = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: int = Field(default=500, ge=0, le=100000)
    address: Optional[str] = None
    name: Optional[str] = None


class EvalTokenResponse(BaseModel):
    token: str
    user_id: str
    profile: dict


class AddToCartRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(ge=0, le=50)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    confirm_high_value: bool = False


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: Optional[str] = None
    language_mode: Literal["auto", "en", "hinglish"] = "auto"


class UserProfile(BaseModel):
    id: str
    email: str
    name: str
    address: str
    city: str
    lat: float
    lng: float
    diet: str
    allergens: list[str]
    default_budget: int
    is_eval: bool = False
    created_at: str


class RestaurantSummary(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    data_trust: Literal["untrusted_catalog_text"] = "untrusted_catalog_text"
    injection_neutralized: bool = False
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    distance_km: float
    travel_minutes: int
    min_eta_minutes: int
    sample_safe_dishes: int = 0
    min_safe_price: Optional[int] = None


class DishItem(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    eta_minutes: int
    rating: float
    is_safe: bool
    diet_safe: bool
    allergen_safe: bool
    blocked_reasons: list[str] = Field(default_factory=list)


class CartItemView(BaseModel):
    dish_id: str
    dish_name: str
    restaurant_id: str
    restaurant_name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    unit_price: int
    quantity: int
    line_total: int
    prep_minutes: int


class CartView(BaseModel):
    user_id: str
    restaurant_id: Optional[str] = None
    restaurant_name: Optional[str] = None
    restaurant_is_open: Optional[bool] = None
    items: list[CartItemView] = Field(default_factory=list)
    item_count: int = 0
    subtotal: int = 0
    delivery_fee: int = 0
    taxes: int = 0
    total_amount: int = 0
    eta_minutes: int = 0
    distance_km: float = 0.0
    requires_high_value_ack: bool = False
    delivery_address: str = ""
    warnings: list[str] = Field(default_factory=list)


class PreviewOrderResponse(BaseModel):
    confirmation_id: str
    expires_at: str
    requires_high_value_ack: bool
    high_value_threshold: int
    cart: CartView
    message: str


class OrderItemView(BaseModel):
    dish_id: str
    dish_name: str
    veg_type: str
    quantity: int
    unit_price: int
    line_total: int


class OrderView(BaseModel):
    id: str
    user_id: str
    restaurant_id: str
    restaurant_name: str
    status: OrderStatus
    subtotal: int
    delivery_fee: int
    taxes: int
    total_amount: int
    eta_minutes: int
    delivery_address: str
    confirmation_id: str
    items: list[OrderItemView] = Field(default_factory=list)
    status_history: list[dict] = Field(default_factory=list)
    created_at: str
    updated_at: str
