import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#194169", 50: "#EEF3F8", 100: "#D6E2EE", 200: "#AFC5DC", 300: "#7FA1C3", 400: "#4E7BA6", 500: "#2A5A88", 600: "#194169", 700: "#143553", 800: "#10293F", 900: "#0C1E2E" },
        navy: { DEFAULT: "#121D25", 800: "#18252F", 700: "#1F2E3A", 600: "#2A3B48" },
        ink: { DEFAULT: "#121D25", soft: "#697586", faint: "#9AA4B2" },
        canvas: "#F4F6F8",
      },
      fontFamily: {
        sans: ["Gotham", "'Montserrat Variable'", "Montserrat", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(18,29,37,0.04), 0 4px 16px -4px rgba(18,29,37,0.06)",
        lift: "0 2px 4px rgba(18,29,37,0.05), 0 12px 32px -8px rgba(18,29,37,0.14)",
        glow: "0 0 0 6px rgba(25,65,105,0.08)",
      },
      borderRadius: { xl: "0.875rem", "2xl": "1.125rem", "3xl": "1.5rem" },
      keyframes: {
        "fade-up": { "0%": { opacity: "0", transform: "translateY(6px)" }, "100%": { opacity: "1", transform: "translateY(0)" } },
        "pulse-ring": { "0%": { transform: "scale(1)", opacity: "0.5" }, "100%": { transform: "scale(1.35)", opacity: "0" } },
      },
      animation: {
        "fade-up": "fade-up .35s ease-out both",
        "pulse-ring": "pulse-ring 2.2s cubic-bezier(.2,.6,.4,1) infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
