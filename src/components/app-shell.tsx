"use client"

import { useEffect, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ClockCounterClockwise, GearSix, Star, Translate } from "@phosphor-icons/react"
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts"
import { Logo } from "@/components/logo"
import { Onboarding } from "@/components/onboarding"
import { TooltipProvider } from "@/components/ui/tooltip"
import { onQuickTranslate, setShortcut } from "@/lib/engine"
import { watchEngine } from "@/lib/engine-status"
import { SHORTCUT, prefs, useLanguage, usePrefs } from "@/lib/prefs"
import { useHydrated } from "@/lib/store"
import { clearAll, setMode, setSource, startTranslation } from "@/lib/translator"
import { cn } from "@/lib/utils"

export const NAV = [
  { href: "/", icon: Translate, key: "translate" },
  { href: "/history", icon: ClockCounterClockwise, key: "history" },
  { href: "/favorites", icon: Star, key: "favorites" },
  { href: "/settings", icon: GearSix, key: "settings" },
] as const

export function AppShell({ children }: { children: ReactNode }) {
  // Everything depends on settings stored on this device, which the prebuilt
  // page cannot know.
  if (!useHydrated()) return null
  return (
    <TooltipProvider delayDuration={400}>
      <App>{children}</App>
    </TooltipProvider>
  )
}

function App({ children }: { children: ReactNode }) {
  const { onboarded } = usePrefs()
  const { language } = useLanguage()
  const router = useRouter()

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    if (!onboarded) return
    return watchEngine()
  }, [onboarded])

  useEffect(() => {
    if (!onboarded) return
    // A shortcut taken by another app is reported in Settings, not at launch.
    if (prefs.get().shortcut) setShortcut(SHORTCUT).catch(() => prefs.set({ shortcut: false }))
    return onQuickTranslate((text) => {
      clearAll()
      setMode("text")
      setSource(text)
      router.push("/")
      void startTranslation()
    })
  }, [onboarded, router])

  if (!onboarded) return <Onboarding />

  return (
    <div className="flex h-svh flex-col-reverse md:flex-row">
      <Navigation />
      <main className="min-h-0 min-w-0 flex-1">{children}</main>
      <KeyboardShortcuts />
    </div>
  )
}

function Navigation() {
  const pathname = usePathname()
  const { t } = useLanguage()
  return (
    <nav className="bg-rail flex shrink-0 justify-around border-t p-1.5 md:w-[84px] md:flex-col md:justify-start md:gap-1 md:border-t-0 md:border-r md:p-2">
      <Logo size={30} className="mx-auto mt-3 mb-5 hidden md:block" />
      {NAV.map(({ href, icon: Icon, key }) => {
        const active = pathname.replace(/(.)\/$/, "$1") === href
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition-colors md:flex-none md:py-2.5",
              active ? "text-primary bg-accent" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon weight={active ? "fill" : "regular"} className="size-[21px]" />
            <span className="max-w-full truncate">{t[key]}</span>
          </Link>
        )
      })}
    </nav>
  )
}
