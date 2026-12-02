// Copies the canonical OpenAPI spec (served at /api/docs) to docs/03-api/openapi.yaml.
// A test asserts both files are identical, so the documentation cannot drift from the server.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, '../src/docs/openapi.yaml');
const target = resolve(here, '../../docs/03-api/openapi.yaml');
mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log(`Exported ${source} -> ${target}`);
