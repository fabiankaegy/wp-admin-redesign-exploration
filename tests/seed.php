<?php
/**
 * Seeds a wp-env site with the same content every time, for the visual check and the load timings.
 *
 * Run: npm run seed  (wp eval-file tests/seed.php inside wp-env's cli container)
 *
 * It empties the site first, so a second run gives the same IDs, titles, dates and counts.
 * Everything is derived from mt_srand( 42 ) and fixed dates; nothing reads the clock.
 *
 * - Options that leak into screenshots: site title, timezone, date format, avatars off
 *   (avatars would load from gravatar.com).
 * - One administrator per colour scheme the plugin offers (`scheme-<id>`, password `password`),
 *   so each scheme logs in as its own user and the check never changes a shared preference.
 * - 300 posts, 120 pages (some nested), 12 categories, 20 tags, 6 authors, 80 comments and
 *   24 generated images.
 *
 * @package AdminRedesign
 */

// phpcs:disable WordPress.WP.AlternativeFunctions, WordPress.DB.DirectDatabaseQuery

if ( ! defined( 'WP_CLI' ) ) {
	exit;
}

global $wpdb;

mt_srand( 42 );

const SEED_SCHEMES = [ 'modern', 'redesign-paper', 'redesign-stone', 'redesign-night', 'redesign-slate' ];

$words = explode( ' ', 'archive autumn bridge canvas harbour lantern meadow orbit paper quiet river signal summit timber velvet window atlas ember fable glacier hollow island juniper kettle ledger marble north orchard pebble quarry ribbon saffron thistle umber vessel willow yonder zephyr' );

$pick = static function ( int $count ) use ( $words ): string {
	$out = [];
	for ( $i = 0; $i < $count; $i++ ) {
		$out[] = $words[ mt_rand( 0, count( $words ) - 1 ) ];
	}
	return implode( ' ', $out );
};

$paragraphs = static function ( int $count ) use ( $pick ): string {
	$out = '';
	for ( $i = 0; $i < $count; $i++ ) {
		$out .= "<!-- wp:paragraph -->\n<p>" . ucfirst( $pick( mt_rand( 24, 48 ) ) ) . ".</p>\n<!-- /wp:paragraph -->\n\n";
	}
	return $out;
};

// A fixed point in time; every date below counts back from it.
$epoch = strtotime( '2026-06-01 09:00:00 UTC' );

$date = static function ( int $seconds_back ) use ( $epoch ): string {
	return gmdate( 'Y-m-d H:i:s', $epoch - $seconds_back );
};

// Start from nothing: content, terms, uploads and every user but the admin.
WP_CLI::runcommand( 'site empty --uploads --yes', [ 'return' => true ] );
foreach ( get_users( [ 'exclude' => [ 1 ], 'fields' => 'ID' ] ) as $user_id ) {
	wp_delete_user( (int) $user_id, 1 );
}
$wpdb->query( "ALTER TABLE {$wpdb->posts} AUTO_INCREMENT = 1" );
$wpdb->query( "ALTER TABLE {$wpdb->comments} AUTO_INCREMENT = 1" );
$wpdb->query( "ALTER TABLE {$wpdb->terms} AUTO_INCREMENT = 1" );
$wpdb->query( "ALTER TABLE {$wpdb->term_taxonomy} AUTO_INCREMENT = 1" );
$wpdb->query( "ALTER TABLE {$wpdb->users} AUTO_INCREMENT = 2" );

foreach (
	[
		'blogname'        => 'Admin Redesign',
		'blogdescription' => 'Seeded for the visual check',
		'timezone_string' => 'UTC',
		'gmt_offset'      => 0,
		'date_format'     => 'F j, Y',
		'time_format'     => 'g:i a',
		'show_avatars'    => 0,
		'admin_email'     => 'admin@example.com',
		// Keeps uploads out of a dated folder named after the day the seed ran.
		'uploads_use_yearmonth_folders' => 0,
	] as $option => $value
) {
	update_option( $option, $value );
}
delete_option( 'new_admin_email' );

/*
 * The same plugins and themes everywhere. Each WordPress download bundles its own set (the
 * release zip CI installs ships Akismet and three default themes, a local wp-env can hold more),
 * and the Plugins and Themes screens list whatever is installed. Keep this plugin and Hello Dolly,
 * and the active theme with the three current defaults.
 */
require_once ABSPATH . 'wp-admin/includes/plugin.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/theme.php';

