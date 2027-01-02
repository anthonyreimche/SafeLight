// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A small arrow button: the previous or the next of something.

export function ChevronButton({
  direction,
  label,
  disabled = false,
  onClick,
}: {
  direction: "left" | "right";
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-surface-3 hover:text-text-primary disabled:pointer-events-none disabled:opacity-35"
    >
      <svg viewBox="0 0 12 12" aria-hidden="true" className="h-3 w-3 fill-none stroke-current stroke-[1.25]" strokeLinecap="round" strokeLinejoin="round">
        <path d={direction === "left" ? "M7.5 2L3.5 6l4 4" : "M4.5 2l4 4-4 4"} />
      </svg>
    </button>
  );
}
