/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#fc5e6a",
          100: "#fee1e3",
          hover: "#ca4b55",
          dark: "#87030e"
        },
        hzylo: {
          bg: "#ffffff",
          secondary: "#f3f3f3",
          fg: "#1d1b20",
          blue: "#007aff",
          purple: "#c575f0",
          green: "#34c759",
          orange: "#f68524",
          border: "#ececec"
        }
      },
      fontFamily: {
        sans: ["Figtree", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"]
      }
    }
  },
  plugins: []
};
