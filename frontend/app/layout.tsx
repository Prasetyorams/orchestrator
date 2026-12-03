import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Providers } from "@/components/layout/Providers";
import { Shell } from "@/components/layout/Shell";
import { NotificationProvider } from "@/components/ui/Notifications";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";
import { THEME_SCRIPT } from "@/lib/themeScript";
import "./globals.css";

export const metadata: Metadata = {
  title: "Open Orchestrator",
  description: "Pusat kendali robot, proses, antrean, dan catatan automasi Open Studio.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: THEME_SCRIPT menambahkan kelas .dark ke <html>
    // sebelum React mengambil alih, jadi atribut itu memang berbeda dari HTML
    // server. Hanya berlaku untuk elemen ini, bukan anak-anaknya.
    <html lang="id" suppressHydrationWarning>
      <head>
        {/* Sebelum apa pun digambar: tanpa ini halaman gelap berkedip putih setiap dimuat. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>
          <ThemeProvider>
            <I18nProvider>
              <NotificationProvider>
                <Shell>{children}</Shell>
              </NotificationProvider>
            </I18nProvider>
          </ThemeProvider>
        </Providers>
      </body>
    </html>
  );
}
