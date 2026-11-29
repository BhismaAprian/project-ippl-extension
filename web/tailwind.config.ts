import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      colors: {
        cream: '#FFFDF5',
        slateInk: '#1E293B',
        brutal: {
          violet: '#8B5CF6',
          pink: '#F472B6',
          yellow: '#FBBF24',
          mint: '#10B981',
          coral: '#EF4444'
        },
        marketplace: {
          shopee: '#EE4D2D',
          tokopedia: '#00AA5B',
          lazada: '#0F146D',
          blibli: '#0086CA'
        }
      },
      fontFamily: {
        heading: ['"Outfit"', 'sans-serif'],
        body: ['"Plus Jakarta Sans"', 'sans-serif']
      },
      boxShadow: {
        brutal: '4px 4px 0px #000000',
        'brutal-sm': '2px 2px 0px #000000',
        'brutal-lg': '6px 6px 0px #000000'
      }
    }
  },
  plugins: []
};

export default config;
