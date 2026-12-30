// Driving by hand while there is a chain: the motor control of level 0 in the bar around the
// stop button, and the sounds of the same device.

import type { Device, ImmediateAction, Manifest } from "../../core";
import type { RuntimeEvents } from "../../runtime";
import { h, replay } from "../../ui/dom";
import { distinguish, image, type Numbered } from "../../ui/icons";
import { CONTROLS, type Control } from "../level0/controls";
import type { LevelContext, Perform } from "../level";
import { createTakeover } from "../takeover";

/** More sounds do not fit beside the button. The shelf has all of them. */
const MAX_SOUNDS = 3;

/** The controls for driving by hand in the bar. */
export interface Drive {
  element: HTMLElement;
  /** Sends nothing more until something is touched again. */
  halt(): void;
  destroy(): void;
}

/** One motor with its controls. */
interface Motor {
  role: string;
  picture: Numbered;
  control: Control;
  sounds: Control | undefined;
}

/**
 * Undefined if there is no motor. `taken`: a hand has taken over this motor. `sending`: called
 * right before an action is sent; what it returns is called if the action did not work.
 */
export function createDrive(
  context: LevelContext,
  taken: (role: string) => void,
  sending: (action: ImmediateAction) => () => void,
): Drive | undefined {
  const { runtime, manifest, icons, say } = context;
  const pictures = distinguish(manifest.devices.map((device) => icons.device(device)));
  const takeover = createTakeover(runtime);

  const performFor =
    (role: string): Perform =>
    async (action) => {
      taken(role);
      try {
        await takeover.perform(action, () => sending(action));
      } catch {
        replay(element, "bc-shake");
      }
    };

  // A horn goes along with a running program, a hand on the motor does not.
  const playSound: Perform = async (action) => {
    const undo = sending(action);
    try {
      await runtime.perform(action);
    } catch {
      undo();
      replay(element, "bc-shake");
    }
  };

  const motors = motorsOf(manifest, pictures).flatMap(({ device, picture }): Motor[] => {
    const { role } = device;
    const common = { name: picture.picture.text, icons, say };
    const perform = performFor(role);
    const control = CONTROLS.motor({ ...common, device, perform, sliderOnly: true });
    const sounds = CONTROLS.sound({ ...common, device: withFewSounds(device), perform: playSound });
    return control ? [{ role, picture, control, sounds }] : [];
  });
  const [first] = motors;
  const element = h("div", { class: "bc-drive" });
  if (!first) {
    takeover.destroy();
    return undefined;
  }

  // With several motors the picture of the device says which one, and goes on to the next.
  let current = first;
  const which = h("button", { type: "button", class: "bc-tile bc-which" });
  which.addEventListener("click", () => {
    current.control.halt?.();
    show(motors[(motors.indexOf(current) + 1) % motors.length] ?? first);
    replay(which, "bc-tapped");
    say(current.picture.picture.text);
  });

  /** Puts the controls of this motor into the bar. */
  function show(motor: Motor): void {
    current = motor;
    which.replaceChildren(image(motor.picture));
    which.setAttribute("aria-label", motor.picture.picture.text);
    element.replaceChildren(
      ...(motors.length > 1 ? [which] : []),
      ...(motor.sounds ? [motor.sounds.element] : []),
      motor.control.element,
    );
    element.dataset.role = motor.role;
    update();
  }

  /** Shows whether the motor can be reached and brings the controls up to date. */
  function update(): void {
    const online = runtime.isOnline(current.role);
    element.classList.toggle("bc-away", !online);
    current.control.element.inert = !online;
    if (current.sounds) current.sounds.element.inert = !online;
    for (const { role, control } of motors) {
      if (!runtime.isOnline(role)) control.halt?.();
      control.update?.(runtime.values(role));
    }
  }

  /** Lets go of all motors: nothing more is sent until a control is touched again. */
  const halt = () => {
    for (const { control } of motors) control.halt?.();
  };
  const onState = (state: RuntimeEvents["state"]) => {
    update();
    if (takeover.active) return;
    motors.find(({ role }) => role === state.dev)?.control.event?.(state);
  };
  const ends = [
    runtime.on("manifest", update),
    runtime.on("state", onState),
    runtime.on("stop", halt),
  ];
  show(first);
  return {
    element,
    halt,
    destroy() {
      for (const end of ends) end();
      takeover.destroy();
      for (const { control } of motors) control.destroy?.();
    },
  };
}

/** The device with only as many sounds as fit into the bar. */
function withFewSounds(device: Device): Device {
  const { sound } = device.caps;
  if (!sound) return device;
  const sounds = sound.sounds.slice(0, MAX_SOUNDS) as typeof sound.sounds;
  return { ...device, caps: { ...device.caps, sound: { ...sound, sounds } } };
}

/** The devices with a motor, each with its picture. */
function motorsOf({ devices }: Manifest, pictures: readonly Numbered[]) {
  return devices.flatMap((device, index) =>
    device.caps.motor ? [{ device, picture: pictures[index] as Numbered }] : [],
  );
}
