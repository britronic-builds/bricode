// Generated from spec/ by tools/generate.mjs. Do not edit.
/**
 * Technical name: role, colour, position, button, sound, action, event, value or parameter.
 */
export type Id = string;
/**
 * Free text shown to or typed by a person who can read.
 */
export type Label = string;
export type Trigger = OnStart | OnColor | OnNear | OnFar | OnButton | OnEvent | OnTimer | OnMessage;
/**
 * Symbol or seconds in tenths.
 */
export type FixedDuration = "short" | "medium" | "long" | number;
export type Step =
  | MotorRun
  | MotorStop
  | LightSet
  | RgbSet
  | SoundPlay
  | PositionSet
  | Act
  | StopAll
  | Wait
  | WaitUntil
  | Repeat
  | If
  | VarSet
  | VarChange
  | Send;
/**
 * Symbol or percent, negative is backwards.
 */
export type Speed = "slow" | "medium" | "fast" | number | Expression;
export type Expression = ExprValue | ExprVariable | ExprState | ExprNot | ExprBinary;
/**
 * 1 if a sensor is in this state now, else 0.
 */
export type ExprState = IsColor | IsNear | IsFar;
export type Number = number | Expression;
/**
 * Symbol or percent.
 */
export type Brightness = "off" | "dim" | "bright" | number | Expression;
/**
 * Name from the manifest or a number in the range of the device.
 */
export type Position = Id | number | Expression;
/**
 * Value of a parameter; the manifest says which kind.
 */
export type Arg = Id | number | Expression;
export type Duration = FixedDuration | Expression;
/**
 * Something `wait.until` can wait for.
 */
export type Condition = OnColor | OnNear | OnFar | OnButton | OnEvent | OnMessage;
export type Count = "forever" | number | Expression;
export type Steps = Step[];
/**
 * Steps that act on a device at once.
 */
export type Action =
  MotorRun | MotorStop | LightSet | RgbSet | SoundPlay | PositionSet | Act | StopAll;
/**
 * Action executed outside a program (`do` in the runtime API): symbols and numbers only, no expressions.
 */
export type ImmediateAction =
  | DoMotorRun
  | DoMotorStop
  | DoLightSet
  | DoRgbSet
  | DoSoundPlay
  | DoPositionSet
  | DoAct
  | DoStopAll;
/**
 * Name of a picture in the project's icon set or the base set.
 */
export type ManifestIcon = string;
/**
 * Seconds a command stays at least before the next one of the same rule for the same property replaces it. 0: no minimum. Default: 0.5.
 */
export type ManifestHold = number;
/**
 * Parameter of a custom action; always one of the kinds the editor already has a picker for.
 */
export type ManifestParam =
  | ManifestParamSpeed
  | ManifestParamTime
  | ManifestParamColor
  | ManifestParamPosition
  | ManifestParamCount;
export type MsgFromDevice =
  | MsgHello
  | MsgManifest
  | MsgState
  | MsgRun
  | MsgPrograms
  | MsgProgram
  | MsgSettings
  | MsgOk
  | MsgError;
/**
 * Chosen by the editor, repeated in the answer.
 */
export type MsgRequestId = number;
export type MsgProgramId = string;
/**
 * Indices from the rule's `do` to the step; inside `if` the branch comes first: 0 = then, 1 = else.
 *
 * @minItems 1
 */
export type MsgPath = number[];
/**
 * Running rules in program order with the step each one is at.
 *
 * Items: One running rule.
 */
export type MsgActiveRules = {
  rule: number;
  path: MsgPath;
}[];
/**
 * Per device its latest failed action, until an action on it succeeds or a program starts.
 *
 * Items: One failed action; without rule and path if it came from stopping.
 */
export type MsgFailedActions = {
  dev: Id;
  rule?: number;
  path?: MsgPath;
}[];
export type MsgErrorCode =
  | "bad-json"
  | "bad-message"
  | "bad-version"
  | "bad-field"
  | "too-large"
  | "too-many-rules"
  | "too-many-steps"
  | "too-many-variables"
  | "too-deep"
  | "unknown-op"
  | "unknown-trigger"
  | "unknown-role"
  | "ambiguous-role"
  | "missing-capability"
  | "unknown-value"
  | "out-of-range"
  | "duplicate-name"
  | "unsupported-level"
  | "busy"
  | "not-found"
  | "storage-full"
  | "failed"
  | string;
