<?php
/**
 * Settings → Reading as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * ReadingSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ReadingSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'reading';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-reading.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_READING;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Reading Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Options the app owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return [ 'show_on_front', 'page_on_front', 'page_for_posts', 'posts_per_page', 'posts_per_rss', 'rss_use_excerpt', 'blog_public' ];
	}

	/**
	 * The Reading options core keeps out of `/wp/v2/settings`. Stored as `'0'`/`'1'` strings.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
		return [
			'posts_per_rss'   => self::rest_integer( __( 'Syndication feeds show the most recent', 'admin-redesign-exploration' ) ),
			'rss_use_excerpt' => self::rest_string( __( 'For each post in a feed, include', 'admin-redesign-exploration' ), [ '0', '1' ] ),
			'blog_public'     => self::rest_string( __( 'Search engine visibility', 'admin-redesign-exploration' ), [ '0', '1' ] ),
		];
	}

	/**
	 * Sections and fields.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$pages = self::get_page_elements();

		return [
			'description' => __( 'What your homepage shows, how many posts a page holds, and what feeds and search engines get.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-reading-screen/',
			'sections'    => [
				[
					'id'          => 'homepage',
					'title'       => __( 'Homepage', 'admin-redesign-exploration' ),
					'description' => __( 'What visitors see first at your site’s address: your latest posts, or a page you choose, with the posts on a page of their own.', 'admin-redesign-exploration' ),
					'fields'      => [ 'show_on_front', [ 'page_on_front', 'page_for_posts' ] ],
				],
				[
					'id'          => 'posts',
					'title'       => __( 'Posts', 'admin-redesign-exploration' ),
					'description' => __( 'How many posts a page of your blog shows before it links to older ones.', 'admin-redesign-exploration' ),
					'fields'      => [ 'posts_per_page' ],
				],
				[
					'id'          => 'feeds',
					'title'       => __( 'Feeds', 'admin-redesign-exploration' ),
					'description' => __( 'What feed readers get from your site.', 'admin-redesign-exploration' ),
					'link'        => [
						'text' => __( 'Learn about feeds', 'admin-redesign-exploration' ),
						'url'  => 'https://developer.wordpress.org/advanced-administration/wordpress/feeds/',
					],
					'fields'      => [ 'posts_per_rss', 'rss_use_excerpt' ],
				],
				[
					'id'          => 'visibility',
					'title'       => __( 'Search engines', 'admin-redesign-exploration' ),
					'description' => __( 'Whether search engines are asked to leave your site out. It is up to each search engine to honor the request.', 'admin-redesign-exploration' ),
					'fields'      => [ 'blog_public' ],
				],
			],
			'fields'      => [
				[
					'id'       => 'show_on_front',
					'label'    => __( 'Your homepage displays', 'admin-redesign-exploration' ),
					'type'     => 'radio',
					'elements' => [
						[
							'value' => 'posts',
							'label' => __( 'Your latest posts', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'page',
							'label' => __( 'A static page', 'admin-redesign-exploration' ),
						],
					],
				],
				[
					'id'          => 'page_on_front',
					'label'       => __( 'Homepage', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'valueType'   => 'integer',
					'elements'    => $pages,
					'visibleWhen' => [
						'field'  => 'show_on_front',
						'equals' => 'page',
					],
				],
				[
					'id'          => 'page_for_posts',
					'label'       => __( 'Posts page', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'valueType'   => 'integer',
					'elements'    => $pages,
					'visibleWhen' => [
						'field'  => 'show_on_front',
						'equals' => 'page',
					],
				],
				[
					'id'          => 'posts_per_page',
					'label'       => __( 'Blog pages show at most', 'admin-redesign-exploration' ),
					'description' => __( 'Posts per page.', 'admin-redesign-exploration' ),
					'type'        => 'integer',
				],
				[
					'id'          => 'posts_per_rss',
					'label'       => __( 'Feeds show the most recent', 'admin-redesign-exploration' ),
					'description' => __( 'Items per feed.', 'admin-redesign-exploration' ),
					'type'        => 'integer',
				],
				[
					'id'       => 'rss_use_excerpt',
					'label'    => __( 'For each post in a feed, include', 'admin-redesign-exploration' ),
					'type'     => 'radio',
					'elements' => [
						[
							'value' => '0',
							'label' => __( 'Full text', 'admin-redesign-exploration' ),
						],
						[
							'value' => '1',
							'label' => __( 'Excerpt', 'admin-redesign-exploration' ),
						],
					],
				],
				[
					'id'          => 'blog_public',
					'label'       => __( 'Discourage search engines from indexing this site', 'admin-redesign-exploration' ),
					'description' => __( 'Asks search engines not to list the site. Visitors can still reach it.', 'admin-redesign-exploration' ),
					'type'        => 'boolean',
					'map'         => [
						'on'  => '0',
						'off' => '1',
					],
				],
			],
		];
	}
}
