// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const path = require('path');
const fs   = require('fs');
const os   = require('os');

const {
  parse, stringify,
  cast, registerType,
  validateSchema, ValidationError,
  EnvConfig,
  loadEnv, defineConfig, injectEnv, parseEnvString,
  defaultEnvFiles,
} = require('..');

// ── minimal test harness ──────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label}`);
    failed++;
  }
}

function assertThrows(fn, label, errorClass) {
  try {
    fn();
    console.error(`  ✗ ${label} (expected throw, got none)`);
    failed++;
  } catch (e) {
    if (errorClass && !(e instanceof errorClass)) {
      console.error(`  ✗ ${label} (wrong error: ${e.constructor.name})`);
      failed++;
    } else {
      console.log(`  ✓ ${label}`);
      passed++;
    }
  }
}

function section(name) {
  console.log(`\n── ${name}`);
}

// ── helpers ───────────────────────────────────────────────────────────────────

function tmpFile(content, name = '.env') {
  const dir  = fs.mkdtempSync(path.join(os.tmpdir(), 'env-config-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, 'utf8');
  return { file, dir };
}

// ── parse ─────────────────────────────────────────────────────────────────────

section('parser — basic');

{
  const r = parse('KEY=value\nFOO=bar');
  assert(r.KEY === 'value', 'plain key=value');
  assert(r.FOO === 'bar',   'second key');
}

{
  const r = parse('export KEY=hello');
  assert(r.KEY === 'hello', 'export prefix');
}

{
  const r = parse('KEY="double quoted value"');
  assert(r.KEY === 'double quoted value', 'double-quoted');
}

{
  const r = parse("KEY='single quoted'");
  assert(r.KEY === 'single quoted', 'single-quoted');
}

{
  const r = parse('# comment\nKEY=val');
  assert(r.KEY === 'val' && !r['# comment'], 'comment ignored');
}

{
  const r = parse('KEY=value  # inline comment');
  assert(r.KEY === 'value', 'inline comment stripped');
}

{
  const r = parse('KEY=');
  assert(r.KEY === '', 'empty value');
}

section('parser — escape sequences');

{
  const r = parse('KEY="line1\\nline2"');
  assert(r.KEY === 'line1\nline2', 'double-quoted \\n escape');
}

{
  const r = parse('KEY="tab\\there"');
  assert(r.KEY === 'tab\there', 'double-quoted \\t escape');
}

section('parser — variable expansion');

{
  const r = parse('BASE=hello\nFULL=${BASE} world');
  assert(r.FULL === 'hello world', '${VAR} expansion');
}

{
  const r = parse("KEY='no ${expansion} here'");
  assert(r.KEY === 'no ${expansion} here', 'single-quoted: no expansion');
}

{
  const r = parse('KEY=${MISSING_VAR_XYZ}', { processEnv: {} });
  assert(r.KEY === '', 'missing var expands to empty string');
}

section('parser — stringify round-trip');

{
  const obj = { SIMPLE: 'hello', SPACED: 'hello world', EMPTY: '' };
  const text = stringify(obj);
  const back = parse(text);
  assert(back.SIMPLE === 'hello',       'stringify → parse SIMPLE');
  assert(back.SPACED === 'hello world', 'stringify → parse SPACED');
  assert(back.EMPTY  === '',            'stringify → parse EMPTY');
}

// ── types / cast ──────────────────────────────────────────────────────────────

section('types — cast');

assert(cast('42',    'number')  === 42,    'number');
assert(cast('3.14',  'float')   === 3.14,  'float');
assert(cast('7',     'integer') === 7,     'integer');
assert(cast('0xFF',  'integer') === 255,   'hex integer');
assert(cast('true',  'boolean') === true,  'boolean true');
assert(cast('no',    'boolean') === false, 'boolean no');
assert(cast('yes',   'boolean') === true,  'boolean yes');
assert(cast('0',     'boolean') === false, 'boolean 0');

{
  const arr = cast('a,b, c', 'array');
  assert(Array.isArray(arr) && arr.length === 3 && arr[2] === 'c', 'array cast');
}

{
  const obj = cast('{"x":1}', 'json');
  assert(obj && obj.x === 1, 'json cast');
}

assert(cast('8080', 'port') === 8080, 'port cast');
assert(cast('user@example.com', 'email') === 'user@example.com', 'email cast');
assert(cast('https://example.com', 'url') === 'https://example.com', 'url cast');
assert(cast('5s', 'duration') === 5000,  'duration 5s → 5000ms');
assert(cast('2m', 'duration') === 120000,'duration 2m → 120000ms');
assert(cast('500ms','duration') === 500, 'duration 500ms');

assertThrows(() => cast('notanumber', 'number'),  'cast invalid number throws');
assertThrows(() => cast('notabool',   'boolean'), 'cast invalid boolean throws');
assertThrows(() => cast('99999',      'port'),    'cast out-of-range port throws');
assertThrows(() => cast('bad-email',  'email'),   'cast invalid email throws');
assertThrows(() => cast('not-a-url',  'url'),     'cast invalid url throws');

section('types — registerType');

{
  registerType('upper', (v) => String(v).toUpperCase());
  assert(cast('hello', 'upper') === 'HELLO', 'custom type via registerType');
}

// ── schema validation ─────────────────────────────────────────────────────────

section('schema — validateSchema');

{
  const out = validateSchema({ PORT: '3000', NAME: 'app' }, {
    PORT: { type: 'port',   required: true },
    NAME: { type: 'string', required: true },
  });
  assert(out.PORT === 3000 && out.NAME === 'app', 'basic schema validation');
}

{
  const out = validateSchema({}, {
    PORT: { type: 'integer', default: 8080 },
  });
  assert(out.PORT === 8080, 'schema default applied');
}

{
  assertThrows(
    () => validateSchema({}, { KEY: { required: true } }),
    'required field missing throws ValidationError',
    ValidationError,
  );
}

{
  assertThrows(
    () => validateSchema({ PORT: '-1' }, { PORT: { type: 'integer', min: 0 } }),
    'schema min constraint',
    ValidationError,
  );
}

{
  assertThrows(
    () => validateSchema({ ENV: 'staging' }, { ENV: { enum: ['production', 'development'] } }),
    'schema enum constraint',
    ValidationError,
  );
}

{
  const out = validateSchema({ TAGS: 'a;b;c' }, {
    TAGS: { type: 'array', separator: ';' },
  });
  assert(Array.isArray(out.TAGS) && out.TAGS[1] === 'b', 'schema array separator');
}

{
  assertThrows(
    () => validateSchema({ NAME: 'x' }, { NAME: { minLength: 3 } }),
    'schema minLength string',
    ValidationError,
  );
}

{
  const out = validateSchema({ VAL: '5' }, {
    VAL: { type: 'integer', validate: (v) => v > 3 || 'must be > 3' },
  });
  assert(out.VAL === 5, 'custom validator passes');
}

{
  assertThrows(
    () => validateSchema({ VAL: '2' }, { VAL: { type: 'integer', validate: (v) => v > 3 || 'must be > 3' } }),
    'custom validator fails',
    ValidationError,
  );
}

// ── EnvConfig ─────────────────────────────────────────────────────────────────

section('EnvConfig — layers');

{
  const cfg = new EnvConfig({ env: false })
    .defaults({ PORT: '9000', HOST: 'localhost' })
    .set('PORT', '3000');

  assert(cfg.getInt('PORT') === 3000,      'override wins over default');
  assert(cfg.getString('HOST') === 'localhost', 'default value present');
}

{
  const { file, dir } = tmpFile('KEY=from_file\nFILE_ONLY=yes');
  const cfg = new EnvConfig({ env: false }).load(file);
  assert(cfg.getString('KEY') === 'from_file', 'file layer loaded');
  assert(cfg.getBool('FILE_ONLY') === true,    'file layer bool');
  fs.rmSync(dir, { recursive: true });
}

section('EnvConfig — typed getters');

{
  const cfg = new EnvConfig({ env: false });
  cfg.merge({ N: '42', F: '3.14', B: 'true', A: '1,2,3', J: '{"x":7}', P: '8080' });
  assert(cfg.getInt('N')             === 42,    'getInt');
  assert(cfg.getFloat('F')           === 3.14,  'getFloat');
  assert(cfg.getBool('B')            === true,  'getBool');
  assert(cfg.getArray('A').length    === 3,     'getArray');
  assert(cfg.getJson('J').x          === 7,     'getJson');
  assert(cfg.getPort('P')            === 8080,  'getPort');
  assert(cfg.getString('MISSING', 'def') === 'def', 'getString default');
}

section('EnvConfig — require()');

{
  const cfg = new EnvConfig({ env: false }).merge({ FOO: 'bar' });
  assert(cfg.require('FOO') === 'bar', 'require present key');
  assertThrows(() => cfg.require('MISSING_KEY_XYZ'), 'require missing key throws');
}

section('EnvConfig — ns()');

{
  const cfg = new EnvConfig({ env: false }).merge({
    DB_HOST: 'pg.local', DB_PORT: '5432', DB_NAME: 'mydb',
  });
  const db = cfg.ns('DB_');
  assert(db.getString('HOST') === 'pg.local', 'ns HOST');
  assert(db.getInt('PORT')    === 5432,       'ns PORT');
  assert(db.getString('NAME') === 'mydb',     'ns NAME');
}

section('EnvConfig — freeze()');

{
  const cfg = new EnvConfig({ env: false }).merge({ X: '1' }).freeze();
  assertThrows(() => cfg.set('X', '2'), 'frozen config throws on set');
  assert(cfg.isFrozen === true, 'isFrozen flag');
}

section('EnvConfig — validate()');

{
  const cfg = new EnvConfig({ env: false }).merge({ PORT: '3000', URL: 'https://example.com' });
  const out = cfg.validate({
    PORT: { type: 'port' },
    URL:  { type: 'url' },
  });
  assert(out.PORT === 3000 && out.URL === 'https://example.com', 'validate() returns typed object');
}

section('EnvConfig — toObject() / toJSON()');

{
  const cfg = new EnvConfig({ env: false }).merge({ K: 'v' });
  const obj = cfg.toObject();
  assert(obj.K === 'v', 'toObject');
  const parsed = JSON.parse(cfg.toJSON());
  assert(parsed.K === 'v', 'toJSON');
}

// ── high-level API ────────────────────────────────────────────────────────────

section('loadEnv()');

{
  const { file, dir } = tmpFile('HELLO=world\nNUM=5');
  const vars = loadEnv(file);
  assert(vars.HELLO === 'world' && vars.NUM === '5', 'loadEnv from file');
  fs.rmSync(dir, { recursive: true });
}

section('parseEnvString()');

{
  const vars = parseEnvString('HOST=localhost\nPORT=5432');
  assert(vars.HOST === 'localhost' && vars.PORT === '5432', 'parseEnvString');
}

section('defineConfig()');

{
  const { file, dir } = tmpFile('PORT=4000\nNAME=testapp');
  const cfg = defineConfig(
    { PORT: { type: 'port' }, NAME: { type: 'string' } },
    { files: file }
  );
  assert(cfg.PORT === 4000 && cfg.NAME === 'testapp', 'defineConfig with file');
  fs.rmSync(dir, { recursive: true });
}

{
  assertThrows(
    () => defineConfig({ REQUIRED_KEY_XYZZZZ: { required: true } }),
    'defineConfig throws on missing required key',
    ValidationError,
  );
}

section('defaultEnvFiles()');

{
  const files = defaultEnvFiles('production');
  assert(files.includes('.env'),                   'defaultEnvFiles includes .env');
  assert(files.includes('.env.production'),        'defaultEnvFiles includes .env.production');
  assert(files.includes('.env.production.local'),  'defaultEnvFiles includes .env.production.local');
}

// ── injectEnv ─────────────────────────────────────────────────────────────────

section('injectEnv()');

{
  const { file, dir } = tmpFile('INJECT_TEST_KEY=injected_value_abc');
  delete process.env.INJECT_TEST_KEY;
  const { injected } = injectEnv(file);
  assert(process.env.INJECT_TEST_KEY === 'injected_value_abc', 'injectEnv writes to process.env');
  assert(injected.includes('INJECT_TEST_KEY'), 'injectEnv reports injected key');
  delete process.env.INJECT_TEST_KEY;
  fs.rmSync(dir, { recursive: true });
}

// ── ValidationError shape ─────────────────────────────────────────────────────

section('ValidationError');

{
  try {
    validateSchema({}, { FOO: { required: true }, BAR: { required: true } });
  } catch (e) {
    assert(e instanceof ValidationError, 'is ValidationError');
    assert(Array.isArray(e.errors) && e.errors.length === 2, 'errors array length');
    assert(e.errors[0].key === 'FOO', 'error key');
    const json = e.toJSON();
    assert(json.name === 'ValidationError', 'toJSON name');
  }
}

// ── summary ───────────────────────────────────────────────────────────────────

console.log(`\n${'─'.repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);

if (failed > 0) process.exit(1);