export type MsgFromEditor =
  | MsgDo
  | MsgStop
  | MsgProgramPut
  | MsgProgramGet
  | MsgProgramDelete
  | MsgProgramList
  | MsgProgramRun
  | MsgProgramStop
  | MsgSettingsGet
  | MsgSettingsSet;
/**
 * Execute one action now: the fields of the step plus `t`.
 */
export type MsgDo = {
  t: "do";
  id?: MsgRequestId;
} & ImmediateAction;
/**
 * Start a stored program or, with `data`, one that is not stored.
 */
export type MsgProgramRun = {
  t: "program.run";
  id?: MsgRequestId;
  program?: MsgProgramId;
  data?: BricodeProgram;
} & MsgProgramRun1;
export type MsgProgramRun1 =
  | {
      program: MsgProgramId;
    }
  | {
      data: BricodeProgram;
    };
/**
 * One message between editor and device. See docs/runtime-api.md. Unknown extra fields are allowed and ignored.
 */
export type BricodeRuntimeAPIMessage = MsgFromDevice | MsgFromEditor | MsgCustom;

export interface Contracts {
  id?: Id;
  label?: Label;
  rule?: Rule;
  trigger?: Trigger;
  condition?: Condition;
  steps?: Steps;
  step?: Step;
  action?: Action;
  immediateAction?: ImmediateAction;
  onStart?: OnStart;
  onColor?: OnColor;
  onNear?: OnNear;
  onFar?: OnFar;
  onButton?: OnButton;
  onEvent?: OnEvent;
  onTimer?: OnTimer;
  onMessage?: OnMessage;
  motorRun?: MotorRun;
  motorStop?: MotorStop;
  lightSet?: LightSet;
  rgbSet?: RgbSet;
  soundPlay?: SoundPlay;
  positionSet?: PositionSet;
  act?: Act;
  stopAll?: StopAll;
  wait?: Wait;
  waitUntil?: WaitUntil;
  repeat?: Repeat;
  if?: If;
  varSet?: VarSet;
  varChange?: VarChange;
  send?: Send;
  speed?: Speed;
  fixedDuration?: FixedDuration;
  duration?: Duration;
  brightness?: Brightness;
  position?: Position;
  count?: Count;
  arg?: Arg;
  number?: Number;
  expression?: Expression;
  exprValue?: ExprValue;
  exprVariable?: ExprVariable;
  exprState?: ExprState;
  isColor?: IsColor;
  isNear?: IsNear;
  isFar?: IsFar;
  exprNot?: ExprNot;
  exprBinary?: ExprBinary;
  "program-root"?: BricodeProgram;
  "manifest-icon"?: ManifestIcon;
  "manifest-device"?: ManifestDevice;
  "manifest-speeds"?: ManifestSpeeds;
  "manifest-motor"?: ManifestMotor;
  "manifest-light"?: ManifestLight;
  "manifest-rgb"?: ManifestRgb;
  "manifest-sound"?: ManifestSound;
  "manifest-position"?: ManifestPosition;
  "manifest-colorSensor"?: ManifestColorSensor;
  "manifest-distanceSensor"?: ManifestDistanceSensor;
  "manifest-value"?: ManifestValue;
  "manifest-buttons"?: ManifestButtons;
  "manifest-custom"?: ManifestCustom;
  "manifest-param"?: ManifestParam;
  "manifest-paramSpeed"?: ManifestParamSpeed;
  "manifest-paramTime"?: ManifestParamTime;
  "manifest-paramColor"?: ManifestParamColor;
  "manifest-paramPosition"?: ManifestParamPosition;
  "manifest-paramCount"?: ManifestParamCount;
  "manifest-hold"?: ManifestHold;
  "manifest-root"?: BricodeDeviceManifest;
  "msg-fromDevice"?: MsgFromDevice;
  "msg-fromEditor"?: MsgFromEditor;
  "msg-custom"?: MsgCustom;
  "msg-hello"?: MsgHello;
  "msg-manifest"?: MsgManifest;
  "msg-state"?: MsgState;
  "msg-run"?: MsgRun;
  "msg-programs"?: MsgPrograms;
  "msg-program"?: MsgProgram;
  "msg-settings"?: MsgSettings;
  "msg-ok"?: MsgOk;
  "msg-error"?: MsgError;
  "msg-do"?: MsgDo;
  "msg-stop"?: MsgStop;
  "msg-program.put"?: MsgProgramPut;
  "msg-program.get"?: MsgProgramGet;
  "msg-program.delete"?: MsgProgramDelete;
  "msg-program.list"?: MsgProgramList;
  "msg-program.run"?: MsgProgramRun;
  "msg-program.stop"?: MsgProgramStop;
  "msg-settings.get"?: MsgSettingsGet;
  "msg-settings.set"?: MsgSettingsSet;
  "msg-requestId"?: MsgRequestId;
  "msg-programId"?: MsgProgramId;
  "msg-path"?: MsgPath;
  "msg-location"?: MsgLocation;
  "msg-activeRules"?: MsgActiveRules;
  "msg-failedActions"?: MsgFailedActions;
  "msg-errorCode"?: MsgErrorCode;
  "msg-settingsData"?: MsgSettingsData;
  "api-root"?: BricodeRuntimeAPIMessage;
}
/**
 * One trigger and the steps it starts.
 */
