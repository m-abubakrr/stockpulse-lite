/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#06080c",
        sidebar: "#0a0d14",
        panel: "#0e121a",
        ice: "#38bdf8",
        sapphire: "#60a5fa",
        silver: "#94a3b8",
      },
      fontFamily: {
        sans: ["system-ui", "-apple-system", "SF Pro Display", "Inter", "sans-serif"],
      },
      borderRadius: {
        card: "20px",
      },
      boxShadow: {
        soft: "0 12px 32px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255,255,255,0.05)",
      },
    },
  },
  plugins: [],
};
