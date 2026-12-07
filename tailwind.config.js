/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        ink: 'var(--text-primary)',
        muted: 'var(--text-secondary)',
        line: 'var(--border-subtle)',
        accent: 'var(--accent-primary)',
        'accent-on': 'var(--accent-on)',
        'accent-soft': 'var(--accent-soft)',
        income: 'var(--status-income)',
        'income-soft': 'var(--status-income-bg)',
        expense: 'var(--status-expense)',
        'expense-soft': 'var(--status-expense-bg)',
        warning: 'var(--status-warning)',
        'warning-soft': 'var(--status-warning-bg)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