export interface Rule {
  when: Trigger;
  /**
   * What happens if the trigger fires while the rule is running. Default: restart.
   */
  mode?: "restart" | "ignore" | "queue";
  do: Steps;
}
/**
 * The program starts.
 */
export interface OnStart {
  type: "start";
}
/**
 * A sensor starts to see a colour.
 */
export interface OnColor {
  type: "color";
  dev?: Id;
  color: Id;
}
/**
 * Something came near.
 */
export interface OnNear {
  type: "near";
  dev?: Id;
}
/**
 * Something went away.
 */
export interface OnFar {
  type: "far";
  dev?: Id;
}
/**
 * A button was pressed.
 */
export interface OnButton {
  type: "button";
  dev?: Id;
  button: Id;
}
/**
 * A custom event from the manifest.
 */
export interface OnEvent {
  type: "event";
  dev?: Id;
  name: Id;
}
/**
 * Again and again, first after one interval.
 */
export interface OnTimer {
  type: "timer";
  every: FixedDuration;
}
/**
 * A `send` step sent this message.
 */
export interface OnMessage {
  type: "message";
  name: Label;
}
/**
 * Turn a motor on. `rev` flips the sign of `speed`.
 */
export interface MotorRun {
  op: "motor.run";
  dev?: Id;
  speed: Speed;
  dir?: "fwd" | "rev";
}
/**
 * Current reading of a device.
 */
export interface ExprValue {
  val: Id;
  dev?: Id;
}
/**
 * Current value of a variable.
 */
export interface ExprVariable {
  var: Label;
}
/**
 * The sensor sees this colour.
 */
export interface IsColor {
  is: "color";
  dev?: Id;
  color: Id;
}
/**
 * Something is near.
 */
export interface IsNear {
  is: "near";
  dev?: Id;
}
/**
 * Nothing is near.
 */
export interface IsFar {
  is: "far";
  dev?: Id;
}
/**
 * 1 if `a` is 0, else 0.
 */
export interface ExprNot {
  fn: "not";
  a: Number;
}
/**
 * Arithmetic, comparison (1 or 0) or logic (1 or 0).
 */
export interface ExprBinary {
  fn: "add" | "sub" | "mul" | "div" | "eq" | "ne" | "lt" | "le" | "gt" | "ge" | "and" | "or";
  a: Number;
  b: Number;
}
/**
 * Turn a motor off.
 */
export interface MotorStop {
  op: "motor.stop";
  dev?: Id;
}
/**
 * Set the brightness of a light.
 */
export interface LightSet {
  op: "light.set";
  dev?: Id;
  level: Brightness;
}
/**
 * Set the colour of a light.
 */
export interface RgbSet {
  op: "rgb.set";
  dev?: Id;
  color: Id;
}
/**
 * Start a sound; does not wait for its end.
 */
export interface SoundPlay {
  op: "sound.play";
  dev?: Id;
  sound: Id;
}
/**
 * Move an actuator to a position; does not wait for arrival.
 */
export interface PositionSet {
  op: "position.set";
  dev?: Id;
  pos: Position;
}
/**
 * Run a custom action described in the manifest.
 */
export interface Act {
  op: "act";
  dev?: Id;
  name: Id;
  /**
   * One value per parameter of the action.
   */
  args?: {
    [k: string]: Arg | undefined;
  };
}
/**
 * Same as the stop button: ends the program, actuators go to their safe state.
 */
export interface StopAll {
  op: "stop.all";
}
/**
 * Wait for a while.
 */
export interface Wait {
  op: "wait";
  time: Duration;
}
/**
 * Wait until something happens.
 */
