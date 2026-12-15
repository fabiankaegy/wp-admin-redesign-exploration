import { test, expect } from '@playwright/test';
import { READY, SCHEMES, SCREENS } from '../screens.mjs';

// Every boot screen in every colour scheme the plugin offers, against committed baselines.
// Content comes from tests/seed.php, so a difference is the plugin's, not the data's.

// Things that change on their own: the version badge, dates, and the two screens that report on
// the environment rather than the plugin (Site Health's checks, the Updates screen's versions).
// In the split view's preview, a post's own date comes from the seed and stays, but a query loop's
// dates can be relative ("6 months ago") and move with the clock, so those are masked.
const mask = ( page, name ) => [
	page.locator( '.admin-redesign-version-badge, time' ),
	page.frameLocator( '.admin-redesign__preview iframe' ).locator( '.wp-block-post-template .wp-block-post-date' ),
	...( {
		'site-health': [ page.locator( '.admin-redesign-boot-content' ) ],
		updates: [ page.locator( '.admin-redesign-boot-content, .admin-redesign-boot-header__subtitle' ) ],
		// The approve URL carries the site's own address, which differs between environments.
		'authorize-application': [ page.locator( '.admin-redesign-authorize__url' ) ],
		// The file's URL has the site's port in it, which differs between machines and CI.
		'attachment-edit': [ page.locator( '.admin-redesign-attachment__details input[readonly]' ) ],
	}[ name ] ?? [] ),
];

// Still loading. Spinners stop with animations disabled, so a screenshot alone can't tell.
const BUSY = '.components-spinner, [class*="loading-indicator"]';

for ( const [ scheme, chrome ] of Object.entries( SCHEMES ) ) {
	test.describe( scheme, () => {
		test.use( { storageState: `tests/visual/.auth/${ scheme }.json` } );

		for ( const [ name, path ] of Object.entries( SCREENS ) ) {
			test( name, async ( { page } ) => {
				// Only the local site: anything else (avatars, feeds) would differ by network.
				await page.route( ( url ) => url.hostname !== 'localhost', ( route ) => route.abort() );
				await page.goto( `/wp-admin/${ path }` );
				await page.locator( READY ).first().waitFor();
				await expect( page.locator( BUSY ) ).toHaveCount( 0 );
				if ( name === 'posts-split' ) {
					const preview = page.frameLocator( '.admin-redesign__preview iframe' );
					await preview.locator( '.wp-block-post-title' ).first().waitFor();
					await expect( preview.locator( BUSY ) ).toHaveCount( 0 );
				}
				await page.evaluate( () => document.fonts.ready );

				// Soft, so a failing screenshot still runs the scheme check below.
				await expect.soft( page ).toHaveScreenshot( [ scheme, `${ name }.png` ], { mask: mask( page, name ) } );

				// Scheme-agnostic: a scheme with light chrome draws no slab of near-black inside the
				// content area, and one with dark chrome no slab of near-white in the chrome.
				const kind = chrome === 'light' ? 'dark-in-content' : 'light-in-chrome';
				const slab = await findSlab( page, kind );
				const what = kind === 'dark-in-content' ? 'A near-black area in the content' : 'A near-white area in the chrome';
				expect( slab, slab && `${ what } of a ${ chrome } scheme: ${ slab.width }×${ slab.height }px at ${ slab.x },${ slab.y }` ).toBeNull();
			} );
		}
	} );
}

/**
 * Looks for a large solid area of near-black (or near-white) pixels in the content area (or in the
 * chrome around it), ignoring images, iframes and video, which show the site's own content.
 *
 * Works on 4px cells: a cell counts when every pixel in it is near-black (or near-white), so text
 * never adds up to a slab, and a bar a few pixels wide still does. Returns the largest connected
 * run of such cells as a rectangle when it covers more than 3000px², or null.
 *
 * @param {import('@playwright/test').Page} page
 * @param {'dark-in-content'|'light-in-chrome'} kind
 */
async function findSlab( page, kind ) {
	const png = ( await page.screenshot( { animations: 'disabled', caret: 'hide' } ) ).toString( 'base64' );

	return page.evaluate(
		async ( { png, kind } ) => {
			const img = new Image();
			img.src = `data:image/png;base64,${ png }`;
			await img.decode();
			const { width, height } = img;
			const canvas = document.createElement( 'canvas' );
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext( '2d' );
			ctx.drawImage( img, 0, 0 );
			const px = ctx.getImageData( 0, 0, width, height ).data;

			const rect = ( el ) => el.getBoundingClientRect();
			const inside = ( r, x, y ) => x >= r.left && x < r.right && y >= r.top && y < r.bottom;
			// The boot stage: the rounded surface a boot page draws in, side panels included.
			const page = document.querySelector( '.admin-redesign-boot' );
			const content = rect( page.closest( '[class*="__stage"]' ) ?? page );
			const exempt = [ ...document.querySelectorAll( 'img, iframe, video, canvas, picture' ) ].map( rect );
			const match =
				kind === 'dark-in-content'
					? ( r, g, b ) => Math.max( r, g, b ) < 50
					: ( r, g, b ) => Math.min( r, g, b ) > 215;

			const CELL = 4;
			const cols = Math.floor( width / CELL );
			const rows = Math.floor( height / CELL );
			const hit = new Uint8Array( cols * rows );
			for ( let cy = 0; cy < rows; cy++ ) {
				for ( let cx = 0; cx < cols; cx++ ) {
					const x = cx * CELL + CELL / 2;
					const y = cy * CELL + CELL / 2;
					const inContent = inside( content, x, y );
					if ( ( kind === 'dark-in-content' ) !== inContent || exempt.some( ( r ) => inside( r, x, y ) ) ) {
						continue;
					}
					let all = true;
					for ( let dy = 0; dy < CELL && all; dy++ ) {
						for ( let dx = 0; dx < CELL && all; dx++ ) {
							const i = ( ( cy * CELL + dy ) * width + cx * CELL + dx ) * 4;
							all = match( px[ i ], px[ i + 1 ], px[ i + 2 ] );
						}
					}
					hit[ cy * cols + cx ] = all ? 1 : 0;
				}
			}

			// The largest 4-connected run of matching cells.
			let worst = null;
			const seen = new Uint8Array( cols * rows );
			for ( let start = 0; start < hit.length; start++ ) {
				if ( ! hit[ start ] || seen[ start ] ) {
					continue;
				}
				const stack = [ start ];
				seen[ start ] = 1;
				let n = 0;
				let x0 = cols;
				let y0 = rows;
				let x1 = 0;
				let y1 = 0;
				while ( stack.length ) {
					const c = stack.pop();
					const cx = c % cols;
					const cy = ( c - cx ) / cols;
					n++;
					x0 = Math.min( x0, cx );
					y0 = Math.min( y0, cy );
					x1 = Math.max( x1, cx );
					y1 = Math.max( y1, cy );
					for ( const next of [ cx > 0 && c - 1, cx < cols - 1 && c + 1, cy > 0 && c - cols, cy < rows - 1 && c + cols ] ) {
						if ( next !== false && hit[ next ] && ! seen[ next ] ) {
							seen[ next ] = 1;
							stack.push( next );
						}
					}
				}
				const area = n * CELL * CELL;
				if ( area > 3000 && ( ! worst || area > worst.area ) ) {
					worst = { area, x: x0 * CELL, y: y0 * CELL, width: ( x1 - x0 + 1 ) * CELL, height: ( y1 - y0 + 1 ) * CELL };
				}
			}
			return worst;
		},
		{ png, kind }
	);
}
