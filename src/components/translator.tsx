"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowsClockwise,
  ArrowsLeftRight,
  Check,
  Copy,
  FileText,
  FloppyDisk,
  SpeakerHigh,
  Star,
  Stop,
  X,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { EngineBadge } from "@/components/engine-badge"
import { IconButton } from "@/components/icon-button"
import { LanguagePicker } from "@/components/language-picker"
import { MarkdownViewer } from "@/components/markdown-viewer"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { useTTS } from "@/hooks/use-tts"
import { detectLanguage, saveFile } from "@/lib/engine"
import { TONES } from "@/lib/engine-types"
import { describeError, needsSettings } from "@/lib/errors"
import { ACCEPT, checkFile, extensionOf, formatSize, translatedName } from "@/lib/files"
import { announceFinish } from "@/lib/finish"
import { sameTranslation, toggleFavorite, useLibrary } from "@/lib/history"
import { AUTO } from "@/lib/languages"
import { useLanguage, usePrefs } from "@/lib/prefs"
import {
  cancelTranslation,
  changeTarget,
  clearAll,
  copyOutput,
  openFile,
  setMode,
  setSource,
  startTranslation,
  swapLanguages,
  swapped,
  translator,
  useTranslator,
} from "@/lib/translator"
import { cn } from "@/lib/utils"

/** Rendering megabytes of text would freeze the window. */
const PREVIEW = 30_000

/** Short phrases read like a headline, long texts like a page. */
const textSize = (length: number) =>
  length < 90 ? "text-[26px] leading-[1.35]" : length < 400 ? "text-xl leading-relaxed" : "text-[17px] leading-relaxed"

export function Translator() {
  const state = useTranslator()
  const { live } = usePrefs()
  const { t } = useLanguage()
  const [dragging, setDragging] = useState(false)
  const { mode, source, file, sourceLang, targetLang, tone, busy } = state
  const ready = source.trim() !== "" && (mode === "text" || file !== null)

  useEffect(() => {
    if (sourceLang !== AUTO || mode === "file" || source.trim().length < 8) return
    const timer = setTimeout(async () => {
      const detected = await detectLanguage(source)
      if (translator.get().source === source) translator.set({ detected })
    }, 250)
    return () => clearTimeout(timer)
  }, [source, sourceLang, mode])

  const translated = state.finished?.sourceText === source && state.finished.targetLang === targetLang && (state.finished.tone ?? "standard") === tone
  useEffect(() => {
    if (!live || mode === "file" || translated || source.trim().length < 2) return
    const timer = setTimeout(() => void startTranslation(), 700)
    return () => clearTimeout(timer)
    // Source language is left out: detecting it must not start another run.
  }, [live, mode, translated, source, targetLang, tone])

  const loadFile = async (chosen: File | undefined) => {
    if (!chosen) return
    const problem = checkFile(chosen)
    if (problem) return void toast.error(t[problem])
    openFile({ name: chosen.name, size: chosen.size }, await chosen.text())
  }

  const run = async () => {
    if (await startTranslation()) announceFinish(file?.name ?? translator.get().output.slice(0, 120))
  }

  return (
    <div
      className="flex h-full flex-col"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setDragging(false)
        void loadFile(event.dataTransfer.files[0])
      }}
    >
      <h1 className="sr-only">Karpa</h1>
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b py-2">
        <div className="flex min-w-0 items-center justify-between gap-2 pr-1 pl-2 md:pl-4">
          <LanguagePicker
            label={t.sourceLanguage}
            value={sourceLang}
            detected={state.detected}
            allowAuto
            onChange={(name) => translator.set({ sourceLang: name, detected: null })}
          />
          <Segmented
            label={`${t.text} / ${t.file}`}
            className="hidden lg:inline-flex"
            value={mode}
            options={[
              { value: "text", label: t.text },
              { value: "file", label: t.file },
            ]}
            onChange={setMode}
          />
        </div>
        <IconButton icon={ArrowsLeftRight} label={t.swap} onClick={swapLanguages} disabled={busy || !swapped(state)} />
        <div className="min-w-0 pl-1">
          <LanguagePicker
            label={t.targetLanguage}
            value={targetLang}
            onChange={(name) => changeTarget({ targetLang: name })}
          />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1">
        <section className="relative flex min-h-0 min-w-0 flex-col">
          {mode === "text" ? (
            <SourceText />
          ) : (
            <SourceFile onChoose={loadFile} />
          )}
          {dragging && (
            <div className="bg-accent text-primary font-display border-primary pointer-events-none absolute inset-3 grid place-items-center rounded-xl border-2 border-dashed text-xl">
              {t.dropTitle}
            </div>
          )}
        </section>
        <Output />
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-3 border-t px-3 py-2.5 md:px-4">
        <Segmented
          label={t.tone}
          className="hidden lg:inline-flex"
          value={tone}
          options={TONES.map((value) => ({ value, label: t[value] }))}
          onChange={(value) => changeTarget({ tone: value })}
        />
        <select
          aria-label={t.tone}
          value={tone}
          onChange={(event) => changeTarget({ tone: event.target.value as typeof tone })}
          className="bg-muted focus-visible:ring-ring h-9 rounded-lg px-3 text-[13px] font-medium outline-none focus-visible:ring-2 lg:hidden"
        >
          {TONES.map((value) => (
            <option key={value} value={value}>
              {t[value]}
            </option>
          ))}
        </select>
        <div className="flex min-w-0 items-center gap-2">
          <EngineBadge />
          {busy ? (
            <Button variant="outline" size="lg" className="min-w-32" onClick={cancelTranslation}>
              <Stop weight="fill" /> {t.stop}
            </Button>
          ) : (
            <Button size="lg" className="min-w-32" onClick={run} disabled={!ready}>
              {t.translate}
            </Button>
          )}
        </div>
      </footer>
    </div>
  )
}

