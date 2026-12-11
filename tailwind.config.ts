import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      colors: {
        navy: { DEFAULT: "#1F3A5F", 50: "#E8EEF5", 100: "#D2DDEA", 200: "#A9BCD3", 300: "#7F98B8", 700: "#1F3A5F", 800: "#1A3150", 900: "#14283F", 950: "#0E1D2E" },
        teal: { DEFAULT: "#2A6F6F", 50: "#E6F1F1", 100: "#CDE3E3", 200: "#9FCACA", 400: "#4C9A96", 600: "#2A6F6F", 700: "#225B5B" },
        amber: { DEFAULT: "#B7791F", 50: "#FBF3E6", 100: "#F5E2C2", 200: "#EFCB8A", 400: "#D9A045", 700: "#8F5E18" },
        danger: { DEFAULT: "#B0413E", 50: "#F8EAEA", 100: "#F0D2D1", 700: "#8E3431" },
        sand: "#F7EBD3",
        surface: "#EEF3F8",
        canvas: "#F5F7FA",
        line: "#E3E8EF",
        ink: "#14283F",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "2xl": "0.875rem",
        "3xl": "1rem",
        "4xl": "1.25rem",
      },
      boxShadow: {
        // hairline outline + barely-there depth: the default for cards
        soft: "0 0 0 1px rgba(20,40,63,.07), 0 1px 2px rgba(20,40,63,.04)",
        // for the few things that genuinely float above the page
        lift: "0 0 0 1px rgba(20,40,63,.06), 0 2px 4px rgba(20,40,63,.04), 0 12px 32px -12px rgba(20,40,63,.18)",
        glow: "0 1px 2px rgba(20,40,63,.12)",
        "glow-amber": "0 1px 2px rgba(20,40,63,.12)",
        nav: "0 -1px 0 rgba(20,40,63,.07)",
      },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
      keyframes: {
        radar: { "0%": { transform: "scale(.6)", opacity: ".7" }, "100%": { transform: "scale(2.4)", opacity: "0" } },
        "live-dot": { "0%,100%": { boxShadow: "0 0 0 0 rgba(255,255,255,.7)" }, "60%": { boxShadow: "0 0 0 8px rgba(255,255,255,0)" } },
        "rise-in": { "0%": { transform: "translateY(10px)", opacity: "0" }, "100%": { transform: "none", opacity: "1" } },
      },
      animation: {
        radar: "radar 2.4s cubic-bezier(.2,.6,.3,1) infinite",
        "live-dot": "live-dot 1.8s ease-out infinite",
        "rise-in": "rise-in .45s cubic-bezier(.2,.7,.3,1) both",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
