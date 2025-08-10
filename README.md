# @sarmkadan/env-config

> Hierarchical config loader — `.env` files, environment variables, typed values, and schema validation.

Zero dependencies. Pure Node.js. Works in any project.

## Install

```bash
npm install @sarmkadan/env-config
```

## Quick start

```js
const { createConfig } = require('@sarmkadan/env-config');

const config = createConfig({ useDefault: true });

const port = config.getInt('PORT', 3000);
const host = config.getString('HOST', 'localhost');
const debug = config.getBool('DEBUG', false);

console.log(`Listening on ${host}:${port}`);
```

---

## Features

- **Hierarchical loading** — defaults → `.env` files → `process.env` → runtime overrides
- **Standard file cascade** — `.env` → `.env.local` → `.env.<NODE_ENV>` → `.env.<NODE_ENV>.local`
- **Typed getters** — `getInt`, `getBool`, `getArray`, `getJson`, `getUrl`, `getPort`, `getDuration`, …
- **Schema validation** — required fields, type coercion, range checks, regex, enum, custom validators
- **Variable expansion** — `${OTHER_VAR}` inside `.env` values
- **All quote styles** — double quotes (with escape sequences), single quotes (literal), backticks (multiline)
- **Namespace scoping** — `config.ns('DB_')` returns a sub-config where `HOST` → `DB_HOST`
- **`process.env` injection** — opt-in via `injectEnv()`
- **Full TypeScript support** — ships with `.d.ts`

---

## Loading order

When you call `loadDefault()` or `useDefault: true`, files are loaded in this priority order (later files win):

| File | Purpose |
|---|---|
| `.env` | Base defaults, committed to source control |
| `.env.local` | Local machine overrides, git-ignored |
| `.env.<NODE_ENV>` | Environment-specific values (`development`, `production`, …) |
| `.env.<NODE_ENV>.local` | Local environment-specific overrides |

Environment variables in `process.env` always take precedence over all files.

---

## API

### `createConfig(options?)`

Returns an `EnvConfig` instance (or a validated plain object when `schema` is provided).

```js
const { createConfig } = require('@sarmkadan/env-config');

const config = createConfig({
  useDefault: true,          // load .env + .env.local + .env.<NODE_ENV> …
  files: ['.env.extra'],     // additional files (appended after defaults)
  prefix: 'APP_',            // only import env vars starting with APP_
  defaults: { PORT: '3000' },
  cwd: __dirname,
});
```

| Option | Type | Default | Description |
|---|---|---|---|
| `useDefault` | `boolean` | `false` | Load the standard `.env` cascade |
| `files` | `string \| string[]` | — | Extra `.env` files to load |
| `prefix` | `string` | `''` | Strip this prefix when importing from `process.env` |
| `defaults` | `object` | — | Baseline values (lowest priority) |
| `schema` | `object` | — | If provided, validate and return a plain typed object |
| `cwd` | `string` | `process.cwd()` | Base directory for relative file paths |
| `silent` | `boolean` | `true` | Don't throw when a file is missing |

---

### `defineConfig(schema, options?)`

Schema-first loader. Merges files + env, validates, and returns a typed object. Throws `ValidationError` on failure.

```js
const { defineConfig } = require('@sarmkadan/env-config');

const config = defineConfig({
  PORT:        { type: 'port',    default: 3000,   description: 'HTTP port' },
  DATABASE_URL:{ type: 'url',     required: true,  description: 'Postgres connection string' },
  NODE_ENV:    { type: 'string',  default: 'development', enum: ['development', 'production', 'test'] },
  DEBUG:       { type: 'boolean', default: false },
  ALLOWED_IPS: { type: 'array',   default: [],     separator: ',' },
  TIMEOUT_MS:  { type: 'duration',default: '30s' },
  LOG_LEVEL:   { type: 'string',  default: 'info', enum: ['debug', 'info', 'warn', 'error'] },
});

// config.PORT is a number, config.DEBUG is a boolean, etc.
```

---

### `loadEnv(files?, options?)`

Load `.env` files and return a raw string-keyed object. No type casting.

```js
const { loadEnv } = require('@sarmkadan/env-config');

const vars = loadEnv(['.env', '.env.local']);
console.log(vars.DATABASE_URL);
```

---

### `injectEnv(files?, options?)`

Parse `.env` files and write values into `process.env`. Existing keys are preserved unless `override: true`.

```js
const { injectEnv } = require('@sarmkadan/env-config');

const { injected, skipped } = injectEnv('.env', { override: false });
console.log('Set:', injected);
console.log('Skipped (already in env):', skipped);
```

---

### `parseEnvString(content, options?)`

Parse a raw `.env` string without touching the filesystem.

```js
const { parseEnvString } = require('@sarmkadan/env-config');

const vars = parseEnvString(`
  HOST=localhost
  PORT=5432
  DEBUG=true
`);
```

---

### `EnvConfig` class

Full control over the loading pipeline.

