import type { Metadata } from "next";
import { Inter_Tight, Mukta } from "next/font/google";
import { connection } from "next/server";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { sharePicture } from "@/lib/share";
import "./globals.css";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight" });

// Only for names and text typed in Hindi or Marathi.
const mukta = Mukta({
  subsets: ["devanagari"],
  preload: false,
  weight: ["400", "500", "700"],
  variable: "--font-mukta",
});

export async function generateMetadata(): Promise<Metadata> {
  // Read when a page is asked for, because the build does not know the address.
  await connection();
  return {
    metadataBase: new URL(process.env.SITE_URL!),
    title: { default: "VolunteerHub", template: "%s | VolunteerHub" },
    description: "Volunteer with NGOs whose registration has been checked, and keep a record of every verified hour.",
    openGraph: { siteName: "VolunteerHub", type: "website", images: [sharePicture] },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The security policy uses a new nonce per request, so pages cannot be prerendered.
  await connection();
  return (
    <html lang="en" className={`${interTight.variable} ${mukta.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
