"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import { NAV } from "@/components/app-shell"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useLanguage } from "@/lib/prefs"
import { cancelTranslation, copyOutput, startTranslation, swapLanguages, translator } from "@/lib/translator"

const MOD = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl"

export function Keys({ children }: { children: string }) {
  return (
    <kbd className="bg-muted text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap">
      {children.replace("Mod", MOD)}
    </kbd>
  )
}

export function KeyboardShortcuts() {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const { t } = useLanguage()

  useEffect(() => {
    const onKeyDown = async (event: KeyboardEvent) => {
      if (event.key === "Escape" && translator.get().busy) return cancelTranslation()
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const run = (action: () => void) => {
        event.preventDefault()
        action()
      }
      if (key === "enter") return run(() => void startTranslation())
      if (key === ",") return run(() => router.push("/settings"))
      if (key === "/" || key === "?") return run(() => setOpen((value) => !value))
      if (event.shiftKey && key === "s") return run(swapLanguages)
      if (event.shiftKey && key === "l") return run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))
      if (event.shiftKey && key === "c" && translator.get().output) {
        event.preventDefault()
        if (await copyOutput()) toast.success(t.copied)
        return
      }
      const page = NAV[Number(key) - 1]
      if (!event.shiftKey && page) run(() => router.push(page.href))
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [router, resolvedTheme, setTheme, t])

  const shortcuts = [
    ["Mod Enter", t.translate],
    ["Esc", t.stop],
    ["Mod Shift C", t.copyTranslation],
    ["Mod Shift S", t.swap],
    ["Mod Shift L", t.toggleTheme],
    ["Mod 1–4", `${t.translate}, ${t.history}, ${t.favorites}, ${t.settings}`],
    ["Mod /", t.shortcuts],
  ]

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{t.shortcuts}</DialogTitle>
          <DialogDescription className="sr-only">{t.shortcuts}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y">
          {shortcuts.map(([keys, action]) => (
            <li key={keys} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              {action}
              <Keys>{keys}</Keys>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