function SourceText() {
  const { source, sourceLang, detected } = useTranslator()
  const { language, t } = useLanguage()
  const tts = useTTS()
  const spoken = sourceLang === AUTO ? (detected ?? "") : sourceLang
  return (
    <>
      <textarea
        // The one thing people open Karpa to do.
        autoFocus
        dir="auto"
        value={source}
        onChange={(event) => setSource(event.target.value)}
        placeholder={t.sourcePlaceholder}
        aria-label={t.sourcePlaceholder}
        className={cn(
          "placeholder:text-muted-foreground/70 min-h-0 flex-1 resize-none bg-transparent px-5 pt-5 outline-none md:px-7 md:pt-6",
          textSize(source.length)
        )}
      />
      <div className="flex h-13 shrink-0 items-center gap-0.5 px-3 md:px-4">
        {source ? (
          <>
            <span className="text-muted-foreground mr-auto ml-2 text-xs tabular-nums">
              {source.length.toLocaleString(language)} {t.characters}
            </span>
            {tts.canSpeak(spoken) && (
              <IconButton icon={SpeakerHigh} label={t.listen} active={tts.isSpeaking(source)} onClick={() => tts.toggle(source, spoken)} />
            )}
            <IconButton icon={X} label={t.clear} onClick={clearAll} />
          </>
        ) : (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setMode("file")}>
            <FileText /> {t.chooseFile}
          </Button>
        )}
      </div>
    </>
  )
}

function SourceFile({ onChoose }: { onChoose: (file: File | undefined) => void }) {
  const { file, source } = useTranslator()
  const { language, t } = useLanguage()
  const input = useRef<HTMLInputElement>(null)
  const choose = () => input.current?.click()
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(event) => {
          onChoose(event.target.files?.[0])
          // Allow choosing the same file again.
          event.target.value = ""
        }}
      />
      {file ? (
        <>
          <div className="flex shrink-0 items-center gap-3 border-b px-5 py-3 md:px-7">
            <FileText className="text-muted-foreground size-5 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-muted-foreground text-xs whitespace-nowrap">{formatSize(file.size, language)}</span>
            <Button variant="ghost" size="sm" onClick={choose}>
              {t.changeFile}
            </Button>
          </div>
          <pre dir="auto" className="selectable text-muted-foreground min-h-0 flex-1 overflow-auto px-5 py-4 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap md:px-7">
            {source.slice(0, PREVIEW)}
          </pre>
          {source.length > PREVIEW && <p className="text-muted-foreground border-t px-5 py-2 text-xs md:px-7">{t.previewCut}</p>}
        </>
      ) : (
        <div className="border-input m-4 flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center md:m-6">
          <h2 className="font-display text-xl font-medium">{t.dropTitle}</h2>
          <p className="text-muted-foreground max-w-sm text-sm leading-relaxed text-pretty">{t.dropDesc}</p>
          <Button variant="outline" className="mt-2" onClick={choose}>
            {t.chooseFile}
          </Button>
        </div>
      )}
    </>
  )
}

