// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { loadEnvFiles, defaultEnvFiles } = require('./loader');
const { validateSchema, ValidationError } = require('./schema');
const { cast } = require('./types');

// ── EnvConfig ─────────────────────────────────────────────────────────────────

/**
 * Hierarchical configuration container.
 *
 * Layer order (each layer overrides the one before):
 *   1. Defaults set via `defaults()`
 *   2. .env files loaded via `load()`
 *   3. process.env loaded via `fromEnv()`
 *   4. Overrides set via `set()` / `merge()`
 */
class EnvConfig {
  constructor(options = {}) {
    this._layers  = { defaults: {}, files: {}, env: {}, overrides: {} };
    this._loaded  = [];   // file paths successfully loaded
    this._missing = [];   // file paths that were not found
    this._frozen  = false;
    this._prefix  = options.prefix  || '';
    this._cwd     = options.cwd     || process.cwd();
    this._schema  = options.schema  || null;

    // Eagerly apply options
    if (options.defaults) this.defaults(options.defaults);
    if (options.files)    this.load(options.files, options);
    if (options.env !== false) {
      this.fromEnv(this._prefix, options);
    }
  }

  // ── building ───────────────────────────────────────────────────────────────

  /** Set baseline defaults (lowest priority). */
  defaults(obj) {
    this._guardFrozen();
    Object.assign(this._layers.defaults, obj);
    return this;
  }

  /**
   * Load one or more .env files (later files override earlier ones within this call).
   * @param {string|string[]} files
   * @param {object} [options]
   */
  load(files, options = {}) {
    this._guardFrozen();
    const fileList = Array.isArray(files) ? files : [files];
    const result = loadEnvFiles(fileList, {
      cwd:    this._cwd,
      silent: true,
      ...options,
    });
    Object.assign(this._layers.files, result.merged);
    this._loaded.push(...result.loaded);
    this._missing.push(...result.missing);
    return this;
  }

  /**
   * Load the standard set of .env files for the current NODE_ENV.
   * Files: .env → .env.local → .env.<env> → .env.<env>.local
   * @param {string} [env]  Override NODE_ENV
   */
  loadDefault(env) {
    return this.load(defaultEnvFiles(env));
  }

  /**
   * Pull values from process.env into the env layer.
   * @param {string} [prefix]  Only import keys that start with this prefix (prefix is stripped).
   * @param {object} [options]
   * @param {boolean} [options.lowercase=false]  Lowercase the resulting key names
   */
  fromEnv(prefix, options = {}) {
    this._guardFrozen();
    const pfx = prefix !== undefined ? prefix : this._prefix;
    const { lowercase = false } = options;

    for (const [k, v] of Object.entries(process.env)) {
      if (pfx && !k.startsWith(pfx)) continue;
      let key = pfx ? k.slice(pfx.length) : k;
      if (lowercase) key = key.toLowerCase();
      this._layers.env[key] = v;
    }
    return this;
  }

  /** Set a single override (highest priority). */
  set(key, value) {
    this._guardFrozen();
    this._layers.overrides[key] = value;
    return this;
  }

  /** Merge multiple overrides. */
  merge(obj) {
    this._guardFrozen();
    Object.assign(this._layers.overrides, obj);
    return this;
  }

  // ── reading ────────────────────────────────────────────────────────────────

  /** Merged view across all layers. */
  get _data() {
    return Object.assign(
      {},
      this._layers.defaults,
      this._layers.files,
      this._layers.env,
      this._layers.overrides,
    );
  }

  /**
   * Get a raw string value.
   * @param {string} key
   * @param {*} [defaultValue]
   * @returns {string|undefined}
   */
  get(key, defaultValue) {
    const v = this._data[key];
    return v !== undefined ? v : defaultValue;
  }

  /**
   * Get a value cast to a specific type.
   * @param {string} key
   * @param {string} type
   * @param {*}      [defaultValue]
   * @param {object} [typeOptions]
   */
  getTyped(key, type, defaultValue, typeOptions = {}) {
    const raw = this.get(key);
    if (raw === undefined) return defaultValue;
    return cast(raw, type, typeOptions);
  }

