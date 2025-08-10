// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

export type TypeName =
  | 'string' | 'str'
  | 'number' | 'num' | 'float'
  | 'integer' | 'int'
  | 'boolean' | 'bool'
  | 'array'
  | 'json'
  | 'url'
  | 'email'
  | 'port'
  | 'hex'
  | 'base64'
  | 'duration'
  | string; // custom registered types

// ── Schema ────────────────────────────────────────────────────────────────────

export interface FieldDef<T = unknown> {
  /** Target type for automatic casting. */
  type?: TypeName;
  /** Fail if value is missing and no default is provided. */
  required?: boolean;
  /** Fallback value when the key is not found. */
  default?: T;
  /** Read from this environment variable key instead of the schema field name. */
  env?: string;
  /** Separator for array type (default: ','). */
  separator?: string;
  /** Minimum numeric value (number/integer/port). */
  min?: number;
  /** Maximum numeric value (number/integer/port). */
  max?: number;
  /** Minimum string length or array item count. */
  minLength?: number;
  /** Maximum string length or array item count. */
  maxLength?: number;
  /** Regex or string pattern for string values. */
  pattern?: RegExp | string;
  /** Allowed values. */
  enum?: T[];
  /** Custom validator — return false/string/Error on failure. */
  validate?: (value: T) => boolean | string | Error | void;
  /** Documentation only. */
  description?: string;
}

export type Schema<T extends Record<string, unknown> = Record<string, unknown>> = {
  [K in keyof T]: FieldDef<T[K]>;
};

// ── Errors ────────────────────────────────────────────────────────────────────

export interface ValidationIssue {
  key: string;
  message: string;
}

export class ValidationError extends Error {
  name: 'ValidationError';
  errors: ValidationIssue[];
  toJSON(): { name: string; message: string; errors: ValidationIssue[] };
}

// ── EnvConfig ─────────────────────────────────────────────────────────────────

export interface EnvConfigOptions {
  prefix?: string;
  cwd?: string;
  defaults?: Record<string, unknown>;
  files?: string | string[];
  schema?: Schema;
  /** Set false to skip automatic process.env import. Default: true */
  env?: boolean;
  silent?: boolean;
}

export class EnvConfig {
  constructor(options?: EnvConfigOptions);

  // building
  defaults(obj: Record<string, unknown>): this;
  load(files: string | string[], options?: object): this;
  loadDefault(env?: string): this;
  fromEnv(prefix?: string, options?: { lowercase?: boolean }): this;
  set(key: string, value: unknown): this;
  merge(obj: Record<string, unknown>): this;

  // reading
  get(key: string): string | undefined;
  get(key: string, defaultValue: string): string;
  get<T = string>(key: string, defaultValue?: T): T | undefined;
  getTyped<T = unknown>(key: string, type: TypeName, defaultValue?: T, typeOptions?: object): T;
  getString(key: string, defaultValue?: string): string | undefined;
  getNumber(key: string, defaultValue?: number): number | undefined;
  getInt(key: string, defaultValue?: number): number | undefined;
  getFloat(key: string, defaultValue?: number): number | undefined;
  getBool(key: string, defaultValue?: boolean): boolean | undefined;
  getArray(key: string, separator?: string, defaultValue?: string[]): string[];
  getJson<T = unknown>(key: string, defaultValue?: T): T | undefined;
  getUrl(key: string, defaultValue?: string): string | undefined;
  getEmail(key: string, defaultValue?: string): string | undefined;
  getPort(key: string, defaultValue?: number): number | undefined;
  getDuration(key: string, defaultValue?: number): number | undefined;
  require(key: string): string;
  has(key: string): boolean;

  // namespacing
  ns(prefix: string): EnvConfig;

  // validation
  validate<T extends Record<string, unknown> = Record<string, unknown>>(schema?: Schema<T>): T;

  // serialisation
  toObject(): Record<string, unknown>;
  toJSON(): string;

  // lifecycle
  freeze(): this;
  readonly isFrozen: boolean;
  inspect(): {
    keys: string[];
    loadedFiles: string[];
    missingFiles: string[];
    frozen: boolean;
    prefix: string;
    layerSizes: { defaults: number; files: number; env: number; overrides: number };
  };
}

// ── Factory functions ─────────────────────────────────────────────────────────

export interface CreateConfigOptions extends EnvConfigOptions {
  useDefault?: boolean;
  env?: string | boolean;
  silent?: boolean;
}

export function createConfig(options?: CreateConfigOptions): EnvConfig;
export function createConfig<T extends Record<string, unknown>>(
  options: CreateConfigOptions & { schema: Schema<T> }
): T;

export function loadEnv(
  files?: string | string[],
  options?: { cwd?: string; encoding?: string; expand?: boolean }
): Record<string, string>;

export function defineConfig<T extends Record<string, unknown>>(
  schema: Schema<T>,
  options?: { files?: string | string[]; prefix?: string; cwd?: string; env?: string }
): T;

export function injectEnv(
  files?: string | string[],
  options?: { override?: boolean; cwd?: string }
): { injected: string[]; skipped: string[] };

export function parseEnvString(
  content: string,
  options?: { expand?: boolean; processEnv?: Record<string, string> }
): Record<string, string>;

// ── Low-level utilities ───────────────────────────────────────────────────────

export function parse(
  content: string,
  options?: { expand?: boolean; processEnv?: Record<string, string> }
): Record<string, string>;

export function stringify(obj: Record<string, unknown>): string;

export function cast<T = unknown>(value: unknown, type: TypeName, options?: { separator?: string }): T;

export function registerType(name: string, fn: (value: unknown, options?: object) => unknown): void;

export const CASTERS: Record<string, (value: unknown, ...args: unknown[]) => unknown>;

export function validateSchema<T extends Record<string, unknown> = Record<string, unknown>>(
  config: Record<string, unknown>,
  schema: Schema<T>
): T;

export function describeSchema(schema: Schema): string;

export function loadEnvFiles(
  files: string[],
  options?: {
    cwd?: string;
    encoding?: string;
    silent?: boolean;
    expand?: boolean;
    processEnv?: Record<string, string>;
  }
): { merged: Record<string, string>; loaded: string[]; missing: string[] };

export function loadSingleFile(filePath: string, options?: object): Record<string, string>;

export function defaultEnvFiles(env?: string): string[];
