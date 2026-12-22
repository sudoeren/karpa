import type { Metadata } from "next"
import "./globals.css"
import { AppShell } from "@/components/app-shell"
import { IconProvider } from "@/components/icon-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"

export const metadata: Metadata = {
  title: "Karpa",
  description: "Private AI translation with the model of your choice.",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <IconProvider>
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
            <AppShell>{children}</AppShell>
            <Toaster position="top-center" />
          </ThemeProvider>
        </IconProvider>
      </body>
    </html>
  )
}
