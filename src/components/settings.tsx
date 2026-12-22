"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowUpRight, X } from "@phosphor-icons/react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import { Confirm } from "@/components/confirm"
import { EngineForm } from "@/components/engine-form"
import { IconButton } from "@/components/icon-button"
import { Keys } from "@/components/keyboard-shortcuts"
import { Logo } from "@/components/logo"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { exportBackup, importBackup } from "@/lib/backup"
import { isDesktop, saveFile, setKey, setShortcut, shortcutSupported } from "@/lib/engine"
import { openExternal } from "@/lib/open-external"
import { SHORTCUT, prefs, useLanguage, usePrefs } from "@/lib/prefs"
import { PROVIDERS } from "@/lib/providers"
import { INTERFACE_LANGUAGES, fill } from "@/lib/translations"
import { version } from "../../package.json"

export function Settings() {
  const { t } = useLanguage()
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-5 pt-5 pb-20 md:px-8">
        <h1 className="font-display mb-2 text-2xl font-medium tracking-tight">{t.settings}</h1>
        <Section title={t.engine} description={t.engineDesc}>
          <EngineForm />
        </Section>
        <Section title={t.translation}>
          <TranslationSettings />
        </Section>
        <Section title={t.glossary} description={t.glossaryDesc}>
          <Glossary />
        </Section>
        {isDesktop() && (
          <Section title={t.quick}>
            <QuickTranslate />
          </Section>
        )}
        <Section title={t.appearance}>
          <Appearance />
        </Section>
        <Section title={t.data} description={t.dataDesc}>
          <Data />
        </Section>
        <Section title={t.about}>
          <About />
        </Section>
      </div>
    </div>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t py-8 first-of-type:border-t-0 md:grid-cols-[190px_1fr]">
      <div>
        <h2 className="font-display text-lg font-medium">{title}</h2>
        {description && <p className="text-muted-foreground mt-1 text-sm leading-relaxed text-pretty">{description}</p>}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  )
}

