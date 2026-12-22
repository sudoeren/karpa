"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, CircleNotch } from "@phosphor-icons/react"
import { EngineForm, ModelChips } from "@/components/engine-form"
import { LanguagePicker } from "@/components/language-picker"
import { Logo } from "@/components/logo"
import { InterfaceLanguageSelect } from "@/components/settings"
import { Button } from "@/components/ui/button"
import { discover } from "@/lib/engine"
import { useEngineStatus } from "@/lib/engine-status"
import type { DiscoveredEngine } from "@/lib/engine-types"
import { prefs, useLanguage, usePrefs } from "@/lib/prefs"
import { PROVIDERS } from "@/lib/providers"
import { translator } from "@/lib/translator"
import { cn } from "@/lib/utils"

export function Onboarding() {
  const [step, setStep] = useState<"welcome" | "engine">("welcome")
  return (
    <main className="grid min-h-svh md:grid-cols-[1fr_1.1fr]">
      <Greeting />
      <div className="flex max-h-svh items-start overflow-y-auto px-6 py-10 md:px-14">
        <div className="my-auto w-full max-w-lg">
          {step === "welcome" ? <Welcome onNext={() => setStep("engine")} /> : <Engine onBack={() => setStep("welcome")} />}
        </div>
      </div>
    </main>
  )
}

function Greeting() {
  return (
    <div aria-hidden="true" className="bg-output text-output-ink font-display hidden flex-col justify-between overflow-hidden border-r p-10 md:flex">
      <Logo size={40} />
      <div className="text-[clamp(2.5rem,5.5vw,4.75rem)] leading-[1.12] font-medium tracking-tight">
        <p className="opacity-25">Hello.</p>
        <p className="opacity-45">Bonjour.</p>
        <p className="opacity-70">こんにちは。</p>
        <p>Merhaba.</p>
      </div>
      <span />
    </div>
  )
}

function Welcome({ onNext }: { onNext: () => void }) {
  const { targetLang } = usePrefs()
  const { language, t } = useLanguage()
  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight text-balance">{t.welcome}</h1>
      <p className="text-muted-foreground mt-4 text-lg leading-relaxed text-pretty">{t.welcomeDesc}</p>
      <div className="my-9 divide-y border-y">
        <div className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm font-medium">{t.interfaceLanguage}</span>
          <InterfaceLanguageSelect value={language} label={t.interfaceLanguage} />
        </div>
        <div className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm font-medium">{t.usualTarget}</span>
          <LanguagePicker
            label={t.usualTarget}
            value={targetLang}
            onChange={(name) => {
              prefs.set({ targetLang: name })
              translator.set({ targetLang: name })
            }}
          />
        </div>
      </div>
      <Button size="lg" onClick={onNext}>
        {t.next}
      </Button>
    </>
  )
}

function Engine({ onBack }: { onBack: () => void }) {
  const { provider, baseUrl, model } = usePrefs()
  const { state } = useEngineStatus()
  const { t } = useLanguage()
  const [found, setFound] = useState<DiscoveredEngine[] | null>(null)
  const [manual, setManual] = useState(false)

  const choose = (engine: DiscoveredEngine) =>
    prefs.set({ provider: engine.provider, baseUrl: engine.baseUrl, model: engine.models[0] ?? "" })

  const search = useCallback(async () => {
    const engines = await discover().catch(() => [])
    const best = engines.find((engine) => engine.models.length > 0) ?? engines[0]
    if (best) choose(best)
    setFound(engines)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- results arrive later
    void search()
  }, [search])

  const isChosen = (engine: DiscoveredEngine) => engine.provider === provider && engine.baseUrl === baseUrl
  const models = found?.find(isChosen)?.models ?? []
  const ready = manual ? state === "online" : (found?.some(isChosen) ?? false)

  return (
    <>
      <h1 className="font-display text-3xl font-medium tracking-tight">{t.setupTitle}</h1>
      <div className="my-7 space-y-4">
        {manual ? (
          <EngineForm />
        ) : found === null ? (
          <p className="text-muted-foreground flex items-center gap-2">
            <CircleNotch className="size-4 animate-spin" /> {t.lookingForEngines}
          </p>
        ) : (
          <>
            <p className="text-muted-foreground leading-relaxed text-pretty">{found.length > 0 ? t.enginesFound : t.enginesMissing}</p>
            {found.map((engine) => (
              <button
                key={engine.baseUrl}
                onClick={() => choose(engine)}
                aria-pressed={isChosen(engine)}
                className={cn(
                  "focus-visible:ring-ring flex w-full items-center gap-3 rounded-xl border px-4 py-3.5 text-left outline-none focus-visible:ring-2",
                  isChosen(engine) ? "border-primary bg-accent" : "border-input hover:border-primary"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{PROVIDERS[engine.provider].name}</span>
                  <span className="text-muted-foreground block truncate font-mono text-xs">
                    {isChosen(engine) && model ? model : engine.models.join(", ") || engine.baseUrl}
                  </span>
                </span>
                {isChosen(engine) && <Check weight="bold" className="text-primary size-5" />}
              </button>
            ))}
            {models.length > 1 && (
              <div className="space-y-2 pt-1">
                <p className="text-sm font-medium">{t.model}</p>
                <ModelChips models={models} />
              </div>
            )}
            <div className="flex gap-2">
              {found.length === 0 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFound(null)
                    void search()
                  }}
                >
                  {t.lookAgain}
                </Button>
              )}
              <Button variant="link" className="px-0" onClick={() => setManual(true)}>
                {t.otherEngine}
              </Button>
            </div>
          </>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button size="lg" variant={ready ? "default" : "outline"} onClick={() => prefs.set({ onboarded: true })}>
          {ready ? t.start : t.later}
        </Button>
        <Button size="lg" variant="ghost" onClick={onBack}>
          {t.back}
        </Button>
      </div>
    </>
  )
}
