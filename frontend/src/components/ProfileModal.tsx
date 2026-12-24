"use client";

import { useState } from "react";
import { Check, Copy, LogOut, Shield, Terminal, X } from "lucide-react";
import { API_BASE, getStoredToken } from "@/lib/api";
import type { DietType, UserProfile } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
const DIETS: { value: DietType; label: string }[] = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];

export function ProfileModal({
  user,
  onClose,
  onSave,
  onLogout,
  defaultTab = "profile",
}: {
  user: UserProfile;
  onClose: () => void;
  onSave: (patch: Partial<UserProfile>) => Promise<void>;
  onLogout: () => void;
  defaultTab?: "profile" | "mcp";
}) {
  const [tab, setTab] = useState<"profile" | "mcp">(defaultTab);
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens || []);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const token = getStoredToken() || "<YOUR_TOKEN>";
  const mcpUrl = `${API_BASE}/mcp`;
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const toggleAllergen = (a: string) =>
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1600);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: Number(budget) || 500,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-stone-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50/80">
          <div className="flex gap-1 bg-stone-200/70 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setTab("profile")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition ${
                tab === "profile" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600"
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-twiggy-500" />
              Safety Profile
            </button>
            <button
              type="button"
              onClick={() => setTab("mcp")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition ${
                tab === "mcp" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600"
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-twiggy-500" />
              Connect MCP Client
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:bg-stone-200/60 hover:text-zinc-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === "profile" ? (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-zinc-600">Name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-twiggy-400"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-zinc-600">City</span>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-twiggy-400"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600">
                Delivery Address (used for ETA & orders)
              </span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-twiggy-400"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-zinc-600">
                  Strict Diet Guardrail
                </span>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-twiggy-400"
                >
                  {DIETS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-zinc-600">
                  Default Budget (₹)
                </span>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-twiggy-400"
                />
              </label>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-zinc-600">
                Allergens (hard-blocked in MCP & API code)
              </span>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                        active
                          ? "bg-red-50 text-red-700 border-red-300"
                          : "bg-stone-50 text-zinc-600 border-stone-200 hover:bg-stone-100"
                      }`}
                    >
                      {active ? "No " : ""}
                      {a.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:underline font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="px-4 py-2 rounded-xl bg-twiggy-500 hover:bg-twiggy-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4 text-xs">
            <p className="text-zinc-600 leading-relaxed">
              Connect <strong>Claude Desktop</strong>, <strong>Cursor</strong>, or{" "}
              <strong>MCP Inspector</strong> directly to Twiggy&apos;s remote Streamable
              HTTP MCP server using your personal Bearer token.
            </p>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-zinc-700">MCP Endpoint</span>
                <button
                  type="button"
                  onClick={() => copyText("url", mcpUrl)}
                  className="inline-flex items-center gap-1 text-twiggy-600 hover:underline font-medium"
                >
                  {copied === "url" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied === "url" ? "Copied" : "Copy"}
                </button>
              </div>
              <code className="block px-3 py-2 rounded-lg bg-stone-100 text-zinc-800 font-mono">
                {mcpUrl}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-zinc-700">Your Bearer Token</span>
                <button
                  type="button"
                  onClick={() => copyText("tok", token)}
                  className="inline-flex items-center gap-1 text-twiggy-600 hover:underline font-medium"
                >
                  {copied === "tok" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied === "tok" ? "Copied" : "Copy"}
                </button>
              </div>
              <code className="block px-3 py-2 rounded-lg bg-stone-100 text-zinc-800 font-mono truncate">
                {token}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-zinc-700">
                  Client Config (Cursor / MCP Inspector)
                </span>
                <button
                  type="button"
                  onClick={() => copyText("cfg", mcpSnippet)}
                  className="inline-flex items-center gap-1 text-twiggy-600 hover:underline font-medium"
                >
                  {copied === "cfg" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied === "cfg" ? "Copied" : "Copy JSON"}
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-zinc-900 text-emerald-200 font-mono text-[11px] overflow-x-auto">
                {mcpSnippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
