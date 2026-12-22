import { cn } from "@/lib/utils"

export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="currentColor" aria-hidden="true" className={cn("shrink-0", className)}>
      <path d="M8 5h24a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5h-4l-2.5-9a6 6 0 1 0-7 0L16 33h-4l-7 6v-6a5 5 0 0 1-2-4V10a5 5 0 0 1 5-5Z" />
    </svg>
  )
}
