import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BASE_URL, CHROMIUM_ARGS, SCHEMES } from '../screens.mjs';

/** Logs in once as each scheme's seeded user and keeps the cookies in tests/visual/.auth/. */
export default async function login() {
	mkdirSync( 'tests/visual/.auth', { recursive: true } );
	const browser = await chromium.launch( { args: CHROMIUM_ARGS } );
	for ( const scheme of Object.keys( SCHEMES ) ) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( `${ BASE_URL }/wp-login.php` );
		await page.fill( '#user_login', `scheme-${ scheme }` );
		await page.fill( '#user_pass', 'password' );
		await Promise.all( [ page.waitForURL( /\/wp-admin\// ), page.click( '#wp-submit' ) ] );
		await context.storageState( { path: `tests/visual/.auth/${ scheme }.json` } );
		await context.close();
	}
	await browser.close();
}
