"use client"

import { useState } from "react"
import Link from "next/link"
import { CaretDown, Check, Cloud, GearSix, LockSimple, WarningCircle } from "@phosphor-icons/react"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useEngineStatus } from "@/lib/engine-status"
import { prefs, useLanguage, usePrefs } from "@/lib/prefs"
import { PROVIDERS, staysLocal } from "@/lib/providers"
import { fill } from "@/lib/translations"

/** "google/gemma-4-e4b" → "gemma-4-e4b" */
const shortName = (model: string) => model.split("/").pop() || model

/** Which model will translate, and whether the text leaves the device. */
export function EngineBadge() {
  const [open, setOpen] = useState(false)
  const { state, models } = useEngineStatus()
  const { provider, baseUrl, model } = usePrefs()
  const { t } = useLanguage()
  const local = staysLocal(provider, baseUrl)
  const offline = state === "offline"
  const Icon = offline ? WarningCircle : local ? LockSimple : Cloud

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="hover:bg-muted data-[state=open]:bg-muted focus-visible:ring-ring flex min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2">
        <Icon className={offline ? "text-destructive size-5 shrink-0" : "text-local size-5 shrink-0"} />
        <span className="hidden min-w-0 leading-tight sm:block">
          <span className="block truncate text-[13px] font-medium">{shortName(model) || t.chooseModel}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {offline ? t.engineOffline : local ? t.onDevice : fill(t.sentTo, { name: PROVIDERS[provider].name })}
          </span>
        </span>
        <CaretDown className="text-muted-foreground size-3 shrink-0" />
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="w-80 p-0">
        {models.length > 0 && (
          <Command className="border-b">
            {models.length > 7 && <CommandInput placeholder={t.search} />}
            <CommandList>
              <CommandEmpty>{t.noMatch}</CommandEmpty>
              <CommandGroup heading={PROVIDERS[provider].name}>
                {models.map((id) => (
                  <CommandItem
                    key={id}
                    value={id}
                    onSelect={() => {
                      prefs.set({ model: id })
                      setOpen(false)
                    }}
                  >
                    <span className="truncate">{shortName(id)}</span>
                    {id === model && <Check className="text-primary ml-auto size-4" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        )}
        <Link href="/settings" className="hover:bg-muted flex items-center gap-2 rounded-xl px-3 py-3 text-sm">
          <GearSix className="text-muted-foreground size-4" />
          {t.engineSettings}
        </Link>
      </PopoverContent>
    </Popover>
  )
}
