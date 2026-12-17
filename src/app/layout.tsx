import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Fraunces, Inter, IBM_Plex_Mono, Permanent_Marker } from "next/font/google";
import "./globals.css";
import { MembershipProvider } from "@/lib/membership";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT", "WONK"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const permanentMarker = Permanent_Marker({
  variable: "--font-permanent-marker",
  subsets: ["latin"],
  weight: "400",
});

export const viewport: Viewport = {
  themeColor: "#1c1712",
};

export const metadata: Metadata = {
  applicationName: "Yxclusive",
  appleWebApp: { capable: true, title: "Yxclusive", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  title: "Yxclusive — Passed On, Not Put Away",
  description:
    "A space where exclusive fashion pieces are passed on, not put away. Browse looks, shop pieces, and join as a Yxmember to sell commission-free.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable} ${plexMono.variable} ${permanentMarker.variable} antialiased`}
    >
      <body className="bg-cream text-ink">
        <MembershipProvider>
          <div className="flex min-h-dvh flex-col">
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </div>
        </MembershipProvider>
        <Analytics />
      </body>
    </html>
  );
}
