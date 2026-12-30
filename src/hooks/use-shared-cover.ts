import { useLayoutEffect, useRef, type RefObject } from "react";
import { animate } from "motion/react";
import { duration, ease } from "@/lib/motion";
import { useAppearance } from "./use-motion-mode";

function visible(frame: HTMLElement, viewport: Element) {
  const rect = frame.getBoundingClientRect();
  const bounds = viewport.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom;
}

// The moving image is always laid out at the poster's width. Carry each
// corner as a fraction of the unscaled width so the transformed bitmap
// matches the source (including a list thumbnail or an interrupted flight).
function capture(frame: HTMLElement) {
  const rect = frame.getBoundingClientRect();
  const style = getComputedStyle(frame);
  const radius = parseFloat(style.borderTopLeftRadius) / parseFloat(style.width);
  return { rect, radius };
}

/** Keep Motion entirely outside TanStack's translated rows and Radix's focus trap.
 * A single transient bitmap travels between the two measured frames. */
export function useSharedCover(
  poster: RefObject<HTMLElement | null>,
  id: number,
  open: boolean,
  enabled: boolean,
) {
  const { reduced } = useAppearance();
  const flight = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => flight.current?.(), []);
  useLayoutEffect(() => {
    const previous = document.querySelector<HTMLElement>("[data-cover-flight]");
    const interrupted = previous && capture(previous);
    flight.current?.();
    if (!enabled || reduced) return;
    const origin = document.querySelector<HTMLElement>(
      `[data-movie-id="${id}"] [data-transition-cover]`,
    );
    const target = poster.current;
    const sheet = target?.closest<HTMLElement>('[data-slot="sheet-content"]');
    const viewport = origin?.closest(".collection-scroll");
    const image = origin?.querySelector<HTMLImageElement>('img[data-cover-state="ready"]');
    if (
      !target ||
      !origin ||
      !image?.naturalWidth ||
      !sheet ||
      !viewport ||
      !visible(origin, viewport) ||
      !visible(target, sheet)
    )
      return;
    const from = capture(origin);
    const to = capture(target);
    // Account for the sheet's current CSS entrance/exit translation. Always
    // land on its resting position, including on very fast open/close.
    const transform = getComputedStyle(sheet).transform;
    if (open && transform !== "none") to.rect.x -= new DOMMatrixReadOnly(transform).m41;
    const start = interrupted ?? (open ? from : to);
    const end = open ? to : from;
    const ghost = image.cloneNode(false) as HTMLImageElement;
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.coverFlight = "";
    ghost.className = "cover-flight";
    ghost.style.width = to.rect.width + "px";
    ghost.style.height = to.rect.height + "px";
    ghost.loading = "eager";
    document.body.append(ghost);
    // The wall stays visible through the sheet's scrim. The travelling copy
    // replaces only the detail poster, never the thumbnail underneath it.
    target.dataset.flying = "";
    const place = (r: DOMRect) =>
      `translate3d(${r.left}px,${r.top}px,0) scale(${r.width / to.rect.width},${r.height / to.rect.height})`;
    const animation = animate(
      ghost,
      {
        transform: [place(start.rect), place(end.rect)],
        borderRadius: [start.radius * to.rect.width, end.radius * to.rect.width],
      },
      {
        duration: open ? duration.shared : duration.close,
        ease,
      },
    );
    const finish = () => {
      if (flight.current !== finish) return;
      flight.current = null;
      animation.cancel();
      ghost.remove();
      delete target.dataset.flying;
      window.removeEventListener("resize", finish);
      sheet.removeEventListener("scroll", finish, true);
    };
    flight.current = finish;
    window.addEventListener("resize", finish);
    sheet.addEventListener("scroll", finish, true);
    void animation.then(finish);
  }, [enabled, id, open, poster, reduced]);
}