```js
const { EnvConfig } = require('@sarmkadan/env-config');

const config = new EnvConfig({ cwd: __dirname, env: false })
  .defaults({ LOG_LEVEL: 'info', PORT: '3000' })
  .load(['.env', '.env.local'])
  .fromEnv('APP_')          // import APP_* from process.env, stripping the prefix
  .set('STARTUP_TIME', Date.now().toString())
  .freeze();                 // prevent accidental mutations after boot

console.log(config.getInt('PORT'));
console.log(config.inspect());
```

#### Typed getters

| Method | Return type |
|---|---|
| `get(key, default?)` | `string \| undefined` |
| `getString(key, default?)` | `string \| undefined` |
| `getNumber(key, default?)` | `number \| undefined` |
| `getInt(key, default?)` | `number \| undefined` |
| `getFloat(key, default?)` | `number \| undefined` |
| `getBool(key, default?)` | `boolean \| undefined` |
| `getArray(key, sep?, default?)` | `string[]` |
| `getJson(key, default?)` | `unknown` |
| `getUrl(key, default?)` | `string \| undefined` |
| `getEmail(key, default?)` | `string \| undefined` |
| `getPort(key, default?)` | `number \| undefined` |
| `getDuration(key, default?)` | `number (ms) \| undefined` |
| `require(key)` | `string` — throws if missing |

#### Namespace scoping

```js
// .env contains: DB_HOST=localhost  DB_PORT=5432  DB_NAME=myapp

const db = config.ns('DB_');
console.log(db.getString('HOST'));  // 'localhost'
console.log(db.getInt('PORT'));     // 5432
```

---

## Schema field options

| Field | Type | Description |
|---|---|---|
| `type` | `TypeName` | Cast to this type (see below) |
| `required` | `boolean` | Error if missing |
| `default` | `any` | Fallback when missing |
| `env` | `string` | Read from this env var name instead of the schema key |
| `separator` | `string` | Array separator (default `','`) |
| `min` / `max` | `number` | Numeric range |
| `minLength` / `maxLength` | `number` | String/array length |
| `pattern` | `RegExp \| string` | Regex for string values |
| `enum` | `any[]` | Allowed values |
| `validate` | `(value) => bool \| string \| Error` | Custom validator |
| `description` | `string` | Documentation only |

---

## Available types

| Type | Description | Example input |
|---|---|---|
| `string` / `str` | Raw string | `"hello"` |
| `number` / `float` | Floating-point | `"3.14"` |
| `integer` / `int` | Integer (hex/octal/binary OK) | `"0xFF"` |
| `boolean` / `bool` | true/false/yes/no/1/0/on/off | `"yes"` |
| `array` | Comma-split (or custom separator) | `"a,b,c"` |
| `json` | `JSON.parse` | `'{"x":1}'` |
| `url` | Validates with `new URL()` | `"https://…"` |
| `email` | Basic RFC validation | `"user@host.com"` |
| `port` | Integer 0–65535 | `"8080"` |
| `hex` | Hex colour | `"#FF0000"` |
| `base64` | Decodes to UTF-8 string | `"aGVsbG8="` |
| `duration` | Returns milliseconds | `"5m"`, `"30s"`, `"500ms"` |

### Custom types

```js
const { registerType } = require('@sarmkadan/env-config');

registerType('semver', (value) => {
  if (!/^\d+\.\d+\.\d+/.test(value)) throw new TypeError(`${value} is not a semver`);
  return value;
});
```

---

## Variable expansion

Inside `.env` files you can reference other variables:

```dotenv
BASE_URL=https://api.example.com
AUTH_URL=${BASE_URL}/auth
USERS_URL=${BASE_URL}/users
```

Use `${VAR}` or `$VAR` syntax. Single-quoted values are never expanded.

---

## .env file syntax

```dotenv
# This is a comment

# Plain value
APP_NAME=my-service

# Export prefix is supported
export APP_VERSION=1.2.3

# Double-quoted (supports \n \t \\ \" and ${VAR} expansion)
GREETING="Hello, ${APP_NAME}!\nWelcome."

# Single-quoted (literal — no expansion, no escapes)
REGEX_PATTERN='^\d{4}-\d{2}-\d{2}$'

# Backtick (multiline literal)
SQL_QUERY=`SELECT *
FROM users
WHERE active = true`

# Inline comment (unquoted values only)
PORT=3000  # HTTP port

# Empty value
OPTIONAL_KEY=
```

---

## Error handling

```js
const { defineConfig, ValidationError } = require('@sarmkadan/env-config');

try {
  const config = defineConfig({
    DATABASE_URL: { type: 'url', required: true },
    PORT:         { type: 'port', min: 1024 },
  });
} catch (err) {
  if (err instanceof ValidationError) {
    console.error(err.message);
    // err.errors → [{ key: 'DATABASE_URL', message: '"DATABASE_URL" is required…' }, …]
    process.exit(1);
  }
  throw err;
}
```

---

## TypeScript

```ts
import { defineConfig, EnvConfig, ValidationError } from '@sarmkadan/env-config';

const config = defineConfig({
  PORT:    { type: 'port',    default: 3000 },
  DB_URL:  { type: 'url',     required: true },
  DEBUG:   { type: 'boolean', default: false },
} as const);

// config is typed: { PORT: number; DB_URL: string; DEBUG: boolean }
```

---

## License

MIT © [Vladyslav Zaiets](https://sarmkadan.com)
