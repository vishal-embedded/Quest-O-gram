/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          50: "#f1f6f2",
          100: "#dceae0",
          200: "#b9d5c2",
          300: "#8bb89a",
          400: "#5d9571",
          500: "#3d7853",
          600: "#2b5e3f",
          700: "#214e34",
          800: "#1c3f2b",
          900: "#173424",
        },
        cream: {
          50: "#fdfcf8",
          100: "#f7f4ec",
          200: "#ede7d8",
          300: "#ded4bd",
        },
        terracotta: {
          50: "#fdf4f0",
          100: "#fae5dc",
          500: "#c96745",
          600: "#ad5234",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        display: ["Fraunces", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
