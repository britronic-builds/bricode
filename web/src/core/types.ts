// Short names for the generated types.

export type {
  Act,
  Action,
  Condition,
  Expression,
  ImmediateAction,
  BricodeDeviceManifest as Manifest,
  BricodeProgram as Program,
  ManifestDevice as Device,
  ManifestLight as LightCap,
  ManifestMotor as MotorCap,
  ManifestParam as Param,
  ManifestPosition as PositionCap,
  MsgActiveRules as ActiveRules,
  MsgCustom as CustomMessage,
  MsgError as ErrorMessage,
  MsgErrorCode as ErrorCode,
  MsgFromDevice as FromDevice,
  MsgFromEditor as FromEditor,
  MsgHello as Hello,
  MsgLocation as Location,
  MsgPrograms as Programs,
  MsgRun as Run,
  MsgSettingsData as Settings,
  MsgState as State,
  Rule,
  Step,
  Trigger,
} from "./generated/contracts";

export type Capability =
  | "motor"
  | "light"
  | "rgb"
  | "sound"
  | "position"
  | "color-sensor"
  | "distance-sensor"
  | "buttons"
  | "custom";
export type Level = 0 | 1 | 2 | 3;
export type SpeedSymbol = "slow" | "medium" | "fast";
export type BrightnessSymbol = "off" | "dim" | "bright";
export type DurationSymbol = "short" | "medium" | "long";
