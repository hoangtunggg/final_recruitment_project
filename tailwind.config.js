import defaultTheme from "tailwindcss/defaultTheme";

/**
 * HireReady product tokens: approved blue / Inter palette.
 *
 * - `primary-*`  : blue scale. 600 = #1D4ED8 for filled buttons and action text.
 * - `brand-*`    : legacy accent aliases; the existing top-bar gradient is retained.
 * - semantic     : canvas / surface / tint / ink / muted / line / primary-text / danger / warning / success
 *                  are CSS variables (see src/index.css) so `bg-surface text-ink border-line`
 *                  flips automatically in dark mode and still supports opacity modifiers.
 * - legacy       : `blue-*` aliases the same primary scale.
 */
const primary = {
  50: "#eff6ff",
  100: "#dbeafe",
  200: "#bfdbfe",
  300: "#93c5fd",
  400: "#60a5fa",
  500: "#3b82f6",
  600: "#1d4ed8",
  700: "#1e40af",
  800: "#1e3a8a",
  900: "#172554",
  950: "#0f172a",
};

// Colour backed by an "R G B" CSS variable so Tailwind opacity modifiers keep working.
const cssVar = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { ...primary, DEFAULT: primary[600] },
        blue: primary, // legacy alias, prefer `primary`
        secondary: primary[700],
        brand: {
          red: "#e0302d",
          orange: "#f5901d",
          parrot: "#d5de23",
          green: "#8ac43f",
          teal: primary[500],
        },
        canvas: cssVar("canvas"),
        surface: cssVar("surface"),
        tint: cssVar("tint"),
        ink: cssVar("ink"),
        muted: cssVar("muted"),
        line: cssVar("line"),
        "line-strong": cssVar("line-strong"),
        "tint-line": cssVar("tint-line"),
        "primary-text": cssVar("primary-text"),
        danger: cssVar("danger"),
        warning: cssVar("warning"),
        success: cssVar("success"),
        dark: "#1f2937",
        light: "#f9fafb",
      },
      fontFamily: {
        sans: ["Inter", ...defaultTheme.fontFamily.sans],
      },
      borderRadius: {
        control: "6px",
        card: "12px 12px 6px 12px", // Figma card: one softer corner
        pill: "70px",
      },
      boxShadow: {
        card: "5px 5px 0 0 var(--shadow-offset)",
        "card-hover": "7px 7px 0 0 var(--shadow-offset)",
        focus: "0 0 0 3px rgb(29 78 216 / 0.36)",
      },
      maxWidth: {
        page: "1250px",
      },
    },
  },
  plugins: [],
};
