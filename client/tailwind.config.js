/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Poppins', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        page: 'var(--bg-page)',
        surface: 'var(--bg-surface)',
        raised: 'var(--bg-raised)',
        subtle: 'var(--border-subtle)',
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        field: 'var(--field-bg)',
        fieldborder: 'var(--field-border)',
        fieldtext: 'var(--field-text)',
        fieldplaceholder: 'var(--field-placeholder)',
        cyanaccent: '#22D3EE',
        dept: 'var(--dept-accent, #6366F1)',
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        glow: '0 8px 24px -6px rgba(99, 102, 241, 0.55)',
      },
    },
  },
  plugins: [],
};
