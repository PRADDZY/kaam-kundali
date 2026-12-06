import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kaam Kundali",
  description:
    "Build a shareable portfolio from your work photos and help customers find relevant examples.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
