import type { Config } from 'tailwindcss';
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: { extend: { colors: { primary: '#235be8', border: '#e5eaf2' } } },
  plugins: [],
} satisfies Config;
