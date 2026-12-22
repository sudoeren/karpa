"use client"

import type { Icon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface IconButtonProps {
  icon: Icon
  label: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
  className?: string
}

export function IconButton({ icon: Icon, label, onClick, disabled, active, className }: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          disabled={disabled}
          className={cn("text-muted-foreground hover:text-foreground", active && "text-primary", className)}
        >
          <Icon weight={active ? "fill" : "regular"} className="size-[18px]" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
