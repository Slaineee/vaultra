// Radix unmounts closed popups. UI SDK can retain a hidden list to
// resolve option labels. Only an open layer owns application shortcuts.
export const openDialog =
  ':is([role="dialog"], [role="alertdialog"]):is([data-state="open"], [data-open])';

export function isOverlayOpen() {
  return !!document.querySelector(
    `${openDialog}, :is([role="menu"], [role="listbox"]):is([data-state="open"], [data-open])`,
  );
}