function Row({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6">
      <div>
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="text-muted-foreground mt-0.5 text-sm text-pretty">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function TranslationSettings() {
  const { live, temperature, notify, sound } = usePrefs()
  const { t } = useLanguage()

  const changeNotify = async (on: boolean) => {
    if (on && Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") {
      toast.error(t.notifyDenied)
      return
    }
    prefs.set({ notify: on })
  }

  return (
    <>
      <Row title={t.live} description={t.liveDesc}>
        <Switch aria-label={t.live} checked={live} onCheckedChange={(on) => prefs.set({ live: on })} />
      </Row>
      <Row title={t.notify} description={t.notifyDesc}>
        <Switch aria-label={t.notify} checked={notify} onCheckedChange={changeNotify} />
      </Row>
      <Row title={t.sound}>
        <Switch aria-label={t.sound} checked={sound} onCheckedChange={(on) => prefs.set({ sound: on })} />
      </Row>
      <Row title={t.temperature} description={t.temperatureDesc}>
        <div className="flex w-40 shrink-0 items-center gap-3">
          <Slider aria-label={t.temperature} value={[temperature]} min={0} max={1} step={0.1} onValueChange={([value]) => prefs.set({ temperature: value })} />
          <span className="text-muted-foreground w-6 text-right text-sm tabular-nums">{temperature.toFixed(1)}</span>
        </div>
      </Row>
    </>
  )
}

function Glossary() {
  const { glossary } = usePrefs()
  const { t } = useLanguage()
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const first = useRef<HTMLInputElement>(null)

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const term = { from: from.trim(), to: to.trim() }
          if (!term.from || !term.to) return
          const rest = glossary.filter((other) => other.from.toLowerCase() !== term.from.toLowerCase())
          prefs.set({ glossary: [term, ...rest] })
          setFrom("")
          setTo("")
          first.current?.focus()
        }}
      >
        <Input ref={first} value={from} onChange={(event) => setFrom(event.target.value)} placeholder={t.term} aria-label={t.term} />
        <Input value={to} onChange={(event) => setTo(event.target.value)} placeholder={t.termTranslation} aria-label={t.termTranslation} />
        <Button type="submit" variant="outline" disabled={!from.trim() || !to.trim()}>
          {t.add}
        </Button>
      </form>
      {glossary.length > 0 && (
        <ul className="mt-3 divide-y border-y">
          {glossary.map((term) => (
            <li key={term.from} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 py-1 pl-3 text-sm">
              <span className="truncate">{term.from}</span>
              <span className="text-output-ink truncate">{term.to}</span>
              <IconButton icon={X} label={`${t.remove}: ${term.from}`} onClick={() => prefs.set({ glossary: glossary.filter((other) => other !== term) })} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function QuickTranslate() {
  const { shortcut } = usePrefs()
  const { t } = useLanguage()
  const [supported, setSupported] = useState<boolean | null>(null)
  useEffect(() => {
    void shortcutSupported().then(setSupported)
  }, [])
  if (supported === null) return null

  if (!supported) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">{t.quickWayland}</p>
        <code className="bg-muted inline-block rounded-md px-3 py-2 font-mono text-sm">karpa --clipboard</code>
      </div>
    )
  }

  const change = async (on: boolean) => {
    try {
      await setShortcut(on ? SHORTCUT : null)
      prefs.set({ shortcut: on })
    } catch {
      toast.error(t.shortcutTaken)
    }
  }
  const [before, after] = fill(t.quickDesc, {}).split("{keys}")
  return (
    <div className="flex items-center justify-between gap-6">
      <p className="text-muted-foreground text-sm leading-relaxed">
        {before}
        <Keys>Mod Alt K</Keys>
        {after}
      </p>
      <Switch aria-label={t.quick} checked={shortcut} onCheckedChange={change} />
    </div>
  )
}

function Appearance() {
  const { theme = "system", setTheme } = useTheme()
  const { language, t } = useLanguage()
  return (
    <>
      <Row title={t.theme}>
        <Segmented
          label={t.theme}
          value={theme}
          options={[
            { value: "system", label: t.system },
            { value: "light", label: t.light },
            { value: "dark", label: t.dark },
          ]}
          onChange={setTheme}
        />
      </Row>
      <Row title={t.interfaceLanguage}>
        <InterfaceLanguageSelect value={language} label={t.interfaceLanguage} />
      </Row>
    </>
  )
}

export function InterfaceLanguageSelect({ value, label }: { value: string; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => prefs.set({ language: event.target.value as (typeof INTERFACE_LANGUAGES)[number]["code"] })}
      className="bg-muted focus-visible:ring-ring h-9 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-2"
    >
      {INTERFACE_LANGUAGES.map((option) => (
        <option key={option.code} value={option.code}>
          {option.name}
        </option>
      ))}
    </select>
  )
}

function Data() {
  const { t } = useLanguage()
  const input = useRef<HTMLInputElement>(null)

  const save = async () => {
    const name = `karpa-${new Date().toISOString().slice(0, 10)}.json`
    try {
      if (await saveFile(name, exportBackup())) toast.success(t.saved)
    } catch (error) {
      toast.error((error as { detail?: string }).detail ?? String(error))
    }
  }

  const erase = async () => {
    await Promise.all(Object.values(PROVIDERS).map((provider) => setKey(provider.id, "")))
    await setShortcut(null).catch(() => {})
    localStorage.clear()
    // Start over with nothing left in memory either.
    window.location.replace("/")
  }

  return (
    <>
      <Row title={t.exportData} description={t.exportDesc}>
        <Button variant="outline" onClick={save}>
          {t.exportData}
        </Button>
      </Row>
      <Row title={t.importData} description={t.importDesc}>
        <Button variant="outline" onClick={() => input.current?.click()}>
          {t.importData}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".json"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (!file) return
            if (importBackup(await file.text())) toast.success(t.imported)
            else toast.error(t.invalidBackup)
          }}
        />
      </Row>
      <Row title={t.eraseAll} description={t.eraseAllDesc}>
        <Confirm title={t.eraseAll} description={t.eraseAllDesc} onConfirm={erase}>
          <Button variant="outline" className="text-destructive">
            {t.eraseAll}
          </Button>
        </Confirm>
      </Row>
    </>
  )
}

function About() {
  const { t } = useLanguage()
  const links = [
    [t.website, "https://karpa.erencakar.com"],
    [t.docs, "https://karpa.erencakar.com/docs"],
    [t.sourceCode, "https://github.com/sudoeren/karpa"],
    [t.releaseNotes, "https://github.com/sudoeren/karpa/releases"],
  ]
  return (
    <>
      <div className="flex items-center gap-3">
        <Logo size={40} />
        <div>
          <p className="font-display font-medium">Karpa {version}</p>
          <p className="text-muted-foreground text-sm">{t.aboutDesc}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {links.map(([label, url]) => (
          <Button key={url} variant="link" className="gap-1 px-0 has-[>svg]:px-0" onClick={() => void openExternal(url)}>
            {label} <ArrowUpRight />
          </Button>
        ))}
      </div>
    </>
  )
}
