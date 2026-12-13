import { useEffect, useId, useRef } from "react";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="runs-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        const dialog = ref.current;
        const val = dialog?.returnValue ?? "";
        if (dialog) dialog.returnValue = "";
        if (val === "confirm") {
          onConfirm();
        } else {
          onCancel();
        }
      }}
    >
      <form method="dialog" className="p-5 flex flex-col gap-5">
        <h1 id={titleId} className="font-display text-xl text-text-hi m-0">
          {title}
        </h1>
        <div className="grid grid-cols-2 gap-3">
          <Button type="submit" value="cancel" variant="surface" autoFocus>
            {cancelLabel}
          </Button>
          <Button type="submit" value="confirm" variant="hazard">
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
