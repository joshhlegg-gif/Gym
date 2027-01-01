import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Gym log", description: "Private training and bodyweight log", appleWebApp: { capable: true, title: "Gym log" } };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
