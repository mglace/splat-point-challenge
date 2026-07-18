import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        splat: {
          orange: '#f5601e',
          dark: '#1a1a1a',
        },
      },
    },
  },
  plugins: [],
};

export default config;
