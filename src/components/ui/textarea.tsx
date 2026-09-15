import * as React from "react"
import { cn } from "cn"

function Textarea({
  className,
  autoComplete = "off",
  spellCheck = false,
  ...props
}: React.ComponentProps<"textarea">) {
  return (
    <textarea
      autoComplete={autoComplete}
      spellCheck={spellCheck}
      data-1p-ignore
      data-lpignore="true"
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-md border border-input/80 bg-input/20 px-3 py-2 text-base shadow-[inset_0_1px_0_rgb(255_255_255_/_2%)] transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none placeholder:text-muted-foreground/85 hover:border-primary/30 hover:bg-input/30 focus-visible:border-ring focus-visible:bg-background/45 focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
