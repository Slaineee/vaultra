import { useCallback, useLayoutEffect, useRef } from "react";

/** Many controlled dialogs open from a transient menu instead of a Radix
 * DialogTrigger. Capture the durable control before the portal takes focus. */
export function useReturnFocus(open: boolean | undefined) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    const id = active?.closest('[role="menu"]')?.getAttribute("aria-labelledby");
    const trigger = (id && document.getElementById(id)) || active;
    opener.current = trigger instanceof HTMLElement && trigger !== document.body ? trigger : null;
  }, [open]);

  return useCallback((event: Event) => {
    const previous = opener.current;
    opener.current = null;
    if (!previous?.isConnected || previous.closest("[inert]")) return;
    // A completed removal can disable its own trigger (for example the
    // last saved preset). Stay in the parent dialog's keyboard sequence.
    const parent = previous.closest<HTMLElement>('[role="dialog"][data-state="open"]');
    const destination = previous.matches(":disabled")
      ? (parent?.querySelector<HTMLElement>(
          'input:not(:disabled, [type="hidden"]), textarea:not(:disabled)',
        ) ?? parent)
      : previous;
    if (!destination) return;
    // A child dialog may close into the detail sheet. Never steal focus from
    // an unrelated confirmation that opened as part of the same action.
    const dialogs = document.querySelectorAll('[role="dialog"][data-state="open"]');
    const top = dialogs[dialogs.length - 1];
    if (top && !top.contains(destination)) return;
    event.preventDefault();
    destination.focus({ preventScroll: true });
  }, []);
}
