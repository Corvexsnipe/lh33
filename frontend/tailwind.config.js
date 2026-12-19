/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        blush: '#f8d7dc', rose: '#c94f6d', cream: '#fff8f3', gold: '#b76e79', wine: '#5f1d2e'
      },
      fontFamily: { serif: ['Georgia', 'serif'], sans: ['Inter', 'system-ui', 'sans-serif'] },
      boxShadow: { romantic: '0 20px 60px rgba(201,79,109,.18)' }
    },
  },
  plugins: [],
};
