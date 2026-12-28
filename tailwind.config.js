/** @type {import('tailwindcss').Config} */

// Colours come from CSS variables (see src/app/globals.css), so the same class
// works in every reading theme: dark, dim and light. Each variable holds
// "r g b" so opacity modifiers like bg-accent/15 still work.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: v('canvas'),
        surface: v('surface'),
        raised: v('raised'),
        line: v('line'),
        'line-strong': v('line-strong'),
        fg: v('fg'),
        'fg-strong': v('fg-strong'),
        muted: v('muted'),
        faint: v('faint'),
        accent: v('accent'),
        'accent-soft': v('accent-soft'),
        warn: v('warn'),
        ok: v('ok'),
        danger: v('danger'),
        background: v('canvas'),
        foreground: v('fg'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
