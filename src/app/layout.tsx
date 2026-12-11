import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Plus_Jakarta_Sans, Caveat } from "next/font/google";
import "./globals.css";

/** Headings, and (in italic) the softer accent lines and letters. */
const display = Instrument_Serif({
  variable: "--nf-display",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const body = Plus_Jakarta_Sans({
  variable: "--nf-body",
  subsets: ["latin"],
});

/** Real handwriting, only for text painted into the 3D world (signs, notes on walls). */
const hand = Caveat({
  variable: "--nf-hand",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "A Little World for You",
  description: "A little place to create, explore, and just be.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#fbf2f4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${hand.variable} h-full antialiased`}>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
