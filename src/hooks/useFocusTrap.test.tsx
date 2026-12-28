/** @vitest-environment jsdom */
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFocusTrap } from "./useFocusTrap";

function Dialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true, onClose);
  return (
    <div ref={ref} role="dialog">
      <input aria-label="Szukaj" />
    </div>
  );
}

describe("useFocusTrap", () => {
  let opener: HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom nie liczy układu, więc bez tego hak uznaje każde pole za niewidoczne.
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
  });

  afterEach(() => {
    cleanup();
    opener.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("nie zabiera fokusu z pola, gdy rodzic poda nową funkcję zamykania", () => {
    const { rerender } = render(<Dialog onClose={() => {}} />);
    act(() => void vi.advanceTimersByTime(60));
    const input = screen.getByLabelText("Szukaj");
    expect(document.activeElement).toBe(input);

    const onBlur = vi.fn();
    input.addEventListener("blur", onBlur);
    rerender(<Dialog onClose={() => {}} />);
    act(() => void vi.advanceTimersByTime(60));

    expect(onBlur).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });

  it("Escape woła najnowszą funkcję zamykania", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Dialog onClose={first} />);
    rerender(<Dialog onClose={second} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("po zamknięciu oddaje fokus przyciskowi, który otworzył okno", () => {
    const { unmount } = render(<Dialog onClose={() => {}} />);
    act(() => void vi.advanceTimersByTime(60));
    unmount();
    expect(document.activeElement).toBe(opener);
  });
});
