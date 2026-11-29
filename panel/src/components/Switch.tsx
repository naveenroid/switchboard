"use client";

type Props = {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  busy?: boolean;
};

/** A large, labelled on/off switch. Keyboard: Space/Enter toggles (native button). */
export function Switch({ checked, onChange, label, disabled, busy }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || busy}
      onClick={() => onChange(!checked)}
      className={[
        "group relative inline-flex h-9 w-[74px] shrink-0 items-center rounded-full border transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        "disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "border-on bg-on" : "border-line-strong bg-off",
      ].join(" ")}
    >
      <span
        className={[
          "absolute text-[13px] font-semibold tracking-wide transition-opacity",
          checked ? "left-3 text-white" : "right-3 text-muted",
        ].join(" ")}
      >
        {checked ? "ON" : "OFF"}
      </span>
      <span
        aria-hidden
        className={[
          "absolute top-[3px] h-7 w-7 rounded-full bg-white shadow-sm ring-1 ring-black/10 transition-transform",
          checked ? "translate-x-[41px]" : "translate-x-[3px]",
          busy ? "animate-pulse" : "",
        ].join(" ")}
      />
    </button>
  );
}
