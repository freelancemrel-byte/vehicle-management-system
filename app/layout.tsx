import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vehicle Management System",
  description: "Multi-role, multi-department vehicle, workshop, expense and approval management.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
