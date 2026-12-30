import { h } from "../../ui/dom";
import { image, type Picture } from "../../ui/icons";

/** Milliseconds between two values at least. Devices have little room for waiting messages. */
const PAUSE_MS = 100;
/** How long after the last value older reports of the device may still arrive. */
const SETTLE_MS = 500;

export interface SliderOptions {
  min: number;
  max: number;
  value: number;
  label: string;
  /** What a value means; shown on the knob. */
  picture(value: number): Picture;
  /** Sends a value. Fulfilled when the device has answered, never rejected. */
  send(value: number): Promise<void>;
  /** The knob is at another value now, whoever moved it. */
  changed(value: number): void;
  /** The finger was lifted. */
  released(value: number): void;
}

export interface Slider {
  element: HTMLElement;
  readonly value: number;
  /** Moves the knob and sends the value, as a finger would. */
  set(value: number): void;
  /** The device reported this value. */
  report(value: number): void;
  /** Sends nothing more until the slider is touched again. */
  halt(): void;
  destroy(): void;
}

/**
 * A horizontal slider that acts while it is moved. Tapping anywhere on it works as well. The
 * range input inside is for keyboards and screen readers; fingers are handled here, because
 * browsers do not agree on what a tap beside the knob does.
 */
export function createSlider(options: SliderOptions): Slider {
  const { min, max, label, picture, send, changed, released } = options;
  let { value } = options;
  /** The finger that moves the knob. */
  let finger: number | undefined;
  /** Next value to send. A newer one replaces it, so nothing piles up. */
  let wanted: number | undefined;
  let sending = false;
  /** Halted: a key that is still held does not count. */
  let halted = false;
  let reported: number | undefined;
  let settling: ReturnType<typeof setTimeout> | undefined;

  const input = h("input", {
    type: "range",
    min: String(min),
    max: String(max),
    "aria-label": label,
  });
  const knob = h("div", { class: "bc-knob" });
  const element = h("div", { class: "bc-slider" }, h("div", { class: "bc-track" }), input, knob);

  let shown = "";
  /** Moves the knob to a value without sending it. */
  function show(next: number): void {
    value = Math.min(max, Math.max(min, Math.round(next)));
    input.value = String(value);
    element.style.setProperty("--share", String((value - min) / (max - min)));
    changed(value);
    const now = picture(value);
    input.setAttribute("aria-valuetext", now.text);
    if (now.src === shown) return;
    shown = now.src;
    knob.replaceChildren(image({ picture: now }));
  }

  /** Moves the knob and queues the value for the device. */
  function want(next: number): void {
    show(next);
    wanted = value;
    reported = undefined;
    clearTimeout(settling);
    settling = undefined;
    sendNext();
  }

  /** Sends the newest value, one at a time and not faster than the device can take them. */
  function sendNext(): void {
    if (sending || wanted === undefined) return;
    const next = wanted;
    wanted = undefined;
    sending = true;
    const pause = new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    void Promise.all([send(next), pause]).then(() => {
      sending = false;
      if (wanted === undefined) settle();
      else sendNext();
    });
  }

  /** From now on the device is right, as soon as its reports have caught up. */
  function settle(): void {
    clearTimeout(settling);
    settling = setTimeout(() => {
      settling = undefined;
      if (idle() && reported !== undefined) show(reported);
    }, SETTLE_MS);
  }

  /** Nobody is moving the knob and nothing is on its way: reports of the device may move it. */
  const idle = () => finger === undefined && !sending && settling === undefined;

  /** The value under a finger. */
  function valueAt({ clientX }: PointerEvent): number {
    const { left, width } = element.getBoundingClientRect();
    const half = knob.offsetWidth / 2;
    return min + ((clientX - left - half) / (width - 2 * half)) * (max - min);
  }

  element.addEventListener("pointerdown", (event) => {
    if (finger !== undefined || event.button !== 0) return;
    finger = event.pointerId;
    element.setPointerCapture(finger);
    element.classList.add("bc-held");
    want(valueAt(event));
  });
  element.addEventListener("pointermove", (event) => {
    if (event.pointerId !== finger) return;
    const before = value;
    show(valueAt(event));
    if (value !== before) want(value);
  });
  const lift = ({ pointerId }: PointerEvent) => {
    if (pointerId !== finger) return;
    letGo();
    // What was moved last is still on its way or already there.
    if (!sending) settle();
    released(value);
  };
  element.addEventListener("pointerup", lift);
  element.addEventListener("pointercancel", lift);
  element.addEventListener("contextmenu", (event) => event.preventDefault());
  input.addEventListener("keydown", (event) => {
    if (!event.repeat) halted = false;
    else if (halted) event.preventDefault();
  });
  input.addEventListener("input", () => want(input.valueAsNumber));
  input.addEventListener("change", () => released(value));

  /** The finger is off the knob. */
  function letGo(): void {
    finger = undefined;
    element.classList.remove("bc-held");
  }

  function halt(): void {
    letGo();
    wanted = undefined;
    halted = true;
  }

  show(value);
  return {
    element,
    get value() {
      return value;
    },
    set: want,
    report(next) {
      reported = next;
      if (idle()) show(next);
    },
    halt,
    destroy() {
      halt();
      clearTimeout(settling);
    },
  };
}