  getString(key, defaultValue)        { return this._coerce(key, 'string',  defaultValue); }
  getNumber(key, defaultValue)         { return this._coerce(key, 'number',  defaultValue); }
  getInt(key, defaultValue)            { return this._coerce(key, 'integer', defaultValue); }
  getFloat(key, defaultValue)          { return this._coerce(key, 'float',   defaultValue); }
  getBool(key, defaultValue)           { return this._coerce(key, 'boolean', defaultValue); }
  getJson(key, defaultValue)           { return this._coerce(key, 'json',    defaultValue); }
  getUrl(key, defaultValue)            { return this._coerce(key, 'url',     defaultValue); }
  getEmail(key, defaultValue)          { return this._coerce(key, 'email',   defaultValue); }
  getPort(key, defaultValue)           { return this._coerce(key, 'port',    defaultValue); }
  getDuration(key, defaultValue)       { return this._coerce(key, 'duration',defaultValue); }

  /**
   * Get as an array.
   * @param {string} key
   * @param {string} [separator=',']
   * @param {*[]}    [defaultValue=[]]
   */
  getArray(key, separator = ',', defaultValue = []) {
    const raw = this.get(key);
    if (raw === undefined) return defaultValue;
    return cast(raw, 'array', { separator });
  }

  /**
   * Return the value, throwing if it is missing or empty.
   * @param {string} key
   * @returns {string}
   */
  require(key) {
    const v = this.get(key);
    if (v === undefined || v === null || v === '') {
      throw new Error(`Required config key "${key}" is not set`);
    }
    return v;
  }

  /** @returns {boolean} */
  has(key) {
    return this._data[key] !== undefined;
  }

  // ── namespacing ────────────────────────────────────────────────────────────

  /**
   * Return a sub-view whose keys are prefixed with `prefix`.
   * E.g. `config.ns('DB_')` maps `HOST` → the value of `DB_HOST`.
   * @param {string} prefix
   * @returns {EnvConfig}
   */
  ns(prefix) {
    const child = new EnvConfig({ cwd: this._cwd, env: false });
    const data  = this._data;
    for (const [k, v] of Object.entries(data)) {
      if (k.startsWith(prefix)) {
        child._layers.overrides[k.slice(prefix.length)] = v;
      }
    }
    return child;
  }

  // ── validation ─────────────────────────────────────────────────────────────

  /**
   * Validate the current merged config against a schema.
   * Returns a plain validated object.
   * @param {Object} [schema]  Falls back to `options.schema` passed to constructor
   * @returns {Object}
   * @throws {ValidationError}
   */
  validate(schema) {
    const s = schema || this._schema;
    if (!s) throw new Error('No schema provided for validate()');
    return validateSchema(this._data, s);
  }

  // ── serialisation ──────────────────────────────────────────────────────────

  /** Return a plain object snapshot of the merged config. */
  toObject() {
    return { ...this._data };
  }

  /** Return a JSON string of the merged config. */
  toJSON() {
    return JSON.stringify(this._data, null, 2);
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────

  /** Prevent further mutations. */
  freeze() {
    this._frozen = true;
    return this;
  }

  get isFrozen() { return this._frozen; }

  /** Diagnostic summary — safe to log (does not expose values). */
  inspect() {
    return {
      keys:        Object.keys(this._data),
      loadedFiles: this._loaded,
      missingFiles:this._missing,
      frozen:      this._frozen,
      prefix:      this._prefix,
      layerSizes:  {
        defaults:  Object.keys(this._layers.defaults).length,
        files:     Object.keys(this._layers.files).length,
        env:       Object.keys(this._layers.env).length,
        overrides: Object.keys(this._layers.overrides).length,
      },
    };
  }

  // ── private ────────────────────────────────────────────────────────────────

  _guardFrozen() {
    if (this._frozen) throw new Error('EnvConfig is frozen and cannot be modified');
  }

  _coerce(key, type, defaultValue) {
    const raw = this.get(key);
    if (raw === undefined) return defaultValue;
    return cast(raw, type);
  }
}

module.exports = { EnvConfig, ValidationError };
