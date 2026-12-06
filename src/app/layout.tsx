import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { ServiceWorker } from "@/components/common/service-worker";

export const metadata: Metadata = {
  title: { default: "Workout HQ", template: "%s · Workout HQ" },
  description: "Personal training, performance and recovery.",
  applicationName: "Workout HQ",
  appleWebApp: { capable: true, title: "Workout HQ", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0d10" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark h-full antialiased" style={{ colorScheme: "dark" }} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>{children}</Providers>
        <ServiceWorker />
      </body>
    </html>
  );
}
