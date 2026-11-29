import type { ReactNode } from "react";

export const metadata = { title: "Clavia for Next.js: example" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
