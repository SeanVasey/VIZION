import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StopSlider } from "@/components/ui/StopSlider";

/**
 * The slider's own promises (ADR-0022): the thumb is where the finger is, a
 * release lands on the nearest stop, a tap needs no drag, and a touch the
 * browser takes for scrolling changes nothing.
 *
 * jsdom has no layout, so the track is given a box: 426px wide from x=0. With a
 * 26px thumb that is 400px of travel starting at 13, 100px per stop.
 */
const STOPS = ["Auto", "Low", "Medium", "High", "Max"].map((label) => ({
  id: label.toLowerCase(),
  label,
}));
const xOf = (stop: number) => 13 + stop * 100;

const onCommit = vi.fn();
const onPreview = vi.fn();

function setup(index = 0) {
  render(
    <StopSlider
      label="Depth"
      stops={STOPS}
      index={index}
      note="Costs the most"
      onCommit={onCommit}
      onPreview={onPreview}
    />,
  );
  return screen.getByRole("slider", { name: "Depth" });
}

const at = (x: number, pointerId = 1) => ({
  pointerId,
  clientX: x,
  clientY: 20,
  button: 0,
});
/** The thumb's place along its travel, in percent. */
const thumb = () =>
  100 +
  Number(
    /translateX\(([-\d.]+)%\)/.exec(
      document.querySelector<HTMLElement>("[data-slider-carriage]")!.style.transform,
    )![1],
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 426, 26),
  );
});
afterEach(() => vi.restoreAllMocks());

describe("dragging", () => {
  it("keeps the thumb under the finger between stops", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, at(xOf(0)));
    for (const stop of [0.3, 0.55, 1.2, 2.45]) {
      fireEvent.pointerMove(slider, at(xOf(stop)));
      expect(thumb()).toBeCloseTo(stop * 25, 5);
    }
    // No easing while it is held, or the thumb would trail the finger.
    expect(slider).toHaveAttribute("data-dragging");
  });

  it("picks the thumb up where it was touched, without a jump", () => {
    const slider = setup(2);
    fireEvent.pointerDown(slider, at(xOf(2) + 10));
    fireEvent.pointerMove(slider, at(xOf(2) + 60));
    expect(thumb()).toBeCloseTo(50 + 12.5, 5);
  });

  it("brings the thumb to a drag that starts further along the line", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, at(xOf(3)));
    fireEvent.pointerMove(slider, at(xOf(3) + 5));
    expect(thumb()).toBeCloseTo(76.25, 5);
  });

  it("lands on the nearest stop, commits once, and names stops on the way", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, at(xOf(0)));
    fireEvent.pointerMove(slider, at(xOf(1.6)));
    expect(slider).toHaveAttribute("aria-valuetext", "Medium");
    expect(onPreview).toHaveBeenLastCalledWith(2);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider, at(xOf(1.6)));
    fireEvent.lostPointerCapture(slider, at(xOf(1.6)));
    expect(onCommit.mock.calls).toEqual([[2]]);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    expect(slider).not.toHaveAttribute("data-dragging");
  });

  it("stops at the ends", () => {
    const slider = setup(2);
    fireEvent.pointerDown(slider, at(xOf(2)));
    fireEvent.pointerMove(slider, at(5000));
    expect(thumb()).toBe(100);
    fireEvent.pointerMove(slider, at(-5000));
    expect(thumb()).toBe(0);
  });

  it("puts the thumb back and commits nothing when the browser takes the touch", () => {
    const slider = setup(1);
    fireEvent.pointerDown(slider, at(xOf(1)));
    fireEvent.pointerMove(slider, at(xOf(3)));
    fireEvent.pointerCancel(slider, at(xOf(3)));
    expect(thumb()).toBe(25);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it("leaves a finger moving up or down to the page, and keeps one moving across", () => {
    const slider = setup(1);
    const touch = (x: number, y: number) => ({
      ...at(x),
      clientY: y,
      pointerType: "touch",
    });
    /** True if the browser may still scroll with this touch. */
    const mayScroll = () =>
      slider.dispatchEvent(new Event("touchmove", { bubbles: true, cancelable: true }));

    fireEvent.pointerDown(slider, touch(xOf(1), 20));
    fireEvent.pointerMove(slider, touch(xOf(1) + 8, 50));
    expect(thumb()).toBe(25);
    expect(mayScroll()).toBe(true);
    fireEvent.pointerCancel(slider, touch(xOf(1) + 8, 50));

    fireEvent.pointerDown(slider, touch(xOf(1), 20));
    fireEvent.pointerMove(slider, touch(xOf(1) + 30, 24));
    expect(mayScroll()).toBe(false);
    // Wandering down later does not lose it.
    fireEvent.pointerMove(slider, touch(xOf(2), 200));
    expect(thumb()).toBe(50);
    expect(mayScroll()).toBe(false);
    fireEvent.pointerUp(slider, touch(xOf(2), 200));
    expect(onCommit.mock.calls).toEqual([[2]]);
    expect(mayScroll()).toBe(true);
  });

  it("follows one finger at a time", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, at(xOf(0), 1));
    fireEvent.pointerDown(slider, at(xOf(4), 2));
    fireEvent.pointerMove(slider, at(xOf(4), 2));
    fireEvent.pointerUp(slider, at(xOf(4), 2));
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerMove(slider, at(xOf(1), 1));
    fireEvent.pointerUp(slider, at(xOf(1), 1));
    expect(onCommit.mock.calls).toEqual([[1]]);
  });
});