export interface WaitUntil {
  op: "wait.until";
  until: Condition;
}
/**
 * Run the inner steps several times.
 */
export interface Repeat {
  op: "repeat";
  count: Count;
  do: Steps;
}
/**
 * Run one of two branches.
 */
export interface If {
  op: "if";
  cond: Number;
  then: Steps;
  else?: Steps;
}
/**
 * Set a variable.
 */
export interface VarSet {
  op: "var.set";
  name: Label;
  value: Number;
}
/**
 * Add to a variable.
 */
export interface VarChange {
  op: "var.change";
  name: Label;
  value: Number;
}
/**
 * Trigger all `message` rules of that name.
 */
export interface Send {
  op: "send";
  name: Label;
}
/**
 * Turn a motor on. `rev` flips the sign of `speed`.
 */
export interface DoMotorRun {
  op: "motor.run";
  dev?: Id;
  speed: "slow" | "medium" | "fast" | number;
  dir?: "fwd" | "rev";
}
/**
 * Turn a motor off.
 */
export interface DoMotorStop {
  op: "motor.stop";
  dev?: Id;
}
/**
 * Set the brightness of a light.
 */
export interface DoLightSet {
  op: "light.set";
  dev?: Id;
  level: "off" | "dim" | "bright" | number;
}
/**
 * Set the colour of a light.
 */
export interface DoRgbSet {
  op: "rgb.set";
  dev?: Id;
  color: Id;
}
/**
 * Start a sound; does not wait for its end.
 */
export interface DoSoundPlay {
  op: "sound.play";
  dev?: Id;
  sound: Id;
}
/**
 * Move an actuator to a position; does not wait for arrival.
 */
export interface DoPositionSet {
  op: "position.set";
  dev?: Id;
  pos: Id | number;
}
/**
 * Run a custom action described in the manifest.
 */
export interface DoAct {
  op: "act";
  dev?: Id;
  name: Id;
  /**
   * One value per parameter of the action.
   */
  args?: {
    [k: string]: string | number | undefined;
  };
}
/**
 * Same as the stop button: ends the program, actuators go to their safe state.
 */
export interface DoStopAll {
  op: "stop.all";
}
/**
 * A program: rules with a trigger and steps. See docs/program-format.md. Unknown extra fields are allowed and ignored.
 */
export interface BricodeProgram {
  /**
   * Major version of the format.
   */
  v: 1;
  /**
   * Display name, optional.
   */
  name?: string;
  /**
   * Lowest level that can edit the whole program. Written by the editor, ignored by the engine.
   */
  level?: number;
  /**
   * @maxItems 16
   */
  rules: Rule[];
}
/**
 * One device.
 */
export interface ManifestDevice {
  role: Id;
  name?: Label;
  icon?: ManifestIcon;
  /**
   * Whether the device can be reached now. Default: true.
   */
  online?: boolean;
  /**
   * Capabilities. At least one; unknown ones are ignored.
   */
  caps: {
    motor?: ManifestMotor;
    light?: ManifestLight;
    rgb?: ManifestRgb;
    sound?: ManifestSound;
    position?: ManifestPosition;
    "color-sensor"?: ManifestColorSensor;
    "distance-sensor"?: ManifestDistanceSensor;
    buttons?: ManifestButtons;
    custom?: ManifestCustom;
  };
}
/**
 * Something that turns or drives.
 */
export interface ManifestMotor {
  /**
   * Whether it can run backwards. Default: false.
   */
  reverse?: boolean;
  speeds?: ManifestSpeeds;
  /**
   * Upper limit in percent, higher speeds are reduced to it. Default: 100.
   */
  max?: number;
  hold?: ManifestHold;
}
/**
 * Percent per symbol. Default: 30, 60, 90.
 */
export interface ManifestSpeeds {
  slow?: number;
  medium?: number;
  fast?: number;
}
/**
 * A light with one colour.
 */
export interface ManifestLight {
  /**
   * Percent per symbol. Default: 0, 30, 100.
   */
  levels?: {
    off?: number;
    dim?: number;
    bright?: number;
  };
  hold?: ManifestHold;
}
/**
 * A light with several colours.
 */
export interface ManifestRgb {
  /**
   * @minItems 1
   */
  colors: Id[];
  hold?: ManifestHold;
}
/**
 * Plays sounds.
 */
