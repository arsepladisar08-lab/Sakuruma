/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--bg-canvas-rgb) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface-rgb) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated-rgb) / <alpha-value>)',
        ink: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-secondary-rgb) / <alpha-value>)',
        line: 'rgb(var(--border-subtle-rgb) / <alpha-value>)',
        accent: 'rgb(var(--accent-primary-rgb) / <alpha-value>)',
        'accent-on': 'rgb(var(--accent-on-rgb) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-soft-rgb) / <alpha-value>)',
        income: 'rgb(var(--status-income-rgb) / <alpha-value>)',
        'income-soft': 'rgb(var(--status-income-bg-rgb) / <alpha-value>)',
        expense: 'rgb(var(--status-expense-rgb) / <alpha-value>)',
        'expense-soft': 'rgb(var(--status-expense-bg-rgb) / <alpha-value>)',
        warning: 'rgb(var(--status-warning-rgb) / <alpha-value>)',
        'warning-soft': 'rgb(var(--status-warning-bg-rgb) / <alpha-value>)',
        // Stitch Signature Contrast Dark-Surface Card tokens (consistent across themes)
        'dark-background': '#191715',
        'dark-surface': '#221F1D',
        'dark-surface-variant': '#2C2825',
        'dark-on-surface': '#F5EFE8',
        'dark-on-surface-variant': '#BFB5AA',
        'dark-outline-variant': '#3A342F',
        'dark-primary': '#E57A54',
        'dark-primary-container': '#3A261F',
        'dark-income': '#5CD6A3',
        'dark-income-container': '#1B332A',
        'dark-expense': '#FF8075',
        'dark-warning': '#F5B951',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
