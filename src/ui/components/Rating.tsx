// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";

interface RatingProps {
  value: number;
  onChange?: (rating: number) => void;
  size?: "sm" | "md";
}

export function Rating({ value, onChange, size = "sm" }: RatingProps) {
  const starSize = size === "sm" ? "text-xs" : "text-sm";
  const t = useT();
  const label = t("rating.label", { value });

  // Display-only stars are plain text, not disabled buttons: a disabled button
  // swallows the click, and the tile beneath should still select.
  if (!onChange) {
    return (
      <div className="flex gap-0.5" role="img" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => (
          <span
            key={star}
            className={`flex h-5 w-5 items-center justify-center ${starSize} ${
              star <= value ? "text-rating" : "text-text-muted"
            }`}
          >
            {star <= value ? "★" : "☆"}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="flex gap-0.5" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          onClick={(e) => {
            e.stopPropagation();
            onChange(value === star ? 0 : star);
          }}
          aria-label={t("rating.star", { count: star })}
          aria-pressed={star <= value}
          className={`flex h-5 w-5 items-center justify-center transition-colors ${starSize} ${
            star <= value ? "text-rating" : "text-text-muted"
          } cursor-pointer hover:text-rating`}
        >
          <span aria-hidden="true">{star <= value ? "★" : "☆"}</span>
        </button>
      ))}
    </div>
  );
}
