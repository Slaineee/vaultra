import * as React from "react"
import { cn } from "cn"

function Input({
  className,
  type,
  autoComplete = "off",
  spellCheck = false,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      autoComplete={autoComplete}
      spellCheck={spellCheck}
      data-1p-ignore
      data-lpignore="true"
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input/80 bg-input/20 px-3 py-1 text-base shadow-[inset_0_1px_0_rgb(255_255_255_/_2%)] transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground/85 hover:border-primary/30 hover:bg-input/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-ring focus-visible:bg-background/45 focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:shadow-[0_0_0_1px_rgb(95_192_221_/_12%),0_8px_24px_rgb(0_0_0_/_16%)]",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
