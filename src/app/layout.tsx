import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import { ThemeProvider } from "../provider/theme-provider";

export const metadata: Metadata = {
  title: "Keep Going",
  description: "Learning planner",
  icons: {
    icon: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="font-sans font-normal text-base antialiased"
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          storageKey="app_theme"
        >
          {children}
          <Toaster
            position="top-center"
            containerStyle={{ zIndex: 100 }}
            toastOptions={{
              duration: 6000,
              className: "dark:bg-card dark:text-foreground",
              style: {
                background: "var(--background)",
                color: "var(--foreground)",
                border: "1px solid var(--border)",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
