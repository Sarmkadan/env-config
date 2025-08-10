// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const EXPORT_PREFIX = /^\s*export\s+/;
const COMMENT_LINE  = /^\s*#/;
const EMPTY_LINE    = /^\s*$/;
const KEY_RE        = /^([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*/;

/**
 * Expand ${VAR} and $VAR references using already-parsed keys, then process.env.
 * Single-quoted blocks are excluded from expansion by the caller.
 */
function expandVariables(value, parsed, processEnv) {
  return value.replace(
    /\$\{([^}]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g,
    (match, braced, bare) => {
      const name = braced !== undefined ? braced : bare;
      if (parsed[name] !== undefined) return parsed[name];
      if (processEnv[name] !== undefined) return processEnv[name];
      return '';
    }
  );
}

/**
 * Parse the raw content of a .env file.
 *
 * Supported syntax:
 *   KEY=value
 *   KEY = value
 *   export KEY=value
 *   KEY="double quoted, supports \n \t \\ \" escapes and ${VAR} expansion"
 *   KEY='single quoted, no expansion, no escapes'
 *   KEY=`backtick quoted, no expansion`
 *   KEY=unquoted value   # optional inline comment
 *   KEY=value${OTHER_KEY}more   # variable expansion
 *   # full-line comment
 *
 * @param {string} content  Raw file text
 * @param {object} [options]
 * @param {boolean} [options.expand=true]       Expand ${VAR} references
 * @param {object}  [options.processEnv]        Env map used during expansion (defaults to process.env)
 * @returns {Object.<string,string>}
 */
function parse(content, options = {}) {
  const {
    expand     = true,
    processEnv = process.env,
  } = options;

  // Strip BOM if present
  const src    = content.startsWith('﻿') ? content.slice(1) : content;
  const lines  = src.split(/\r\n|\r|\n/);
  const result = {};
  let   i      = 0;

  while (i < lines.length) {
    let line = lines[i++];

    if (COMMENT_LINE.test(line) || EMPTY_LINE.test(line)) continue;

    // Strip `export ` prefix
    line = line.replace(EXPORT_PREFIX, '');

    const keyMatch = KEY_RE.exec(line);
    if (!keyMatch) continue;

    const key      = keyMatch[1];
    let   rest     = line.slice(keyMatch[0].length);
    let   value;
    let   doExpand = expand;

    if (rest.startsWith('"')) {
      // ── double-quoted ────────────────────────────────────────────────────
      let buf = rest.slice(1);

      // Collect continuation lines until closing unescaped "
      while (!hasClosingQuote(buf, '"') && i < lines.length) {
        buf += '\n' + lines[i++];
      }

      const closeIdx = findClosingQuote(buf, '"');
      if (closeIdx !== -1) buf = buf.slice(0, closeIdx);

      value = buf
        .replace(/\\n/g,  '\n')
        .replace(/\\r/g,  '\r')
        .replace(/\\t/g,  '\t')
        .replace(/\\\\/g, '\\')
        .replace(/\\"/g,  '"')
        .replace(/\\\$/g, '\x00DOLLAR\x00'); // protect escaped $

      if (expand) {
        value = expandVariables(value, result, processEnv);
      }

      value = value.replace(/\x00DOLLAR\x00/g, '$');

    } else if (rest.startsWith("'")) {
      // ── single-quoted (no expansion, no escapes) ─────────────────────────
      let buf = rest.slice(1);

      while (!hasClosingQuote(buf, "'") && i < lines.length) {
        buf += '\n' + lines[i++];
      }

      const closeIdx = findClosingQuote(buf, "'");
      value    = closeIdx !== -1 ? buf.slice(0, closeIdx) : buf;
      doExpand = false;

    } else if (rest.startsWith('`')) {
      // ── backtick-quoted (multiline literal, no expansion) ─────────────────
      let buf = rest.slice(1);

      while (!hasClosingQuote(buf, '`') && i < lines.length) {
        buf += '\n' + lines[i++];
      }

      const closeIdx = findClosingQuote(buf, '`');
      value    = closeIdx !== -1 ? buf.slice(0, closeIdx) : buf;
      doExpand = false;

    } else {
      // ── unquoted ──────────────────────────────────────────────────────────
      // Strip trailing inline comment (must be preceded by whitespace)
      const commentMatch = rest.match(/(\s+#.*)?$/);
      if (commentMatch && commentMatch[0]) {
        rest = rest.slice(0, rest.length - commentMatch[0].length);
      }
      value = rest.trim();

      if (doExpand) {
        value = expandVariables(value, result, processEnv);
      }
    }

    result[key] = value;
  }

  return result;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function hasClosingQuote(str, q) {
  return findClosingQuote(str, q) !== -1;
}

/** Find the index of an unescaped closing quote character. */
function findClosingQuote(str, q) {
  let i = 0;
  while (i < str.length) {
    if (str[i] === '\\' && q !== "'") { i += 2; continue; }
    if (str[i] === q) return i;
    i++;
  }
  return -1;
}

/**
 * Stringify an object back to .env format.
 * @param {Object.<string,string|number|boolean>} obj
 * @returns {string}
 */
function stringify(obj) {
  return Object.entries(obj)
    .map(([k, v]) => {
      const s = String(v);
      // Quote values that contain spaces, #, or special characters
      if (/[\s#"'`$\\]/.test(s) || s === '') {
        return `${k}="${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
      }
      return `${k}=${s}`;
    })
    .join('\n');
}

module.exports = { parse, stringify, expandVariables };
