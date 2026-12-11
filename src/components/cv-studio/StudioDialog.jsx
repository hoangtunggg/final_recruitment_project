import { useEffect, useId, useRef } from "react";

/**
 * Native <dialog> opened with showModal(): the page behind is inert, Esc closes, Tab stays inside.
 * Focus returns to the control that opened it; when that control is gone or disabled (an applied suggestion disables
 * its own button) it goes to the apply notice. A dialog opened from another dialog inherits that dialog's opener, and
 * a closing dialog never moves focus while another one is still open. `children` is the body, `footer` the buttons.
 */
const StudioDialog = ({ open, title, onClose, children, footer, testId = "studio-dialog", wide = false }) => {
  const ref = useRef(null);
  const opener = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement;
      opener.current = active?.closest?.("dialog")?.studioOpener ?? active;
      dialog.studioOpener = opener.current;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      if (document.querySelector("dialog[open]")) return; // another dialog took over
      const back = opener.current?.isConnected && !opener.current.disabled ? opener.current : document.querySelector("[data-focus-fallback]");
      back?.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      data-testid={testId}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`m-auto max-h-[90vh] overflow-y-auto rounded-2xl border border-tint-line bg-surface p-6 text-ink shadow-2xl backdrop:bg-black/50 ${wide ? "w-[min(680px,calc(100%-32px))]" : "w-[min(520px,calc(100%-32px))]"}`}
    >
      {open && (
        <>
          <h2 id={titleId} className="mb-3 text-xl font-bold">
            {title}
          </h2>
          <div className="space-y-4">{children}</div>
          {footer && <div className="mt-6 flex flex-wrap justify-end gap-3">{footer}</div>}
        </>
      )}
    </dialog>
  );
};

export default StudioDialog;
