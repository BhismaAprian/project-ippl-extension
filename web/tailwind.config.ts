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
        canvas: '#F4F4F2',
        cream: '#F4F4F2',
        surface: '#FFFFFF',
        subcard: '#F9F9F7',
        hairline: '#E6E6E0',
        ink: '#1A1918',
        inkMuted: '#52524C',
        slateInk: '#1A1918',
        ledger: {
          accent: '#D44318',
          accentDeep: '#C73B12',
          accentLight: '#E85324',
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
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        heading: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        body: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        ledger: '18px',
        subcard: '12px',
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
