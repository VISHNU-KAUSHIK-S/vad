import type { Metadata, Viewport } from "next";
import "./globals.css";
import { VADProvider } from "@/hooks/useVAD";
import { Sidebar } from "@/components/Sidebar";

export const metadata: Metadata = {
  title: "VAD — Voice Activity Detection",
  description: "Browser-based voice activity detection using short-time energy, zero-crossing rate and adaptive thresholds.",
};

export const viewport: Viewport = { themeColor: "#0a0f1e", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-bg font-sans text-ink antialiased">
        <VADProvider>
          <div className="min-h-screen lg:flex">
            <Sidebar />
            <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              <div className="mx-auto max-w-6xl">{children}</div>
            </main>
          </div>
        </VADProvider>
      </body>
    </html>
  );
}
