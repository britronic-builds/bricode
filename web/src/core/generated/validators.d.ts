// Generated from spec/ by tools/generate.mjs. Do not edit.

export interface Validator {
  (data: unknown): boolean;
  errors?: null | { instancePath: string; message?: string }[];
}
export declare const manifest: Validator;
export declare const hello: Validator;
export declare const state: Validator;
export declare const run: Validator;
export declare const programs: Validator;
export declare const settings: Validator;
export declare const ok: Validator;
export declare const error: Validator;
