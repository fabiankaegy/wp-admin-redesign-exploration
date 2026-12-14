/**
 * Cold-load timings for every boot screen: a report, not a pass/fail check.
 *
 *   npm run perf:timing                 # 5 runs per screen
 *   RUNS=9 LATENCY=150 npm run perf:timing
 *
 * Each run is a fresh browser context (empty HTTP cache and sessionStorage), logged in as the
 * seeded Default-scheme user. It reports medians, in milliseconds from navigation start:
 * - ttfb: the HTML's first byte;
 * - dcl: DOMContentLoaded;
 * - ready: the first row, card, field or settings section (`READY` in tests/screens.mjs);
 * - requests: everything the page fetched by then.
 *
 * LATENCY adds that many milliseconds of round trip to every request (Chrome's network
 * emulation), to model a remote server. Turn SCRIPT_DEBUG off first, or the numbers measure
 * unminified scripts: npx wp-env run cli wp config set SCRIPT_DEBUG false --raw
 */
import { chromium } from '@playwright/test';
import { BASE_URL, CHROMIUM_ARGS, READY, SCREENS } from '../screens.mjs';

const RUNS = Number( process.env.RUNS || 5 );
const LATENCY = Number( process.env.LATENCY || 0 );

// Stamps the first moment a READY element is in the document.
const WATCH = `(() => {
	const check = () => {
		if ( ! window.__ready && document.querySelector( ${ JSON.stringify( READY ) } ) ) {
			window.__ready = performance.now();
		}
	};
	new MutationObserver( check ).observe( document, { subtree: true, childList: true } );
})();`;

const median = ( values ) => {
	const sorted = values.filter( Number.isFinite ).sort( ( a, b ) => a - b );
	return sorted.length ? Math.round( sorted[ Math.floor( sorted.length / 2 ) ] ) : NaN;
};

const browser = await chromium.launch( { args: CHROMIUM_ARGS } );

const login = await browser.newContext();
const loginPage = await login.newPage();
await loginPage.goto( `${ BASE_URL }/wp-login.php` );
await loginPage.fill( '#user_login', 'scheme-modern' );
await loginPage.fill( '#user_pass', 'password' );
await Promise.all( [ loginPage.waitForURL( /\/wp-admin\// ), loginPage.click( '#wp-submit' ) ] );
const storageState = await login.storageState();
await login.close();

async function load( path ) {
	const context = await browser.newContext( { storageState, viewport: { width: 1440, height: 900 } } );
	await context.addInitScript( WATCH );
	const page = await context.newPage();
	if ( LATENCY ) {
		const cdp = await context.newCDPSession( page );
		await cdp.send( 'Network.emulateNetworkConditions', { offline: false, latency: LATENCY, downloadThroughput: -1, uploadThroughput: -1 } );
	}
	await page.goto( `${ BASE_URL }/wp-admin/${ path }` );
	await page.waitForFunction( () => window.__ready, null, { timeout: 30_000 } );
	const timing = await page.evaluate( () => {
		const nav = performance.getEntriesByType( 'navigation' )[ 0 ];
		return {
			ttfb: nav.responseStart,
			dcl: nav.domContentLoadedEventEnd,
			ready: window.__ready,
			requests: performance.getEntriesByType( 'resource' ).filter( ( r ) => r.startTime <= window.__ready ).length + 1,
		};
	} );
	await context.close();
	return timing;
}

console.log( `Cold load, median of ${ RUNS }${ LATENCY ? `, ${ LATENCY }ms added round trip` : '' }. ${ BASE_URL }\n` );
console.log( `${ 'screen'.padEnd( 26 ) }${ 'ttfb'.padStart( 7 ) }${ 'dcl'.padStart( 7 ) }${ 'ready'.padStart( 7 ) }${ 'requests'.padStart( 10 ) }` );

for ( const [ name, path ] of Object.entries( SCREENS ) ) {
	await load( path ); // Warms the server (opcache, object cache); not counted.
	const runs = [];
	for ( let i = 0; i < RUNS; i++ ) {
		runs.push( await load( path ) );
	}
	const m = ( key ) => String( median( runs.map( ( r ) => r[ key ] ) ) );
	console.log( `${ name.padEnd( 26 ) }${ m( 'ttfb' ).padStart( 7 ) }${ m( 'dcl' ).padStart( 7 ) }${ m( 'ready' ).padStart( 7 ) }${ m( 'requests' ).padStart( 10 ) }` );
}

await browser.close();
