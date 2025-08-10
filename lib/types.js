// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const TRUTHY  = new Set(['true',  '1', 'yes', 'on',  'enabled',  'enable',  'y', 't']);
const FALSY   = new Set(['false', '0', 'no',  'off', 'disabled', 'disable', 'n', 'f']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HEX_RE   = /^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

// ── individual casters ────────────────────────────────────────────────────────

function castString(value) {
  return String(value);
}

function castNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new TypeError(`Cannot cast ${JSON.stringify(value)} to number`);
  }
  return n;
}

function castInteger(value) {
  const s = String(value).trim();
  // Accept hex (0x…), octal (0o…), binary (0b…)
  const n = s.startsWith('0x') || s.startsWith('0X')
    ? parseInt(s, 16)
    : s.startsWith('0o') || s.startsWith('0O')
      ? parseInt(s, 8)
      : s.startsWith('0b') || s.startsWith('0B')
        ? parseInt(s, 2)
        : parseInt(s, 10);

  if (!Number.isInteger(n) || !Number.isFinite(n)) {
    throw new TypeError(`Cannot cast ${JSON.stringify(value)} to integer`);
  }
  return n;
}

function castFloat(value) {
  return castNumber(value);
}

function castBoolean(value) {
  const lower = String(value).toLowerCase().trim();
  if (TRUTHY.has(lower)) return true;
  if (FALSY.has(lower))  return false;
  throw new TypeError(
    `Cannot cast ${JSON.stringify(value)} to boolean. ` +
    `Accepted truthy: ${[...TRUTHY].join(', ')}. ` +
    `Accepted falsy: ${[...FALSY].join(', ')}.`
  );
}

function castArray(value, separator = ',') {
  if (Array.isArray(value)) return value;
  const s = String(value).trim();
  if (s === '') return [];
  return s.split(separator).map(v => v.trim()).filter(v => v.length > 0);
}

function castJson(value) {
  if (typeof value === 'object' && value !== null) return value;
  try {
    return JSON.parse(String(value));
  } catch (e) {
    throw new TypeError(`Cannot parse ${JSON.stringify(value)} as JSON: ${e.message}`);
  }
}

function castUrl(value) {
  try {
    new URL(String(value));
    return String(value);
  } catch {
    throw new TypeError(`${JSON.stringify(value)} is not a valid URL`);
  }
}

function castEmail(value) {
  const s = String(value).trim();
  if (!EMAIL_RE.test(s)) {
    throw new TypeError(`${JSON.stringify(s)} is not a valid email address`);
  }
  return s;
}

function castPort(value) {
  const n = castInteger(value);
  if (n < 0 || n > 65535) {
    throw new TypeError(`Port must be 0–65535, got ${n}`);
  }
  return n;
}

function castHex(value) {
  const s = String(value).trim();
  if (!HEX_RE.test(s)) {
    throw new TypeError(`${JSON.stringify(s)} is not a valid hex color`);
  }
  return s.startsWith('#') ? s : `#${s}`;
}

function castBase64(value) {
  const s = String(value).trim();
  try {
    return Buffer.from(s, 'base64').toString('utf8');
  } catch {
    throw new TypeError(`${JSON.stringify(s)} is not valid base64`);
  }
}

function castDuration(value) {
  // Returns milliseconds. Accepts: 500ms, 10s, 5m, 2h, 1d
  const s = String(value).trim();
  const match = s.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i);
  if (!match) {
    throw new TypeError(`Cannot parse ${JSON.stringify(s)} as duration. Use: 500ms, 10s, 5m, 2h, 1d`);
  }
  const num  = parseFloat(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const factors = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return Math.round(num * factors[unit]);
}

// ── registry ──────────────────────────────────────────────────────────────────

const CASTERS = {
  string:   castString,
  str:      castString,
  number:   castNumber,
  num:      castNumber,
  float:    castFloat,
  integer:  castInteger,
  int:      castInteger,
  boolean:  castBoolean,
  bool:     castBoolean,
  array:    castArray,
  json:     castJson,
  url:      castUrl,
  email:    castEmail,
  port:     castPort,
  hex:      castHex,
  base64:   castBase64,
  duration: castDuration,
};

/**
 * Cast a raw string value to the requested type.
 *
 * @param {*}      value        Raw value (usually a string)
 * @param {string} type         Target type name
 * @param {object} [options]
 * @param {string} [options.separator=',']  Array separator
 * @returns {*} Cast value
 */
function cast(value, type, options = {}) {
  if (value === undefined || value === null) return value;

  const caster = CASTERS[type];
  if (!caster) {
    throw new TypeError(
      `Unknown type "${type}". Available: ${Object.keys(CASTERS).join(', ')}`
    );
  }

  if (type === 'array' || type === 'arr') {
    return castArray(value, options.separator);
  }

  return caster(value, options.separator);
}

/**
 * Register a custom caster.
 * @param {string}   name
 * @param {Function} fn   (value, options) => castValue (throws TypeError on failure)
 */
function registerType(name, fn) {
  if (typeof fn !== 'function') throw new TypeError('Caster must be a function');
  CASTERS[name] = fn;
}

module.exports = { cast, registerType, CASTERS };
