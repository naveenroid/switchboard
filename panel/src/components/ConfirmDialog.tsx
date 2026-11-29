"use client";

import { useEffect, useRef } from "react";

type Props = {
  open: boolean;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ open, title, children, confirmLabel, danger, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(460px,calc(100vw-32px))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/40"
    >
      <div className="p-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-soft">{children}</div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line bg-canvas px-6 py-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium hover:bg-canvas"
        >
          Cancel
        </button>
        <button
          type="button"
          autoFocus
          onClick={onConfirm}
          className={[
            "rounded-lg px-4 py-2 text-sm font-semibold text-white",
            danger ? "bg-danger hover:bg-danger/90" : "bg-ink hover:bg-ink/90",
          ].join(" ")}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
