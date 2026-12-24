"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Lock,
  ShieldCheck,
  Sparkles,
  Terminal,
  UtensilsCrossed,
} from "lucide-react";
import { api, setStoredToken } from "@/lib/api";
import type { DietType, UserProfile } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export function AuthGate({ onAuthenticated }: { onAuthenticated: (user: UserProfile) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("demo@twiggy.ai");
  const [password, setPassword] = useState("demo1234");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login(email, password);
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await api.signup({
          email,
          password,
          name: name || email.split("@")[0],
          city,
          diet,
          allergens,
          default_budget: budget,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err?.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await api.login("demo@twiggy.ai", "demo1234");
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || "Could not sign in with demo account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen genie-canvas flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid md:grid-cols-[1.08fr_1fr] rounded-3xl bg-white border border-stone-200/90 shadow-dock overflow-hidden animate-fade-up">
        {/* Left Brand Showcase */}
        <div className="hidden md:flex flex-col justify-between p-9 bg-gradient-to-br from-twiggy-600 via-orange-600 to-amber-500 text-white relative overflow-hidden">
          <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute top-12 -left-16 w-48 h-48 rounded-full bg-amber-300/20 blur-2xl" />

          <div className="relative space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Remote Streamable HTTP MCP
            </div>

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center shadow-lg">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <span className="font-display text-2xl font-extrabold tracking-tight">
                Twiggy Genie
              </span>
            </div>

            <h2 className="font-display text-3xl font-extrabold leading-[1.15] tracking-tight pt-2">
              Order food from any AI assistant, safely.
            </h2>
            <p className="text-sm text-white/85 leading-relaxed">
              120 restaurants and 3,000 dishes across 6 Indian cities — exposed as authenticated MCP tools with hard guardrails enforced in code.
            </p>
          </div>

          <div className="relative space-y-3 pt-8">
            {[
              { icon: ShieldCheck, text: "Allergen, diet & injection rules enforced in code" },
              { icon: Lock, text: "Single-use confirmation_id + > ₹2,000 double check" },
              { icon: Terminal, text: "Works in Genie, Claude Desktop, Cursor & Inspector" },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-2.5 text-xs font-medium text-white/95">
                <span className="w-7 h-7 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span>{text}</span>
              </div>
            ))}

            <div className="flex items-center gap-2 pt-3 text-[11px] text-white/80 font-mono">
              <CheckCircle2 className="w-3.5 h-3.5" />
              39/40 intents verified · 0 real safety violations
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-7 sm:p-9 flex flex-col justify-center">
          <div className="md:hidden flex items-center gap-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-twiggy-500 to-orange-600 text-white flex items-center justify-center shadow-glow">
              <UtensilsCrossed className="w-4 h-4" />
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight text-zinc-900">
              Twiggy Genie
            </span>
          </div>

          <div className="mb-5">
            <h1 className="font-display text-xl font-extrabold text-zinc-900 tracking-tight">
              {mode === "login" ? "Welcome back" : "Create your safe profile"}
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              {mode === "login"
                ? "Sign in to chat with Genie and manage your MCP token."
                : "Your diet and allergens are strictly enforced across REST & MCP."}
            </p>
          </div>

          <div className="flex bg-stone-100 rounded-xl p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === "login" ? "bg-white shadow-sm text-zinc-900" : "text-zinc-500"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === "signup" ? "bg-white shadow-sm text-zinc-900" : "text-zinc-500"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "signup" && (
              <label className="block">
                <span className="text-[11px] font-semibold text-zinc-600">Full name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rohan Verma"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-twiggy-400/50 focus:border-twiggy-400"
                />
              </label>
            )}

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-twiggy-400/50 focus:border-twiggy-400"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600">Password</span>
              <input
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-twiggy-400/50 focus:border-twiggy-400"
              />
            </label>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-zinc-600">City</span>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-2 py-2 text-xs bg-white"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-zinc-600">Diet</span>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as DietType)}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-2 py-2 text-xs bg-white"
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-zinc-600">Budget (₹)</span>
                    <input
                      type="number"
                      min={100}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-2 py-2 text-xs"
                    />
                  </label>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-zinc-600">
                    Allergens to block
                  </span>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition ${
                            active
                              ? "bg-red-50 text-red-700 border-red-300"
                              : "bg-stone-50 text-zinc-600 border-stone-200 hover:bg-stone-100"
                          }`}
                        >
                          {a.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 hover:from-twiggy-600 hover:to-orange-700 text-white text-sm font-bold shadow-glow active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {loading
                ? "Please wait…"
                : mode === "login"
                ? "Sign in to Genie"
                : "Create Safe Profile"}
            </button>
          </form>

          {mode === "login" && (
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoLogin}
              className="w-full mt-3 py-2.5 rounded-xl border border-stone-200 hover:border-emerald-300 hover:bg-emerald-50/50 text-xs font-bold text-zinc-700 flex items-center justify-center gap-1.5 transition"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Quick Demo · Ananya (Veg · No Peanut)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
