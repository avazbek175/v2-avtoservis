import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "var(--c-primary, #0f766e)",
          soft: "color-mix(in srgb, var(--c-primary, #0f766e) 12%, white)",
          dark: "color-mix(in srgb, var(--c-primary, #0f766e) 80%, black)",
        },
        secondary: {
          DEFAULT: "var(--c-secondary, #f59e0b)",
          soft: "color-mix(in srgb, var(--c-secondary, #f59e0b) 18%, white)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans, ui-sans-serif)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "var(--radius, 0.75rem)",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.06), 0 8px 24px -12px rgba(15, 23, 42, 0.18)",
      },
    },
  },
  plugins: [],
};

export default config;
