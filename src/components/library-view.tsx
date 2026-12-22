"use client"

import { useDeferredValue, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Copy, FileText, MagnifyingGlass, Star, Trash } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Confirm } from "@/components/confirm"
import { IconButton } from "@/components/icon-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { copyText } from "@/lib/engine"
import {
  library,
  removeItem,
  replaceAll,
  sameTranslation,
  toggleFavorite,
  useLibrary,
  type HistoryItem,
} from "@/lib/history"
import { AUTO, languageLabel } from "@/lib/languages"
import { useLanguage } from "@/lib/prefs"
import { openItem } from "@/lib/translator"

const PAGE = 60

function dayLabel(timestamp: number, locale: string, today: string, yesterday: string): string {
  const date = new Date(timestamp)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return today
  now.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return yesterday
  return date.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })
}

export function LibraryView({ kind }: { kind: "history" | "favorites" }) {
  const items = useLibrary()[kind]
  const { language, t } = useLanguage()
  const [search, setSearch] = useState("")
  const [limit, setLimit] = useState(PAGE)
  const query = useDeferredValue(search.trim().toLocaleLowerCase(language))

  const matches = query
    ? items.filter((item) =>
        [item.sourceText, item.translatedText, item.fileName ?? ""].some((text) => text.toLocaleLowerCase(language).includes(query))
      )
    : items
  const groups = Map.groupBy(matches.slice(0, limit), (item) => dayLabel(item.timestamp, language, t.today, t.yesterday))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8">
        <header className="bg-background sticky top-0 z-10 flex flex-wrap items-center gap-3 py-5">
          <h1 className="font-display mr-auto text-2xl font-medium tracking-tight">{t[kind]}</h1>
          {items.length > 0 && (
            <div className="relative w-56">
              <MagnifyingGlass className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.search} aria-label={t.search} className="pl-9" />
            </div>
          )}
          {kind === "history" && items.length > 0 && (
            <Confirm title={t.clearHistory} description={t.clearHistoryDesc} onConfirm={() => replaceAll("history", [])}>
              <Button variant="ghost" className="text-muted-foreground">
                {t.clearHistory}
              </Button>
            </Confirm>
          )}
        </header>

        {matches.length === 0 && (
          <p className="text-muted-foreground max-w-xs pt-10 text-lg leading-relaxed text-pretty">
            {query ? t.noMatch : kind === "history" ? t.historyEmpty : t.favoritesEmpty}
          </p>
        )}
        {[...groups].map(([day, entries]) => (
          <section key={day} className="mb-6">
            <h2 className="text-muted-foreground mb-1 text-sm">{day}</h2>
            <ul className="divide-y border-y">
              {entries.map((item) => (
                <Entry key={item.id} item={item} kind={kind} />
              ))}
            </ul>
          </section>
        ))}
        {matches.length > limit && (
          <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>
            {t.next}
          </Button>
        )}
      </div>
    </div>
  )
}

function Entry({ item, kind }: { item: HistoryItem; kind: "history" | "favorites" }) {
  const { favorites } = useLibrary()
  const { language, t } = useLanguage()
  const router = useRouter()
  const starred = favorites.some((favorite) => sameTranslation(favorite, item))
  const label = (name: string) => (name === AUTO ? "" : languageLabel(name, language))

  const open = () => {
    openItem(item)
    router.push("/")
  }

  const remove = () => {
    const before = library.get()[kind]
    removeItem(kind, item.id)
    toast(t.remove, { description: item.sourceText.slice(0, 60), action: { label: t.undo, onClick: () => replaceAll(kind, before) } })
  }

  return (
    <li className="group py-3">
      <button onClick={open} aria-label={`${t.openInTranslator}: ${item.sourceText.slice(0, 60)}`} className="focus-visible:ring-ring block w-full rounded-md text-left outline-none focus-visible:ring-2">
        {item.fileName ? (
          <span className="flex items-center gap-2 font-medium">
            <FileText className="text-muted-foreground size-4" /> {item.fileName}
          </span>
        ) : (
          <>
            <span dir="auto" className="line-clamp-2">
              {item.sourceText.slice(0, 400)}
            </span>
            <span dir="auto" className="text-output-ink mt-1 line-clamp-2">
              {item.translatedText.slice(0, 400)}
            </span>
          </>
        )}
      </button>
      <div className="mt-1 flex h-9 items-center">
        <span className="text-muted-foreground mr-auto flex items-center gap-1.5 text-xs">
          {label(item.sourceLang)} <ArrowRight className="size-3" /> {label(item.targetLang)}
        </span>
        <div className="flex transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          <IconButton icon={Copy} label={t.copyTranslation} onClick={async () => void ((await copyText(item.translatedText)) && toast.success(t.copied))} />
          {kind === "history" && (
            <IconButton icon={Star} label={starred ? t.unfavorite : t.favorite} active={starred} onClick={() => toggleFavorite(item)} />
          )}
          <IconButton icon={Trash} label={kind === "history" ? t.delete : t.unfavorite} onClick={remove} />
        </div>
      </div>
    </li>
  )
}
