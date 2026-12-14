import { defineConfig } from '@playwright/test';
import { BASE_URL, CHROMIUM_ARGS } from './tests/screens.mjs';

// The visual check. Run it through bin/playwright.sh (`npm run test:visual`), so screenshots come
// from the same Linux browser as the committed baselines.
export default defineConfig( {
	testDir: 'tests/visual',
	snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
	outputDir: 'test-results',
	globalSetup: './tests/visual/login.mjs',
	fullyParallel: true,
	forbidOnly: !! process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [ [ 'list' ], [ 'html', { open: 'never' } ] ] : 'list',
	expect: {
		// The split view's preview takes a few seconds to settle under parallel load.
		timeout: 15_000,
		toHaveScreenshot: {
			animations: 'disabled',
			caret: 'hide',
			// Same image, same browser: anything above a few hundred pixels is a real change.
			maxDiffPixelRatio: 0.001,
		},
	},
	use: {
		baseURL: BASE_URL,
		viewport: { width: 1440, height: 900 },
		launchOptions: { args: CHROMIUM_ARGS },
		trace: 'retain-on-failure',
	},
} );
