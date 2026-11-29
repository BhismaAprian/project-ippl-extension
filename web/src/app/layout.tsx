import type { Metadata } from 'next';
import './globals.css';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Shopping Intelligence: Web Command Center',
  description: 'Asisten belanja lintas marketplace Indonesia dengan AI Bundler, Adaptive Try-On, My Gear Compatibility Guard, dan Smart Watchlist.'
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
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-cream text-slateInk antialiased flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-brutal-yellow focus:text-black focus:border-2 focus:border-black focus:rounded-lg focus:font-heading focus:font-bold"
        >
          Langsung ke konten utama
        </a>
        <Navbar />
        <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
        <footer className="border-t-2 border-black bg-[#F6F1E2] mt-10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-700">
            <div className="font-medium">
              <strong className="font-heading font-extrabold text-black">Shopping Intelligence</strong>
              {' '}· Persiapan belanja asistif tanpa auto-checkout. Data harga dicatat secara faktual saat terobservasi.
            </div>
            <nav aria-label="Navigasi footer" className="flex flex-wrap items-center gap-4 font-heading font-bold">
              <a href="/assistant" className="hover:underline">AI Assistant</a>
              <a href="/try-on" className="hover:underline">Try-On</a>
              <a href="/watchlist" className="hover:underline">Watchlist</a>
              <a href="/gear" className="hover:underline">My Gear</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
