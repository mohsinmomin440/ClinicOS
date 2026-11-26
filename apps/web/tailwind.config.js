/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        clay: {
          bg: 'var(--clay-bg)',
          surface: 'var(--clay-surface)',
          surfaceAlt: 'var(--clay-surface-alt)',
          border: 'var(--clay-border)',
          navy: 'var(--clay-navy)',
          muted: 'var(--clay-muted)',
          teal: '#0EA5A4',
          tealBright: '#08B8A8',
          tealDark: '#0F766E',
        },
      },
      borderRadius: {
        clay: '24px',
        'clay-md': '18px',
        'clay-sm': '14px',
      },
      boxShadow: {
        clay: 'var(--clay-shadow)',
        'clay-sm': 'var(--clay-shadow-sm)',
        'clay-lg': 'var(--clay-shadow-lg)',
        'clay-inset': 'var(--clay-inset)',
        'clay-teal': '0 10px 24px -6px rgba(14, 165, 164, 0.42), inset 0 1px 1px rgba(255, 255, 255, 0.45)',
      },
    },
  },
  plugins: [],
};
