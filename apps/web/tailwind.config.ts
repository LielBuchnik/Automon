import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0f1419",
          900: "#1a2332",
          700: "#334155",
          500: "#64748b",
          100: "#e2e8f0",
          50: "#f8fafc",
        },
        accent: {
          DEFAULT: "#0f766e",
          soft: "#ccfbf1",
        },
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "Segoe UI", "sans-serif"],
        display: ["var(--font-geist-sans)", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
