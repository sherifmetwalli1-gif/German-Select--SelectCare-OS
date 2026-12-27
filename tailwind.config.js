// Every page sets its own shade of the brand colours (--navy, --gold, --cream). bg-gold, from-navy/80 and so on follow it.
const brand = (name, fallback) => ({ opacityValue, opacityVariable }) =>
  opacityValue === undefined || opacityVariable ? `var(--${name}, ${fallback})` : `color-mix(in srgb, var(--${name}, ${fallback}) ${opacityValue * 100}%, transparent)`

/** Builds public/static/site.css from the classes used in the website's pages. */
export default {
  content: ['./src/index.tsx', './src/{pages,components,styles,services,data}/**/*.ts', './src/routes/documentation.ts'],
  // Put together at run time in the page scripts, so the build cannot find them.
  safelist: ['text-gray-300', 'text-left', 'text-right'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: brand('navy', '#001F3F'), light: brand('navy-light', '#003366') },
        navy: { DEFAULT: brand('navy', '#001F3F'), light: brand('navy-light', '#003366'), dark: brand('navy-dark', '#001529') },
        gold: { DEFAULT: brand('gold', '#C9A227'), light: brand('gold-light', '#E8D5A3'), dark: brand('gold-dark', '#B8922B'), bright: brand('gold-bright', '#E8C158'), warm: brand('gold-warm', '#B8941F'), soft: brand('gold-soft', '#D4AF37') },
        cream: { DEFAULT: brand('cream', '#FAF8F5'), warm: brand('cream-warm', '#FDF8EC'), dark: brand('cream-dark', '#F5F0E8') },
      },
    },
  },
}