function Output() {
  const { mode, source, file, targetLang, busy, thinking, progress, error, notice, finished, ...state } = useTranslator()
  // While choosing a file, the text's translation steps aside.
  const output = mode === "file" && !file ? "" : state.output
  const { provider } = usePrefs()
  const { favorites } = useLibrary()
  const { language, t } = useLanguage()
  const [copied, setCopied] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const tts = useTTS()
  const starred = finished !== null && favorites.some((item) => sameTranslation(item, finished))
  const status = thinking ? t.thinking : t.translating

  // Follow the text as it is written, unless the reader has scrolled up.
  useEffect(() => {
    const element = scroller.current
    if (!busy || !element) return
    if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) element.scrollTop = element.scrollHeight
  }, [output, busy])

  const copy = async () => {
    if (!(await copyOutput())) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const save = async () => {
    if (!file) return
    try {
      if (await saveFile(translatedName(file.name, targetLang), output)) toast.success(t.saved)
    } catch (failure) {
      const detail = failure && typeof failure === "object" && "detail" in failure ? String(failure.detail) : String(failure)
      toast.error(detail)
    }
  }

  return (
    <section className="bg-output relative flex min-h-0 min-w-0 flex-col border-t md:border-t-0 md:border-l" aria-busy={busy}>
      {busy && progress && progress.total > 1 && (
        <div
          role="progressbar"
          aria-valuenow={progress.done}
          aria-valuemax={progress.total}
          className="bg-primary absolute top-0 left-0 h-0.5 transition-[width] duration-300"
          style={{ width: `${(progress.done / progress.total) * 100}%` }}
        />
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-2 md:px-7 md:pt-6">
        {error ? (
          <div role="alert" className="max-w-md space-y-3">
            <p className="font-display text-lg font-medium text-pretty">{describeError(error, provider, t)}</p>
            {error.detail && <p className="selectable text-muted-foreground text-sm break-words">{error.detail}</p>}
            {needsSettings(error.code) ? (
              <Button asChild variant="outline">
                <Link href="/settings">{t.engineSettings}</Link>
              </Button>
            ) : (
              <Button variant="outline" onClick={() => void startTranslation()}>
                {t.retry}
              </Button>
            )}
          </div>
        ) : output ? (
          file ? (
            extensionOf(file.name) === "md" && output.length < PREVIEW ? (
              <MarkdownViewer content={output} className="selectable text-output-ink" />
            ) : (
              <pre dir="auto" className="selectable text-output-ink font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
                {output.slice(0, PREVIEW)}
              </pre>
            )
          ) : (
            <p
              dir="auto"
              className={cn("selectable text-output-ink break-words whitespace-pre-wrap", textSize(Math.max(source.length, output.length)), busy && "writing")}
            >
              {output}
            </p>
          )
        ) : busy ? (
          <p className="text-muted-foreground writing text-lg">{status}</p>
        ) : (
          <p className="text-muted-foreground/70 text-[26px] leading-[1.35]">{t.outputPlaceholder}</p>
        )}
        {notice && <p className="text-muted-foreground mt-4 border-t pt-3 text-sm">{t[notice]}</p>}
      </div>
      <div className="flex h-13 shrink-0 items-center gap-0.5 px-3 md:px-4">
        <span className="text-muted-foreground mr-auto ml-2 text-xs tabular-nums" aria-live="polite">
          {busy && progress && progress.total > 1
            ? `${progress.done.toLocaleString(language)} / ${progress.total.toLocaleString(language)}`
            : busy && output
              ? status
              : ""}
        </span>
        {output && !busy && !error && (
          <>
            {!file && <IconButton icon={ArrowsClockwise} label={t.reword} onClick={() => void startTranslation({ reword: true })} />}
            {!file && tts.canSpeak(targetLang) && (
              <IconButton icon={SpeakerHigh} label={t.listen} active={tts.isSpeaking(output)} onClick={() => tts.toggle(output, targetLang)} />
            )}
            {finished && (
              <IconButton icon={Star} label={starred ? t.unfavorite : t.favorite} active={starred} onClick={() => toggleFavorite(finished)} />
            )}
            <IconButton icon={copied ? Check : Copy} label={copied ? t.copied : t.copy} onClick={copy} />
            {file && (
              <Button size="sm" className="ml-2" onClick={save}>
                <FloppyDisk /> {t.saveFile}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
