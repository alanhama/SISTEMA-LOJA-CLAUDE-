/** @type {import('tailwindcss').Config} */
const withAlpha = (v) => `rgb(var(${v}) / <alpha-value>)`;
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Inter Variable"', '"Inter"', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"Inter Variable"', '"Inter"', '"Segoe UI"', 'sans-serif'],
        mono: ['"SF Mono"', 'ui-monospace', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        brand: {
          DEFAULT: withAlpha('--brand'),
          50: withAlpha('--brand-50'),
          100: withAlpha('--brand-100'),
          500: withAlpha('--brand'),
          600: withAlpha('--brand-600'),
          700: withAlpha('--brand-700'),
          fg: withAlpha('--brand-fg'),
          ink: withAlpha('--brand-ink'),
        },
        surface: withAlpha('--surface'),
        'surface-2': withAlpha('--surface-2'),
        canvas: withAlpha('--canvas'),
        line: withAlpha('--line'),
        ink: withAlpha('--ink'),
        muted: withAlpha('--muted'),
      },
      boxShadow: {
        card: '0 0 0 0.5px rgb(0 0 0 / 0.04), 0 1px 2px rgb(0 0 0 / 0.04), 0 8px 24px -14px rgb(0 0 0 / 0.14)',
        pop: '0 0 0 0.5px rgb(0 0 0 / 0.06), 0 24px 60px -18px rgb(0 0 0 / 0.38), 0 8px 20px -10px rgb(0 0 0 / 0.16)',
        float: '0 10px 30px -10px rgb(0 0 0 / 0.25)',
      },
      borderRadius: { xl2: '1.25rem', '2.5xl': '1.375rem' },
      transitionTimingFunction: { apple: 'cubic-bezier(.32,.72,0,1)', spring: 'cubic-bezier(.34,1.56,.64,1)' },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        'scale-in': { from: { opacity: 0, transform: 'scale(.97)' }, to: { opacity: 1, transform: 'none' } },
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        blink: { '0%,100%': { opacity: 1 }, '50%': { opacity: 0 } },
      },
      animation: {
        'fade-in': 'fade-in .32s cubic-bezier(.32,.72,0,1)',
        'scale-in': 'scale-in .22s cubic-bezier(.32,.72,0,1)',
        shimmer: 'shimmer 1.4s linear infinite',
        blink: 'blink 1s step-end infinite',
      },
    },
  },
  plugins: [],
};
