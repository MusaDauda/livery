import type { Metadata } from 'next';
import { Geist, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { LiveryMarketplaceProvider } from '@/lib/marketplace-store';
import { GlobalOverlays } from '@/components/modals/GlobalOverlays';

const geist = Geist({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-geist',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800'],
  variable: '--font-jetbrains',
  display: 'swap',
});

const LIVERY_FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" fill="none">' +
  '<path d="M199.68 0H56.32C25.2153 0 0 25.2153 0 56.32V199.68C0 230.785 25.2153 256 56.32 256H199.68C230.785 256 256 230.785 256 199.68V56.32C256 25.2153 230.785 0 199.68 0Z" fill="#0A0B0D"/>' +
  '<path d="M64 56H100V158C100 163.333 102.667 166 108 166H192V200H64V56Z" fill="#FFFFFF"/>' +
  '<path d="M172 108C185.255 108 196 97.2548 196 84C196 70.7452 185.255 60 172 60C158.745 60 148 70.7452 148 84C148 97.2548 158.745 108 172 108Z" fill="#0052FF"/>' +
  '</svg>';

const LIVERY_FAVICON_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LIVERY_FAVICON_SVG)}`;

export const metadata: Metadata = {
  title: 'Livery · Trade with licensed AI on Hedera Hashgraph',
  description:
    'Verified AI trading signals settled per call in HBAR via x402 on Hedera Hashgraph, licensed with ENSv2 + ERC-8004 on Ethereum Sepolia and protected by Bloxchain Vault guardrails on Base Sepolia.',
  icons: {
    icon: [{ url: LIVERY_FAVICON_URI, type: 'image/svg+xml' }],
    shortcut: [LIVERY_FAVICON_URI],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${geist.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-[var(--bg-canvas)] text-[var(--text-ink)] font-sans antialiased">
        <LiveryMarketplaceProvider>
          {children}
          <GlobalOverlays />
        </LiveryMarketplaceProvider>
      </body>
    </html>
  );
}
