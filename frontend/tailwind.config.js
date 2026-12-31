/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17251f",
        forest: "#184f3c",
        mint: "#d9f4e4",
        canvas: "#f6f7f3",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 10px 32px rgba(27, 49, 39, 0.06)",
      },
    },
  },
  plugins: [],
};
