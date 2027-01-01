// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The welcome screen as an extension sees it: where the cards are and what the
// pointer does, without reaching into core's markup.

/** A card on the welcome screen, in the background layer's layout pixels. */
export interface WelcomeCard {
  /** The same for as long as the project is listed. */
  id: string;
  /** "empty" is the plate behind "No recent projects". */
  kind: "project" | "empty";
  x: number;
  y: number;
  width: number;
  height: number;
  /** Of its corners. */
  radius: number;
  /** The project's cover, or null. Good for as long as the card is listed. */
  coverUrl: string | null;
}

export interface WelcomePointer {
  /** "tap" is a click that landed on no card and no control. */
  type: "move" | "down" | "up" | "leave" | "tap";
  x: number;
  y: number;
  /** The card under the pointer, or null. */
  cardId: string | null;
  /** Whether the main button is held. */
  pressed: boolean;
  /** Takes the press under way: the click that ends it opens no card and is no tap. */
  claim(): void;
}

/** One object for as long as the welcome screen shows. Read its fields when you draw. */
export interface WelcomeStage {
  readonly width: number;
  readonly height: number;
  /** How far down the header reaches; 0 on a screen without one. */
  readonly headerHeight: number;
  /** Device pixels to a layout pixel: the display's scale times the Interface scale. */
  readonly pixelRatio: number;
  /** The cards at least partly in view, in the order they are listed. Any size and
   *  place: don't count on rows. Empty until the list is read. */
  readonly cards: readonly WelcomeCard[];
  /** After the list, the scroll position, the size or a scale changed. Returns the unsubscribe. */
  onChange(listener: () => void): () => void;
  onPointer(listener: (event: WelcomePointer) => void): () => void;
}