describe("without dragging", () => {
  it("goes to the stop nearest a tap", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, at(xOf(3) - 20));
    // A finger is never perfectly still.
    fireEvent.pointerMove(slider, at(xOf(3) - 18));
    expect(thumb()).toBe(0);
    fireEvent.pointerUp(slider, at(xOf(3) - 18));
    expect(onCommit.mock.calls).toEqual([[3]]);
  });

  it("commits a tap on the stop already chosen", () => {
    // Choosing it can mean something to the host: the routing slider also
    // turns Auto on.
    const slider = setup(2);
    fireEvent.pointerDown(slider, at(xOf(2)));
    fireEvent.pointerUp(slider, at(xOf(2)));
    expect(onCommit.mock.calls).toEqual([[2]]);
  });

  it("ignores the other mouse buttons", () => {
    const slider = setup(0);
    fireEvent.pointerDown(slider, { ...at(xOf(3)), button: 2 });
    fireEvent.pointerUp(slider, { ...at(xOf(3)), button: 2 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it.each([
    ["ArrowRight", 3],
    ["ArrowUp", 3],
    ["ArrowLeft", 1],
    ["ArrowDown", 1],
    ["Home", 0],
    ["End", 4],
  ])("%s goes to stop %i", (key, stop) => {
    fireEvent.keyDown(setup(2), { key });
    expect(onCommit.mock.calls).toEqual([[stop]]);
  });

  it("does nothing for a key that cannot move it, and leaves other keys alone", () => {
    const slider = setup(4);
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(slider, { key: "Tab" })).toBe(true);
  });
});

describe("what it says", () => {
  it("reads as a slider whose value is the stop's name", () => {
    const slider = setup(3);
    expect(slider).toHaveAttribute("aria-valuemin", "0");
    expect(slider).toHaveAttribute("aria-valuemax", "4");
    expect(slider).toHaveAttribute("aria-valuenow", "3");
    expect(slider).toHaveAttribute("aria-valuetext", "High");
    expect(document.querySelector("[data-slider-note]")).not.toHaveAttribute(
      "data-shown",
    );
  });

  it("states the last stop's cost, to eyes and ears", () => {
    expect(setup(4)).toHaveAttribute("aria-valuetext", "Max. Costs the most");
    expect(document.querySelector("[data-slider-note]")).toHaveAttribute("data-shown");
  });

  it("fills the stops it has passed", () => {
    setup(2);
    const passed = [...document.querySelectorAll("[data-stop]")].map((el) =>
      el.hasAttribute("data-passed"),
    );
    expect(passed).toEqual([true, true, true, false, false]);
  });
});
