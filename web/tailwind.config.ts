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
        canvas: '#F3F3F1',
        cream: '#F3F3F1',
        surface: '#FFFFFF',
        subcard: '#F7F7F5',
        hairline: '#E7E6E1',
        ink: '#161615',
        inkMuted: '#52524C',
        slateInk: '#161615',
        ledger: {
          accent: '#E8531D',
          accentDeep: '#D44318',
          accentLight: '#F26B3A',
          track: '#EAEAE4'
        },
        brutal: {
          violet: '#D44318',
          pink: '#E85324',
          yellow: '#D97706',
          mint: '#059669',
          coral: '#DC2626'
        },
        marketplace: {
          shopee: '#EE4D2D',
          tokopedia: '#00AA5B',
          lazada: '#0F146D',
          blibli: '#0086CA'
        }
      },
      fontFamily: {
        sans: ['"DM Sans"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        heading: ['"DM Sans"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        body: ['"DM Sans"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        ledger: '24px',
        subcard: '16px',
        chip: '8px'
      },
      boxShadow: {
        brutal: '0 1px 2px rgba(26, 25, 24, 0.04)',
        'brutal-sm': '0 1px 2px rgba(26, 25, 24, 0.04)',
        'brutal-lg': '0 4px 16px rgba(26, 25, 24, 0.08)',
        ledger: '0 1px 2px rgba(26, 25, 24, 0.04)',
        'ledger-float': '0 10px 30px rgba(26, 25, 24, 0.12)'
      }
    }
  },
  plugins: []
};

export default config;
