// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { cast } = require('./types');

// ── errors ────────────────────────────────────────────────────────────────────

class ValidationError extends Error {
  /**
   * @param {string}                                 message
   * @param {Array<{key:string, message:string}>}    errors
   */
  constructor(message, errors) {
    super(message);
    this.name   = 'ValidationError';
    this.errors = errors;
    if (Error.captureStackTrace) Error.captureStackTrace(this, ValidationError);
  }

  toJSON() {
    return { name: this.name, message: this.message, errors: this.errors };
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

function isMissing(v) {
  return v === undefined || v === null || v === '';
}

function runCustomValidate(fn, value, key) {
  const result = fn(value);
  if (result === false)              return `Validation failed for "${key}"`;
  if (typeof result === 'string')    return result;
  if (result instanceof Error)       return result.message;
  return null;
}

// ── core ──────────────────────────────────────────────────────────────────────

/**
 * Validate and coerce a flat config object against a schema.
 *
 * Schema field definition:
 * ```
 * {
 *   type:        'string'|'number'|'integer'|'boolean'|'array'|'json'|'url'|'email'|'port'|...,
 *   required:    boolean,             // default false
 *   default:     any,                 // used when value is missing
 *   env:         string,              // read from this env var instead of the field key
 *   separator:   string,              // array separator (default ',')
 *   min:         number,              // for number/integer/port
 *   max:         number,              // for number/integer/port
 *   minLength:   number,              // for string/array
 *   maxLength:   number,              // for string/array
 *   pattern:     RegExp|string,       // for string
 *   enum:        any[],               // value must be one of these
 *   validate:    (value) => true|false|string|Error,
 *   description: string,              // documentation only
 * }
 * ```
 *
 * @param {Object} config   Raw key→string map (usually merged from files + env)
 * @param {Object} schema   Schema definition map
 * @returns {Object}        Validated and coerced object
 * @throws {ValidationError}
 */
function validateSchema(config, schema) {
  const errors  = [];
  const result  = {};

  for (const [key, def] of Object.entries(schema)) {
    // Allow `env` override to pull from a different env key
    const sourceKey = def.env || key;
    let   raw       = config[sourceKey] !== undefined ? config[sourceKey] : config[key];

    // ── missing / default ────────────────────────────────────────────────────
    if (isMissing(raw)) {
      if (def.required) {
        errors.push({ key, message: `"${key}" is required but was not provided` });
        continue;
      }
      result[key] = def.default !== undefined ? def.default : undefined;
      continue;
    }

    let value = raw;

    // ── type casting ─────────────────────────────────────────────────────────
    if (def.type) {
      try {
        value = cast(raw, def.type, { separator: def.separator });
      } catch (e) {
        errors.push({ key, message: `Type error for "${key}": ${e.message}` });
        continue;
      }
    }

    // ── numeric range ────────────────────────────────────────────────────────
    if (typeof value === 'number') {
      if (def.min !== undefined && value < def.min) {
        errors.push({ key, message: `"${key}" must be ≥ ${def.min} (got ${value})` });
        continue;
      }
      if (def.max !== undefined && value > def.max) {
        errors.push({ key, message: `"${key}" must be ≤ ${def.max} (got ${value})` });
        continue;
      }
    }

    // ── string length / pattern ───────────────────────────────────────────────
    if (typeof value === 'string') {
      if (def.minLength !== undefined && value.length < def.minLength) {
        errors.push({ key, message: `"${key}" must be at least ${def.minLength} characters` });
        continue;
      }
      if (def.maxLength !== undefined && value.length > def.maxLength) {
        errors.push({ key, message: `"${key}" must be at most ${def.maxLength} characters` });
        continue;
      }
      if (def.pattern) {
        const re = def.pattern instanceof RegExp ? def.pattern : new RegExp(def.pattern);
        if (!re.test(value)) {
          errors.push({ key, message: `"${key}" does not match pattern ${re}` });
          continue;
        }
      }
    }

    // ── array length ──────────────────────────────────────────────────────────
    if (Array.isArray(value)) {
      if (def.minLength !== undefined && value.length < def.minLength) {
        errors.push({ key, message: `"${key}" must have at least ${def.minLength} items` });
        continue;
      }
      if (def.maxLength !== undefined && value.length > def.maxLength) {
        errors.push({ key, message: `"${key}" must have at most ${def.maxLength} items` });
        continue;
      }
    }

    // ── enum ──────────────────────────────────────────────────────────────────
    if (def.enum !== undefined && !def.enum.includes(value)) {
      errors.push({
        key,
        message: `"${key}" must be one of [${def.enum.map(v => JSON.stringify(v)).join(', ')}], got ${JSON.stringify(value)}`,
      });
      continue;
    }

    // ── custom validate ───────────────────────────────────────────────────────
    if (typeof def.validate === 'function') {
      let errMsg = null;
      try {
        errMsg = runCustomValidate(def.validate, value, key);
      } catch (e) {
        errMsg = `Validator threw for "${key}": ${e.message}`;
      }
      if (errMsg) {
        errors.push({ key, message: errMsg });
        continue;
      }
    }

    result[key] = value;
  }

  if (errors.length > 0) {
    const summary = errors.map(e => `  • ${e.message}`).join('\n');
    throw new ValidationError(`Config validation failed:\n${summary}`, errors);
  }

  return result;
}

/**
 * Build a human-readable schema summary (useful for --help output).
 * @param {Object} schema
 * @returns {string}
 */
function describeSchema(schema) {
  const lines = [];
  for (const [key, def] of Object.entries(schema)) {
    const parts = [def.type || 'string'];
    if (def.required)                   parts.push('required');
    if (def.default !== undefined)       parts.push(`default=${JSON.stringify(def.default)}`);
    if (def.enum)                        parts.push(`enum=[${def.enum.join('|')}]`);
    if (def.min !== undefined)           parts.push(`min=${def.min}`);
    if (def.max !== undefined)           parts.push(`max=${def.max}`);
    const note = def.description ? `  — ${def.description}` : '';
    lines.push(`  ${key.padEnd(24)} ${parts.join(', ')}${note}`);
  }
  return lines.join('\n');
}

module.exports = { validateSchema, describeSchema, ValidationError };
