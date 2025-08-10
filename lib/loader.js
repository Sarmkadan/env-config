// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const fs   = require('fs');
const path = require('path');

const { parse } = require('./parser');

// ── single file ───────────────────────────────────────────────────────────────

/**
 * Attempt to read a file synchronously.
 * @param {string} filePath
 * @param {object} [options]
 * @param {string} [options.encoding='utf8']
 * @param {boolean}[options.silent=false]  Suppress ENOENT errors
 * @returns {{ ok: boolean, content?: string, path: string, error?: Error }}
 */
function readFile(filePath, options = {}) {
  const { encoding = 'utf8', silent = false } = options;
  try {
    const content = fs.readFileSync(filePath, encoding);
    return { ok: true, content, path: filePath };
  } catch (err) {
    if (silent || err.code === 'ENOENT') {
      return { ok: false, error: err, path: filePath };
    }
    throw new Error(`Failed to read "${filePath}": ${err.message}`);
  }
}

// ── resolution ────────────────────────────────────────────────────────────────

/**
 * Resolve a list of file globs/paths relative to `cwd`.
 * @param {string[]} files
 * @param {string}   cwd
 * @returns {string[]}
 */
function resolveFiles(files, cwd) {
  return files.map(f => (path.isAbsolute(f) ? f : path.resolve(cwd, f)));
}

/**
 * Build the default .env file priority list for a given environment.
 *
 * Priority (lowest → highest, later overrides earlier):
 *   .env  →  .env.local  →  .env.<NODE_ENV>  →  .env.<NODE_ENV>.local
 *
 * @param {string} [env]  Defaults to process.env.NODE_ENV or 'development'
 * @returns {string[]}
 */
function defaultEnvFiles(env) {
  const e = env || process.env.NODE_ENV || 'development';
  return ['.env', '.env.local', `.env.${e}`, `.env.${e}.local`];
}

// ── multi-file loader ─────────────────────────────────────────────────────────

/**
 * Load and merge multiple .env files in order (last file wins on key conflicts).
 *
 * @param {string[]} files    File paths (absolute or relative to `cwd`)
 * @param {object}   [options]
 * @param {string}   [options.cwd=process.cwd()]
 * @param {string}   [options.encoding='utf8']
 * @param {boolean}  [options.silent=true]   Don't throw when a file is missing
 * @param {boolean}  [options.expand=true]   Expand ${VAR} references
 * @param {object}   [options.processEnv]    Env to use during variable expansion
 * @returns {{ merged: Object, loaded: string[], missing: string[] }}
 */
function loadEnvFiles(files, options = {}) {
  const {
    cwd        = process.cwd(),
    encoding   = 'utf8',
    silent     = true,
    expand     = true,
    processEnv = process.env,
  } = options;

  const resolved = resolveFiles(files, cwd);
  const merged   = {};
  const loaded   = [];
  const missing  = [];

  for (const filePath of resolved) {
    const result = readFile(filePath, { encoding, silent });

    if (result.ok) {
      const parsed = parse(result.content, { expand, processEnv });
      Object.assign(merged, parsed);
      loaded.push(filePath);
    } else {
      missing.push(filePath);
    }
  }

  return { merged, loaded, missing };
}

/**
 * Load a single .env file and return its parsed content.
 * Throws if the file does not exist (use `silent: true` to suppress).
 * @param {string} filePath
 * @param {object} [options]
 * @returns {Object.<string,string>}
 */
function loadSingleFile(filePath, options = {}) {
  const { cwd = process.cwd(), encoding = 'utf8', expand = true, processEnv = process.env } = options;
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
  const result   = readFile(resolved, { encoding, silent: false });
  return parse(result.content, { expand, processEnv });
}

module.exports = { readFile, resolveFiles, loadEnvFiles, loadSingleFile, defaultEnvFiles };
