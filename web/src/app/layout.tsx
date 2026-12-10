import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';
import { RoleProvider } from '@/components/RoleContext';
import { WorkspaceProvider } from '@/components/WorkspaceContext';
import './globals.css';

export const metadata: Metadata = {
  title: 'Shopping Intelligence • Command Center Penjual & Pembeli',
  description:
    'Riset pasar, riset produk kompetitor, riset toko, audit kelayakan beli, dan kalkulator margin dalam satu ruang kerja.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#E8531D] focus:text-white focus:rounded-full focus:font-semibold"
        >
          Langsung ke konten utama
        </a>
        <RoleProvider>
          <WorkspaceProvider>
            <AppShell>{children}</AppShell>
          </WorkspaceProvider>
        </RoleProvider>
      </body>
    </html>
  );
}
