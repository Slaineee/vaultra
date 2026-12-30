"use client"

import * as React from "react"
import { cn } from "cn"
import { useIsPresent, usePresence } from "motion/react"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"

const FocusContext = React.createContext<ReturnType<typeof useReturnFocus> | undefined>(undefined)

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  const present = useIsPresent()
  const open = present ? props.open : false
  const restore = useReturnFocus(open)
  return (
    <FocusContext.Provider value={restore}>
      <DialogPrimitive.Root data-slot="dialog" {...props} open={open} />
    </FocusContext.Provider>
  )
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn("fixed inset-0 z-50 ", className)}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const restore = React.useContext(FocusContext)
  const [present, remove] = usePresence()
  const positioner = React.useRef<HTMLDivElement>(null)

  // Conditional dialogs stay mounted only for the Radix exit. Wait for the
  // actual CSS timeline, including zero-duration transitions and interruptions.
  React.useLayoutEffect(() => {
    if (present || !remove) return
    const animations = positioner.current?.getAnimations() ?? []
    let cancelled = false
    void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (!cancelled) remove()
    })
    return () => {
      cancelled = true
    }
  }, [present, remove])

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <div
        className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4"
        data-slot="dialog-positioner"
        ref={positioner}
        inert={!present}
      >
        <DialogPrimitive.Content
          data-slot="dialog-content"
          onCloseAutoFocus={restore}
          className={cn(
            "pointer-events-auto relative grid max-h-full w-full max-w-lg gap-4 overflow-y-auto rounded-xl border border-border/80 bg-popover p-6 text-popover-foreground outline-none sm:max-w-lg",
            className,
          )}
          {...props}
        >
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close
              data-slot="dialog-close"
              className="absolute top-4 right-4 grid size-8 place-items-center rounded-md border border-transparent text-muted-foreground transition-[color,background-color,border-color,transform] duration-200 outline-none hover:border-border/70 hover:bg-accent/80 hover:text-foreground active:scale-95 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-popover disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
            >
              <XIcon />
              <span className="sr-only">关闭</span>
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </div>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">关闭</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