export interface ManifestSound {
  /**
   * @minItems 1
   *
   * Items: One sound.
   */
  sounds: {
    name: Id;
    icon?: ManifestIcon;
  }[];
  hold?: ManifestHold;
}
/**
 * Moves to a position.
 */
export interface ManifestPosition {
  /**
   * Position name to value; each value lies between `min` and `max`.
   */
  positions: {
    [k: string]: number | undefined;
  };
  min: number;
  max: number;
  /**
   * Position to take on stop. Without it the actuator stays where it is.
   */
  safe?: Id;
  hold?: ManifestHold;
}
/**
 * Recognises colours.
 */
export interface ManifestColorSensor {
  /**
   * @minItems 1
   */
  colors: Id[];
}
/**
 * Measures a distance.
 */
export interface ManifestDistanceSensor {
  /**
   * Readings by name; `distance` is required.
   */
  values: {
    distance: ManifestValue;
    [k: string]: ManifestValue | undefined;
  };
  /**
   * `near` when `distance` is at most this value, in its unit.
   */
  near: number;
  /**
   * `far` when `distance` is above this value. Default: same as `near`.
   */
  far?: number;
}
/**
 * A reading with unit and range.
 */
export interface ManifestValue {
  unit: string;
  min: number;
  max: number;
}
/**
 * Buttons.
 */
export interface ManifestButtons {
  /**
   * @minItems 1
   *
   * Items: One button.
   */
  buttons: {
    name: Id;
    icon?: ManifestIcon;
  }[];
}
/**
 * Actions and events of the project.
 */
export interface ManifestCustom {
  /**
   * Items: One custom action.
   */
  actions?: {
    name: Id;
    icon?: ManifestIcon;
    /**
     * Lowest level that shows it. Default: 1.
     */
    level?: number;
    /**
     * Event of the same device that ends the action. A program waits for it; without it the action takes no time.
     */
    until?: Id;
    /**
     * Capability whose state the action changes, so that it takes turns with the commands of that capability. Default: a property of its own, shared by all actions of the device without this field.
     */
    changes?: "motor" | "light" | "rgb" | "sound" | "position";
    hold?: ManifestHold;
    /**
     * @maxItems 4
     */
    params?: ManifestParam[];
  }[];
  /**
   * Items: One custom event.
   */
  events?: {
    name: Id;
    icon?: ManifestIcon;
    /**
     * Lowest level that shows it. Default: 2.
     */
    level?: number;
  }[];
}
/**
 * A speed.
 */
export interface ManifestParamSpeed {
  name: Id;
  type: "speed";
  speeds?: ManifestSpeeds;
  /**
   * Whether negative values are allowed. Default: false.
   */
  reverse?: boolean;
}
/**
 * A duration; symbols come from `durations`.
 */
export interface ManifestParamTime {
  name: Id;
  type: "time";
}
/**
 * A colour.
 */
export interface ManifestParamColor {
  name: Id;
  type: "color";
  /**
   * @minItems 1
   */
  colors: Id[];
}
/**
 * A position.
 */
export interface ManifestParamPosition {
  name: Id;
  type: "position";
  /**
   * Position name to value; each value lies between `min` and `max`.
   */
  positions: {
    [k: string]: number | undefined;
  };
  min: number;
  max: number;
}
/**
 * A number from 1 to 99.
 */
export interface ManifestParamCount {
  name: Id;
  type: "count";
}
/**
 * Self-description of a device. See docs/device-manifest.md. Unknown extra fields and capabilities are allowed and ignored.
 */
export interface BricodeDeviceManifest {
  v: 1;
  /**
   * The embedding project.
   */
  project: {
    id: Id;
    name?: Label;
    iconset?: ManifestIcon;
  };
  /**
   * Highest level the device can execute.
   */
  maxLevel: number;
  /**
   * @maxItems 32
   */
  devices: ManifestDevice[];
  /**
   * Seconds per symbol. Default: 1, 3, 5.
   */
  durations?: {
    short: number;
    medium: number;
    long: number;
  };
}
/**
 * First message after connecting.
 */
export interface MsgHello {
  t: "hello";
  id?: MsgRequestId;
  /**
   * Major version of the API.
   */
  v: number;
  /**
   * Version of the engine.
   */
  engine: string;
  /**
   * Largest program the device accepts.
   */
  limits: {
    bytes: number;
    rules: number;
    steps: number;
    depth: number;
    variables: number;
  };
}
/**
 * The complete manifest; again after every change.
 */