// The checkout's folder name varies (worktrees), so match this plugin by its main file.
foreach ( array_keys( get_plugins() ) as $plugin_file ) {
	if ( 'admin-redesign-exploration.php' !== basename( $plugin_file ) && 'hello.php' !== $plugin_file ) {
		deactivate_plugins( $plugin_file, true );
		delete_plugins( [ $plugin_file ] );
	}
}

$keep_themes = [ get_stylesheet(), get_template(), 'twentytwentyfive', 'twentytwentyfour', 'twentytwentythree' ];
foreach ( array_keys( wp_get_themes() ) as $stylesheet ) {
	if ( ! in_array( $stylesheet, $keep_themes, true ) ) {
		delete_theme( $stylesheet );
	}
}

wp_update_user(
	[
		'ID'           => 1,
		'user_email'   => 'admin@example.com',
		'display_name' => 'admin',
		'first_name'   => '',
		'last_name'    => '',
	]
);
update_user_meta( 1, 'admin_color', 'modern' );
$wpdb->update( $wpdb->users, [ 'user_registered' => $date( 500 * DAY_IN_SECONDS ) ], [ 'ID' => 1 ] );

// One administrator per scheme.
foreach ( SEED_SCHEMES as $scheme ) {
	$user_id = wp_insert_user(
		[
			'user_login'      => 'scheme-' . $scheme,
			'user_pass'       => 'password',
			'user_email'      => 'scheme-' . $scheme . '@example.com',
			'display_name'    => 'Scheme ' . $scheme,
			'role'            => 'administrator',
			'user_registered' => $date( 400 * DAY_IN_SECONDS ),
		]
	);
	update_user_meta( $user_id, 'admin_color', $scheme );
}

// Authors.
$authors = [ 1 ];
foreach ( [ 'Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson', 'Edsger Dijkstra', 'Margaret Hamilton' ] as $i => $name ) {
	[ $first, $last ] = explode( ' ', $name );
	$authors[]        = wp_insert_user(
		[
			'user_login'      => strtolower( $first ),
			'user_pass'       => 'password',
			'user_email'      => strtolower( $first ) . '@example.com',
			'first_name'      => $first,
			'last_name'       => $last,
			'display_name'    => $name,
			'role'            => 0 === $i % 3 ? 'editor' : 'author',
			'user_registered' => $date( ( 300 - $i ) * DAY_IN_SECONDS ),
		]
	);
}

// Terms.
$categories = [];
foreach ( [ 'News', 'Features', 'Opinion', 'Reviews', 'Guides', 'Interviews', 'Travel', 'Food', 'Science', 'Design', 'Culture', 'Sport' ] as $name ) {
	$term                = wp_insert_term( $name, 'category', [ 'description' => ucfirst( $pick( 8 ) ) . '.' ] );
	$categories[ $name ] = $term['term_id'];
}
$tags = [];
for ( $i = 0; $i < 20; $i++ ) {
	$term   = wp_insert_term( $words[ $i ] . ' ' . $words[ $i + 10 ], 'post_tag' );
	$tags[] = $term['term_id'];
}

// Images: flat colour blocks drawn with GD, so they look the same on every machine.
require_once ABSPATH . 'wp-admin/includes/image.php';
$uploads = wp_upload_dir();
$images  = [];
for ( $i = 0; $i < 24; $i++ ) {
	$im = imagecreatetruecolor( 1200, 800 );
	imagefill( $im, 0, 0, imagecolorallocate( $im, mt_rand( 40, 220 ), mt_rand( 40, 220 ), mt_rand( 40, 220 ) ) );
	imagefilledrectangle( $im, 0, 520, 1200, 800, imagecolorallocate( $im, mt_rand( 20, 120 ), mt_rand( 20, 120 ), mt_rand( 20, 120 ) ) );
	imagefilledellipse( $im, mt_rand( 200, 1000 ), mt_rand( 150, 400 ), 220, 220, imagecolorallocate( $im, 250, 240, 200 ) );
	$file = trailingslashit( $uploads['path'] ) . sprintf( 'seed-%02d.png', $i + 1 );
	imagepng( $im, $file );
	imagedestroy( $im );

	$id = wp_insert_attachment(
		[
			'post_title'     => ucfirst( $pick( 2 ) ),
			'post_mime_type' => 'image/png',
			'post_status'    => 'inherit',
			'post_author'    => $authors[ $i % count( $authors ) ],
			'post_date'      => $date( $i * 3 * DAY_IN_SECONDS ),
			'post_date_gmt'  => $date( $i * 3 * DAY_IN_SECONDS ),
		],
		$file
	);
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $file ) );
	update_post_meta( $id, '_wp_attachment_image_alt', $pick( 4 ) );
	$images[] = $id;
}

