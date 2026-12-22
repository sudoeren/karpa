import type { ComponentProps } from "react"
import { CaretDown } from "@phosphor-icons/react"
import { cn } from "@/lib/utils"

/** The system's own menu behind a trigger that matches the rest of Karpa. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <select
        className="bg-muted focus-visible:ring-ring h-9 w-full appearance-none rounded-lg border-0 pr-8 pl-3 text-[13px] font-medium outline-none focus-visible:ring-2"
        {...props}
      />
      <CaretDown className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2" />
    </span>
  )
}
