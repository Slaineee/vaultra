"use client"

import * as React from "react"
import { cn } from "cn"
import { useIsPresent, usePresence } from "motion/react"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import * as Sdk from "@ui-sdk/react/dialog"
import { GlassDialog, GlassDialogContent } from "@/components/liquid-glass/glass-dialog"
import { GlassLayer } from "@/components/liquid-glass/glass-layer"
import { surfaceCard } from "@/components/liquid-glass/glass-popup"
import { usePanelDark } from "@/components/liquid-glass/glass-surface"
import { useAppearance } from "@/hooks/use-motion-mode"
import { Button } from "@/components/ui/button"

const FocusContext = React.createContext<ReturnType<typeof useReturnFocus> | undefined>(undefined)

type Workspace = "task" | "preferences"
type DialogProps = Pick<
  React.ComponentProps<typeof Sdk.Dialog>,
  "open" | "children" | "onOpenChange"
>
const TaskContext = React.createContext<"plain" | "preview" | "glass" | null>(null)

// A select and a nested confirmation must join the same modal stack as
// the workspace that opened them. Small standalone prompts can also open
// over the Radix detail sheet and stay in that sheet's focus stack.
function Dialog({
  workspace,
  ...props
}: {
  workspace?: Workspace
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children?: React.ReactNode
}) {
  const nested = React.useContext(TaskContext)
  if (workspace || nested) return <TaskDialog workspace={workspace ?? "task"} {...props} />
  return <Prompt {...props} />
}

function TaskDialog({
  workspace,
  open,
  children,
  onOpenChange,
}: DialogProps & { workspace: Workspace }) {
  const [present, remove] = usePresence()
  const { material, reduced } = useAppearance()
  // Preferences swap just the material behind the same form. Keep its focus,
  // draft values and scrolling element during an interactive preview.
  const mode =
    workspace === "preferences" ? "preview" : material === "liquid" && !reduced ? "glass" : "plain"
  const Root = mode === "glass" ? GlassDialog : Sdk.Dialog
  React.useEffect(() => {
    if (!present && !open) remove?.()
  }, [open, present, remove])
  return (
    <TaskContext.Provider value={mode}>
      <Root
        open={present && open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(visible) => {
          if (!visible && !present) remove?.()
        }}
      >
        {children}
      </Root>
    </TaskContext.Provider>
  )
}

function Prompt({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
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

type ContentProps = React.HTMLAttributes<HTMLDivElement> & {
  showCloseButton?: boolean
  initialFocus?: () => HTMLElement | null
  finalFocus?: () => HTMLElement | null
}

// Reuse the startup toolbar's liquid-glass pass. A separate Card frame
// would have to link synchronously if settings were opened at launch.
const taskOptics = {
  frame: false,
  bendMode: "edge",
  bendCurve: 12,
  bendDepth: 0.7,
  light: 0.18,
  cursorLight: false,
  dispersion: 0,
  frostMix: 1,
  borderColor: "#ffffff",
  borderAlpha: 0.12,
  borderWidth: 1,
} as const

const closeButton =
  "absolute top-4 right-4 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-selected hover:text-foreground"
const closeIcon = (
  <>
    <XIcon className="size-4" aria-hidden />
    <span className="sr-only">关闭</span>
  </>
)

function DialogContent({
  children,
  showCloseButton = true,
  className,
  initialFocus,
  finalFocus,
  ...props
}: ContentProps) {
  const mode = React.useContext(TaskContext)
  const { material } = useAppearance()
  const dark = usePanelDark()
  const pane = React.useMemo(() => {
    const card = surfaceCard(dark)
    return {
      ...card,
      optics: {
        ...card.optics,
        ...taskOptics,
        dark: { ...card.optics.dark, borderAlpha: taskOptics.borderAlpha },
      },
    }
  }, [dark])
  if (!mode) {
    return (
      <PromptContent {...props} showCloseButton={showCloseButton} className={className}>
        {children}
      </PromptContent>
    )
  }
  const body = (
    <>
      {children}
      {showCloseButton && <Sdk.DialogClose className={closeButton}>{closeIcon}</Sdk.DialogClose>}
    </>
  )
  const layout = cn(
    "task-pane flex flex-col gap-4 p-6 text-left outline-none sm:max-w-lg",
    className,
  )
  if (mode === "glass") {
    return (
      <GlassDialogContent
        {...props}
        optics={taskOptics}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        data-slot="dialog-content"
        className={layout}
      >
        {body}
      </GlassDialogContent>
    )
  }
  const preview = mode === "preview" && material === "liquid"
  return (
    <>
      <Sdk.DialogBackdrop data-glass-skip="" className="task-backdrop" />
      <Sdk.DialogContent
        {...props}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        data-slot="dialog-content"
        data-glass-host={preview ? "" : undefined}
        data-glass-skip=""
        className={cn("task-surface h-fit", layout, preview && "overflow-visible")}
      >
        {preview && <GlassLayer {...pane} swell={false} />}
        {body}
      </Sdk.DialogContent>
    </>
  )
}

function PromptContent({ className, children, showCloseButton, ...props }: ContentProps) {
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
            <DialogPrimitive.Close data-slot="dialog-close" className={closeButton}>
              {closeIcon}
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

function DialogTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  const Title = React.useContext(TaskContext) ? Sdk.DialogTitle : DialogPrimitive.Title
  return (
    <Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  const Description = React.useContext(TaskContext)
    ? Sdk.DialogDescription
    : DialogPrimitive.Description
  return (
    <Description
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
