// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { EnvConfig, ValidationError } = require('./lib/config');
const { validateSchema, describeSchema } = require('./lib/schema');
const { loadEnvFiles, loadSingleFile, defaultEnvFiles } = require('./lib/loader');
const { parse, stringify } = require('./lib/parser');
const { cast, registerType, CASTERS } = require('./lib/types');

// ── convenience factories ─────────────────────────────────────────────────────

/**
 * Create and configure an EnvConfig instance in one call.
 *
 * @param {object} [options]
 * @param {string|string[]} [options.files]        .env files to load (in order)
 * @param {boolean}         [options.useDefault=false]  Auto-load .env/.env.local/.env.<NODE_ENV>
 * @param {string}          [options.env]           NODE_ENV override (for useDefault)
 * @param {string}          [options.prefix='']     Only import env vars starting with this prefix
 * @param {object}          [options.defaults]      Initial defaults
 * @param {object}          [options.schema]        Validate after loading; returns validated object if set
 * @param {string}          [options.cwd]           Base directory for relative file paths
 * @param {boolean}         [options.silent=true]   Don't throw when a file is missing
 * @returns {EnvConfig|Object}  EnvConfig instance, or validated plain object if schema provided
 */
function createConfig(options = {}) {
  const {
    files,
    useDefault = false,
    env,
    prefix    = '',
    defaults: defs,
    schema,
    cwd,
    silent = true,
  } = options;

  const config = new EnvConfig({ prefix, cwd, env: false });

  if (defs)       config.defaults(defs);
  if (useDefault) config.loadDefault(env);
  if (files) {
    const fileList = Array.isArray(files) ? files : [files];
    config.load(fileList, { silent });
  }

  config.fromEnv(prefix);

  if (schema) return config.validate(schema);
  return config;
}

/**
 * Load .env files and return a plain object (no EnvConfig wrapper).
 * Useful for quick scripts where you just need the key/value map.
 *
 * @param {string|string[]} [files='.env']
 * @param {object}          [options]
 * @returns {Object.<string,string>}
 */
function loadEnv(files, options = {}) {
  const fileList = files
    ? (Array.isArray(files) ? files : [files])
    : ['.env'];
  return loadEnvFiles(fileList, { silent: true, ...options }).merged;
}

/**
 * Schema-first config loader.
 * Merges files + process.env, then validates and returns a typed plain object.
 *
 * @param {Object} schema    Schema definition
 * @param {object} [options]
 * @param {string|string[]} [options.files]        Files to load (defaults to standard set)
 * @param {string}          [options.prefix='']    Env var prefix to strip
 * @param {string}          [options.cwd]
 * @param {string}          [options.env]          NODE_ENV override
 * @returns {Object}         Validated, typed config object
 * @throws  {ValidationError}
 *
 * @example
 * const cfg = defineConfig({
 *   PORT:     { type: 'port',    default: 3000 },
 *   DB_URL:   { type: 'url',     required: true },
 *   DEBUG:    { type: 'boolean', default: false },
 * });
 */
function defineConfig(schema, options = {}) {
  const {
    files,
    prefix = '',
    cwd    = process.cwd(),
    env,
  } = options;

  const fileList  = files
    ? (Array.isArray(files) ? files : [files])
    : defaultEnvFiles(env);

  const { merged } = loadEnvFiles(fileList, { cwd, silent: true });

  // Overlay process.env on top (env always wins)
  const combined = { ...merged };
  for (const [k, v] of Object.entries(process.env)) {
    if (!prefix || k.startsWith(prefix)) {
      const key = prefix ? k.slice(prefix.length) : k;
      combined[key] = v;
    }
  }

  return validateSchema(combined, schema);
}

/**
 * Inject parsed values from .env files directly into process.env.
 * Existing process.env values are preserved unless `override: true`.
 *
 * @param {string|string[]} [files='.env']
 * @param {object}          [options]
 * @param {boolean}         [options.override=false]  Overwrite existing process.env keys
 * @param {string}          [options.cwd]
 * @returns {{ injected: string[], skipped: string[] }}
 */
function injectEnv(files, options = {}) {
  const { override = false, cwd } = options;
  const fileList = files
    ? (Array.isArray(files) ? files : [files])
    : ['.env'];

  const { merged } = loadEnvFiles(fileList, { cwd, silent: true });
  const injected   = [];
  const skipped    = [];

  for (const [k, v] of Object.entries(merged)) {
    if (!override && process.env[k] !== undefined) {
      skipped.push(k);
    } else {
      process.env[k] = v;
      injected.push(k);
    }
  }

  return { injected, skipped };
}

/**
 * Parse a raw .env string without touching the filesystem.
 * @param {string} content
 * @param {object} [options]
 * @returns {Object.<string,string>}
 */
function parseEnvString(content, options = {}) {
  return parse(content, options);
}

// ── re-exports ────────────────────────────────────────────────────────────────

module.exports = {
  // Classes / errors
  EnvConfig,
  ValidationError,

  // High-level factories
  createConfig,
  loadEnv,
  defineConfig,
  injectEnv,
  parseEnvString,

  // Low-level utilities
  parse,
  stringify,
  cast,
  registerType,
  CASTERS,
  validateSchema,
  describeSchema,
  loadEnvFiles,
  loadSingleFile,
  defaultEnvFiles,
};
