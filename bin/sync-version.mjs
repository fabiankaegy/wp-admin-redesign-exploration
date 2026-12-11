#!/usr/bin/env node
/**
 * Copies the version from package.json (which `changeset version` bumps) into the plugin header
 * and the ADMIN_REDESIGN_VERSION constant, so WordPress and the asset fallbacks report it too.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const file = new URL('admin-redesign-exploration.php', root);
const before = readFileSync(file, 'utf8');

const after = before
	.replace(/^(\s*\*\s*Version:\s*).+$/m, `$1${version}`)
	.replace(/define\(\s*'ADMIN_REDESIGN_VERSION',\s*'[^']*'\s*\)/, `define( 'ADMIN_REDESIGN_VERSION', '${version}' )`);

if (!after.includes(`Version:           ${version}`) || !after.includes(`'ADMIN_REDESIGN_VERSION', '${version}'`)) {
	console.error(`Could not set version ${version} in admin-redesign-exploration.php.`);
	process.exit(1);
}

writeFileSync(file, after);
console.log(`Plugin version set to ${version}.`);
