#!/usr/bin/env bash
#
# Copies the installable plugin (sources, PHP and the built dist/) into a directory.
# Run `npm run build` first. Usage: bin/package.sh <destination>
set -euo pipefail

dest="${1:?Usage: bin/package.sh <destination>}"
root="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -f "$root/dist/build.php" ]; then
	echo "dist/ is missing: run npm run build first." >&2
	exit 1
fi

mkdir -p "$dest"

# Everything a site needs at runtime; development files stay on main.
rsync -a --delete \
	--exclude '.git' \
	--exclude '.changeset' \
	--exclude '.github' \
	--exclude '.gitignore' \
	--exclude '.npmrc' \
	--exclude '.nvmrc' \
	--exclude '.wp-env.json' \
	--exclude '_playground' \
	--exclude 'bin' \
	--exclude 'docs' \
	--exclude 'node_modules' \
	--exclude 'package.json' \
	--exclude 'package-lock.json' \
	--exclude 'vite.config.ts' \
	--exclude 'dist/dev-server.php' \
	--exclude 'dist/wp-vite-dev-server' \
	"$root/" "$dest/"
