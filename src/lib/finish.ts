import { prefs } from "@/lib/prefs"
import { translations } from "@/lib/translations"

function chime() {
  const context = new AudioContext()
  const gain = context.createGain()
  gain.connect(context.destination)
  gain.gain.setValueAtTime(0.12, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.5)
  for (const [frequency, delay] of [[660, 0], [880, 0.09]]) {
    const tone = context.createOscillator()
    tone.frequency.value = frequency
    tone.connect(gain)
    tone.start(context.currentTime + delay)
    tone.stop(context.currentTime + 0.5)
  }
  setTimeout(() => void context.close(), 800)
}

/** Tell the user a translation is ready, the way they asked for. */
export function announceFinish(detail: string) {
  const { notify, sound, language } = prefs.get()
  if (sound) chime()
  if (notify && !document.hasFocus() && Notification.permission === "granted") {
    new Notification(translations[language].translationDone, { body: detail })
  }
}
