"use client"

import { useState } from "react"
import { CaretDown, Check } from "@phosphor-icons/react"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { AUTO, LANGUAGES, languageLabel } from "@/lib/languages"
import { rememberLanguage, useLanguage, usePrefs } from "@/lib/prefs"
import { cn } from "@/lib/utils"

interface LanguagePickerProps {
  label: string
  value: string
  onChange: (name: string) => void
  allowAuto?: boolean
  /** Shown next to "Detect language" once known. */
  detected?: string | null
  className?: string
}

export function LanguagePicker({ label, value, onChange, allowAuto, detected, className }: LanguagePickerProps) {
  const [open, setOpen] = useState(false)
  const { recentLangs } = usePrefs()
  const { language, t } = useLanguage()
  const name = (lang: string) => (lang === AUTO ? t.autoDetect : languageLabel(lang, language))

  const choose = (lang: string) => {
    if (lang !== AUTO) rememberLanguage(lang)
    onChange(lang)
    setOpen(false)
  }

  const item = (lang: string, group: string) => (
    <CommandItem
      key={lang}
      // English names stay searchable whatever the interface language.
      value={`${group} ${lang}`}
      keywords={[name(lang), lang]}
      onSelect={() => choose(lang)}
    >
      {name(lang)}
      {lang === value && <Check className="text-primary ml-auto size-4" />}
    </CommandItem>
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${label}: ${name(value)}`}
        className={cn(
          "font-display hover:bg-muted data-[state=open]:bg-muted focus-visible:ring-ring flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[17px] font-medium tracking-tight outline-none focus-visible:ring-2",
          className
        )}
      >
        <span className="truncate">
          {value === AUTO && detected ? languageLabel(detected, language) : name(value)}
        </span>
        {value === AUTO && detected && (
          <span className="text-muted-foreground font-sans text-xs font-normal tracking-normal">auto</span>
        )}
        <CaretDown className="text-muted-foreground size-3.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0">
        <Command
          filter={(_, search, keywords) => {
            const query = search.toLocaleLowerCase(language)
            const matches = keywords?.some(
              (word) => word.toLocaleLowerCase(language).startsWith(query) || word.toLowerCase().includes(search.toLowerCase())
            )
            return matches ? 1 : 0
          }}
        >
          <CommandInput placeholder={t.search} />
          <CommandList>
            <CommandEmpty>{t.noMatch}</CommandEmpty>
            {allowAuto && <CommandGroup>{item(AUTO, "auto")}</CommandGroup>}
            {recentLangs.length > 0 && (
              <CommandGroup heading={t.recent}>{recentLangs.map((lang) => item(lang, "recent"))}</CommandGroup>
            )}
            <CommandGroup heading={t.allLanguages}>
              {LANGUAGES.filter((l) => !recentLangs.includes(l.name))
                .toSorted((a, b) => name(a.name).localeCompare(name(b.name), language))
                .map((l) => item(l.name, "all"))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