// Posts: newest first by ID too, every 7 hours back from the epoch.
$statuses = [ 'publish', 'publish', 'publish', 'publish', 'publish', 'publish', 'draft', 'pending', 'future', 'private' ];
for ( $i = 0; $i < 300; $i++ ) {
	$status  = $statuses[ $i % count( $statuses ) ];
	$seconds = ( 300 - $i ) * 7 * HOUR_IN_SECONDS;
	$when    = 'future' === $status ? gmdate( 'Y-m-d H:i:s', $epoch + 400 * DAY_IN_SECONDS + $i * HOUR_IN_SECONDS ) : $date( $seconds );
	$post_id = wp_insert_post(
		[
			'post_title'    => ucfirst( $pick( mt_rand( 3, 7 ) ) ),
			'post_content'  => $paragraphs( mt_rand( 2, 5 ) ),
			'post_excerpt'  => 0 === $i % 4 ? ucfirst( $pick( 14 ) ) . '.' : '',
			'post_status'   => $status,
			'post_author'   => $authors[ mt_rand( 0, count( $authors ) - 1 ) ],
			'post_date'     => $when,
			'post_date_gmt' => $when,
			'post_category' => [ array_values( $categories )[ mt_rand( 0, count( $categories ) - 1 ) ] ],
			'tags_input'    => [ $tags[ mt_rand( 0, 19 ) ], $tags[ mt_rand( 0, 19 ) ] ],
		]
	);
	if ( 0 === $i % 3 ) {
		set_post_thumbnail( $post_id, $images[ mt_rand( 0, count( $images ) - 1 ) ] );
	}
	if ( 0 === $i % 25 ) {
		stick_post( $post_id );
	}
}

// Pages, a third of them nested under one of the first ten.
$parents = [];
for ( $i = 0; $i < 120; $i++ ) {
	$when      = $date( ( 120 - $i ) * 13 * HOUR_IN_SECONDS );
	$parent    = $i >= 10 && 0 === $i % 3 ? $parents[ mt_rand( 0, 9 ) ] : 0;
	$parents[] = wp_insert_post(
		[
			'post_type'     => 'page',
			'post_title'    => ucfirst( $pick( mt_rand( 1, 4 ) ) ),
			'post_content'  => $paragraphs( mt_rand( 1, 3 ) ),
			'post_status'   => 0 === $i % 9 ? 'draft' : 'publish',
			'post_author'   => $authors[ mt_rand( 0, count( $authors ) - 1 ) ],
			'post_parent'   => $parent,
			'menu_order'    => $i,
			'post_date'     => $when,
			'post_date_gmt' => $when,
		]
	);
}

// Comments on the newest published posts.
$commented = get_posts(
	[
		'post_status' => 'publish',
		'numberposts' => 20,
		'fields'      => 'ids',
		'orderby'     => 'ID',
		'order'       => 'DESC',
	]
);
for ( $i = 0; $i < 80; $i++ ) {
	$when = $date( $i * 5 * HOUR_IN_SECONDS );
	wp_insert_comment(
		[
			'comment_post_ID'      => $commented[ $i % count( $commented ) ],
			'comment_author'       => ucfirst( $words[ mt_rand( 0, count( $words ) - 1 ) ] ) . ' ' . ucfirst( $words[ mt_rand( 0, count( $words ) - 1 ) ] ),
			'comment_author_email' => 'reader' . $i . '@example.com',
			'comment_author_IP'    => '127.0.0.1',
			'comment_content'      => ucfirst( $pick( mt_rand( 8, 30 ) ) ) . '.',
			'comment_approved'     => 0 === $i % 7 ? '0' : '1',
			'comment_date'         => $when,
			'comment_date_gmt'     => $when,
		]
	);
}

// Remembered views and saved filters live in user meta; start every scheme user clean.
$wpdb->query( "DELETE FROM {$wpdb->usermeta} WHERE meta_key LIKE '{$wpdb->prefix}persisted_preferences' OR meta_key = 'admin_redesign_saved_filters'" );

wp_cache_flush();

WP_CLI::success( 'Seeded: 300 posts, 120 pages, 24 images, 80 comments, ' . count( SEED_SCHEMES ) . ' scheme users.' );
