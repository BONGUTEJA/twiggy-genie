import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        twiggy: {
          50: "#FFF4EE",
          100: "#FFE5D5",
          200: "#FFC7A8",
          300: "#FFA170",
          400: "#FF763A",
          500: "#F85016",
          600: "#DC3C08",
          700: "#B62E07",
          800: "#91260D",
          900: "#75220F",
        },
        cream: "#FAF7F2",
        sand: "#F3EDE3",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-jakarta)", "var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(24,24,27,0.04), 0 4px 16px -4px rgba(24,24,27,0.06)",
        card: "0 1px 2px rgba(24,24,27,0.04), 0 8px 24px -10px rgba(120,53,15,0.09)",
        dock: "0 10px 40px -12px rgba(24,24,27,0.16), 0 2px 6px rgba(24,24,27,0.05)",
        glow: "0 8px 28px -6px rgba(248,80,22,0.32)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "soft-pop": {
          "0%": { opacity: "0", transform: "scale(0.97)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s cubic-bezier(0.22, 1, 0.36, 1) both",
        "soft-pop": "soft-pop 0.25s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
