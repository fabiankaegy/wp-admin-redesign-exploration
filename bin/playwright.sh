#!/usr/bin/env bash
# Runs a command in Playwright's Linux image, on the running wp-env's Docker network.
#
#   bin/playwright.sh npx playwright test
#
# Screenshots then render with the same browser and fonts on every machine and in CI, so one set
# of baselines serves all of them. PLAYWRIGHT_PLATFORM=linux/amd64 (the visual check's npm scripts
# set it) pins the image to GitHub's runners' architecture; on Apple silicon that runs emulated. Chromium maps `localhost` to the WordPress container, so the
# site's own URLs (http://localhost:<port>) work from inside the image.
set -euo pipefail

image="mcr.microsoft.com/playwright:v$(node -p "require('@playwright/test/package.json').version")-noble"
url="$(npx wp-env run cli wp option get siteurl 2>/dev/null)"
project="$(docker ps --filter "publish=${url##*:}" --format '{{.Label "com.docker.compose.project"}}' | head -n 1)"

if [ -z "$project" ]; then
	echo "No running wp-env serves $url. Run: npm run wp-env start" >&2
	exit 1
fi

exec docker run --rm --init --ipc=host ${PLAYWRIGHT_PLATFORM:+--platform "$PLAYWRIGHT_PLATFORM"} \
	--network "${project}_default" \
	-v "$PWD":/work -w /work \
	-e WP_BASE_URL="$url" -e WP_HOST_RULES="MAP localhost wordpress:80" -e CI -e RUNS -e LATENCY \
	"$image" "$@"