export interface MsgManifest {
  t: "manifest";
  id?: MsgRequestId;
  manifest: BricodeDeviceManifest;
}
/**
 * A value of a device changed.
 */
export interface MsgState {
  t: "state";
  id?: MsgRequestId;
  dev: Id;
  /**
   * online, motor, light, rgb, position, color, button, or a reading from the manifest.
   */
  key: Id;
  value: string | number | boolean;
}
/**
 * Run state.
 */
export interface MsgRun {
  t: "run";
  id?: MsgRequestId;
  state: "running" | "stopped";
  /**
   * Stored program that is running; missing if it was started from `data` or nothing runs.
   */
  program?: MsgProgramId;
  rules: MsgActiveRules;
  failed: MsgFailedActions;
}
/**
 * All stored programs.
 */
export interface MsgPrograms {
  t: "programs";
  id?: MsgRequestId;
  /**
   * Items: One entry.
   */
  programs: {
    program: MsgProgramId;
    name?: string;
    level?: number;
  }[];
}
/**
 * Answer to `program.get`.
 */
export interface MsgProgram {
  t: "program";
  id?: MsgRequestId;
  program: MsgProgramId;
  data: BricodeProgram;
}
/**
 * Answer to `settings.get`; to every editor after a change.
 */
export interface MsgSettings {
  t: "settings";
  id?: MsgRequestId;
  settings: MsgSettingsData;
}
/**
 * Settings.
 */
export interface MsgSettingsData {
  /**
   * Selected level, at most `maxLevel`.
   */
  level?: number;
  lang?: "de" | "en";
  /**
   * Seconds per symbol. Default: 1, 3, 5.
   */
  durations?: {
    short: number;
    medium: number;
    long: number;
  };
  /**
   * Symbol values per role.
   */
  devices?: {
    /**
     * Symbol values of one device.
     */
    [k: string]:
      | {
          speeds?: ManifestSpeeds;
          max?: number;
          /**
           * Percent per symbol. Default: 0, 30, 100.
           */
          levels?: {
            off?: number;
            dim?: number;
            bright?: number;
          };
          /**
           * Position name to value; each value lies between `min` and `max`.
           */
          positions?: {
            [k: string]: number | undefined;
          };
          near?: number;
          far?: number;
        }
      | undefined;
  };
}
/**
 * The request was carried out.
 */
export interface MsgOk {
  t: "ok";
  id: MsgRequestId;
  /**
   * After `program.put`: the program it was stored as.
   */
  program?: MsgProgramId;
}
/**
 * The request failed.
 */
export interface MsgError {
  t: "error";
  id?: MsgRequestId;
  code: MsgErrorCode;
  /**
   * English text for adults.
   */
  msg: string;
  at?: MsgLocation;
}
/**
 * Where the problem is.
 */
export interface MsgLocation {
  rule?: number;
  path?: MsgPath;
  /**
   * Field of the step, trigger, rule or program.
   */
  field?: string;
  /**
   * Index in the manifest's `devices`, for manifest errors.
   */
  device?: number;
}
/**
 * Stop everything. Always allowed.
 */
export interface MsgStop {
  t: "stop";
  id?: MsgRequestId;
}
/**
 * Check and store a program. Without `program` the device chooses a new one.
 */
export interface MsgProgramPut {
  t: "program.put";
  id: MsgRequestId;
  program?: MsgProgramId;
  data: BricodeProgram;
}
/**
 * Read a stored program.
 */
export interface MsgProgramGet {
  t: "program.get";
  id: MsgRequestId;
  program: MsgProgramId;
}
/**
 * Delete a stored program.
 */
export interface MsgProgramDelete {
  t: "program.delete";
  id: MsgRequestId;
  program: MsgProgramId;
}
/**
 * Ask for `programs`.
 */
export interface MsgProgramList {
  t: "program.list";
  id: MsgRequestId;
}
/**
 * End the running program, same effect as `stop`.
 */
export interface MsgProgramStop {
  t: "program.stop";
  id?: MsgRequestId;
}
/**
 * Ask for `settings`.
 */
export interface MsgSettingsGet {
  t: "settings.get";
  id: MsgRequestId;
}
/**
 * Change the given settings, leave the others.
 */
export interface MsgSettingsSet {
  t: "settings.set";
  id: MsgRequestId;
  settings: MsgSettingsData;
}
/**
 * Message of the embedding project: x.<project.id>.<name>.
 */
export interface MsgCustom {
  t: string;
  id?: MsgRequestId;
}
