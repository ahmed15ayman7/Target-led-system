/** Tailwind mapped to design/tokens.css variables */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: "var(--brand)", "brand-deep": "var(--brand-deep)",
        accent: "var(--accent)", "accent-soft": "var(--accent-soft)",
        bg: "var(--bg)", surface: "var(--surface)", "surface-2": "var(--surface-2)",
        line: "var(--line)", "line-2": "var(--line-2)",
        ink: "var(--ink)", muted: "var(--muted)", link: "var(--link)",
        ok: "var(--ok)", "ok-bg": "var(--ok-bg)", warn: "var(--warn)", "warn-bg": "var(--warn-bg)",
        bad: "var(--bad)", "bad-bg": "var(--bad-bg)", "info-bg": "var(--info-bg)",
      },
      fontFamily: { display: ["var(--f-display)"], body: ["var(--f-body)"] },
      borderRadius: { card: "var(--radius-card)", tile: "var(--radius-tile)", control: "var(--radius-control)" },
      boxShadow: { card: "var(--shadow)", pop: "0 24px 60px rgba(8,20,50,.28)" },
      keyframes: {
        rise: { from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "none" } },
        pop: { from: { opacity: 0, transform: "scale(.97)" }, to: { opacity: 1, transform: "none" } },
      },
      animation: { rise: "rise .35s cubic-bezier(.2,.7,.2,1) both", pop: ".18s ease-out both pop" },
    },
  },
  plugins: [],
};
