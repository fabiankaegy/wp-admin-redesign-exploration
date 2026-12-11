#!/usr/bin/env bash
#
# Tags the version in package.json and publishes a GitHub Release with the installable zip, unless
# that tag already exists. Run by the Release workflow on main after `npm run build`, once there
# are no pending changesets (the "Version Packages" pull request has been merged).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

version="$(node -p "require('./package.json').version")"
tag="v${version}"
slug="admin-redesign-exploration"

if git ls-remote --exit-code --tags origin "refs/tags/${tag}" >/dev/null; then
	echo "${tag} is already released."
	exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The installable plugin, in a folder named after the plugin so WordPress installs it there.
bin/package.sh "${work}/${slug}"
(cd "$work" && zip -qr "${slug}-${version}.zip" "$slug")

# This version's section of CHANGELOG.md: from its heading to the next one.
awk -v v="$version" '
	$0 == "## " v { found = 1; next }
	found && /^## / { exit }
	found { print }
' CHANGELOG.md > "${work}/notes.md" 2>/dev/null || true

if [ ! -s "${work}/notes.md" ]; then
	echo "No changelog entry for ${version}." > "${work}/notes.md"
fi

gh release create "$tag" "${work}/${slug}-${version}.zip" \
	--title "$tag" \
	--notes-file "${work}/notes.md" \
	--target "$(git rev-parse HEAD)"
