// Tailwind CSS v4 as a PostCSS plugin (app/globals.css imports it): works with webpack, which `npm run build` uses,
// and with Turbopack in `npm run dev`.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
