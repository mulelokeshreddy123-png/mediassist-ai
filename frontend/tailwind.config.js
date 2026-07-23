/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eefcf6', 100: '#d6f7e8', 200: '#aeeed1', 300: '#78dfb3',
          400: '#3fc890', 500: '#1aab74', 600: '#0f8a5e', 700: '#0e6e4d',
          800: '#0f5840', 900: '#0d4936'
        },
        ink: { 900: '#0b1220', 800: '#141b2d', 700: '#1e2a3f' }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
