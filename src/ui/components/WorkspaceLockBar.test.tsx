import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useWorkspaceLock } from "@/workspace/apply";
import { WorkspaceLockBar } from "./WorkspaceLockBar";

const entry = { version: "1.4.0", repo: "acme/film", sha256: "a".repeat(64), from: "release" as const, name: "Film Look", kind: "pixels" as const };

afterEach(() => {
  cleanup();
  useWorkspaceLock.setState({ ask: null, live: null });
});

describe("WorkspaceLockBar", () => {
  it("says what would change and what can't, and answers Use these or Keep mine", () => {
    const answer = vi.fn();
    useWorkspaceLock.setState({
      ask: {
        name: "Wedding",
        swaps: [
          { id: "acme.film", entry, installed: "2.1.0" },
          { id: "acme.grain", entry: { ...entry, name: "Grain", version: "0.9.2" }, installed: null },
        ],
        refusals: [{ id: "acme.blur", text: "Lens Blur 3.0.0: Needs Safelight 3.3.0 or newer." }],
        answer,
      },
    });
    render(<WorkspaceLockBar />);
    expect(screen.getByText(/“Wedding” was made with other extension versions/).textContent).toBe(
      "“Wedding” was made with other extension versions: Film Look 1.4.0 (you have 2.1.0), Grain 0.9.2 (not installed).",
    );
    expect(screen.getByText(/Needs Safelight 3\.3\.0/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use these" }).getAttribute("title")).toMatch(/come back when you leave it/);
    fireEvent.click(screen.getByRole("button", { name: "Use these" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(answer.mock.calls).toEqual([[true], [false]]);
  });

  it("offers Put mine back only while a history checkout's versions are in use", () => {
    useWorkspaceLock.setState({ live: { key: "user.a", name: "Wedding", swaps: { "acme.film": "acme.film@1.4.0" } } });
    const { rerender } = render(<WorkspaceLockBar />);
    expect(screen.queryByRole("button", { name: "Put mine back" })).toBeNull();
    useWorkspaceLock.setState({ live: { key: "checkout:abc", name: "a1b2c3", swaps: { "acme.film": "acme.film@1.4.0" } } });
    rerender(<WorkspaceLockBar />);
    expect(screen.getByRole("button", { name: "Put mine back" })).toBeTruthy();
  });
});
