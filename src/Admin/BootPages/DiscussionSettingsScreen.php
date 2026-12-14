<?php
/**
 * Settings → Discussion as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * Core exposes two of the screen's 25 options over REST; the rest are registered here, in the
 * `discussion` group, as the types they are stored as. The default avatars come through
 * core's `avatar_defaults` filter, so one a plugin adds is listed too. `default_avatar_select`,
 * which filters the classic screen's radio markup itself, has no equivalent here.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * DiscussionSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class DiscussionSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Boolean options, stored `'1'` / `''`.
	 *
	 * @var string[]
	 */
	private const BOOLEANS = [
		'default_pingback_flag',
		'require_name_email',
		'comment_registration',
		'close_comments_for_old_posts',
		'show_comments_cookies_opt_in',
		'thread_comments',
		'page_comments',
		'comments_notify',
		'moderation_notify',
		'wp_notes_notify',
		'comment_moderation',
		'comment_previously_approved',
		'show_avatars',
	];

	/**
	 * Integer options.
	 *
	 * @var string[]
	 */
	private const INTEGERS = [ 'close_comments_days_old', 'thread_comments_depth', 'comments_per_page', 'comment_max_links' ];

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'discussion';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-discussion.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_DISCUSSION;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Discussion Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Slots core prints inside its own table.
	 *
	 * @return string[]
	 */
	protected function inline_slots(): array {
		return [ 'default', 'avatars' ];
	}

	/**
	 * Options the app owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return array_merge(
			self::BOOLEANS,
			self::INTEGERS,
			[ 'default_ping_status', 'default_comment_status', 'default_comments_page', 'comment_order', 'moderation_keys', 'disallowed_keys', 'avatar_rating', 'avatar_default' ]
		);
	}

	/**
	 * The Discussion options core keeps out of `/wp/v2/settings`.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
		$settings = [];

		foreach ( self::BOOLEANS as $option ) {
			$settings[ $option ] = self::rest_boolean( $option );
		}

		foreach ( self::INTEGERS as $option ) {
			$settings[ $option ] = self::rest_integer( $option );
		}

		$settings['default_comments_page'] = self::rest_string( 'default_comments_page', [ 'newest', 'oldest' ] );
		$settings['comment_order']         = self::rest_string( 'comment_order', [ 'asc', 'desc' ] );
		$settings['moderation_keys']       = self::rest_string( 'moderation_keys' );
		$settings['disallowed_keys']       = self::rest_string( 'disallowed_keys' );
		$settings['avatar_rating']         = self::rest_string( 'avatar_rating', [ 'G', 'PG', 'R', 'X' ] );
		$settings['avatar_default']        = self::rest_string( 'avatar_default' );

		return $settings;
	}

	/**
	 * Sections and fields.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$depths = [];

		for ( $depth = 2, $max = (int) apply_filters( 'thread_comments_depth_max', 10 ); $depth <= $max; $depth++ ) { // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own filter.
			$depths[] = [
				'value' => $depth,
				/* translators: %d: number of levels. */
				'label' => sprintf( __( '%d levels deep', 'admin-redesign-exploration' ), $depth ),
			];
		}

		$avatars = [];

		$avatar_defaults = [
			'mystery'          => __( 'Mystery Person' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own strings, from options-discussion.php.
			'blank'            => __( 'Blank' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'gravatar_default' => __( 'Gravatar Logo' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'identicon'        => __( 'Identicon (Generated)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'wavatar'          => __( 'Wavatar (Generated)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'monsterid'        => __( 'MonsterID (Generated)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'retro'            => __( 'Retro (Generated)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
			'robohash'         => __( 'RoboHash (Generated)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain
		];

		foreach ( (array) apply_filters( 'avatar_defaults', $avatar_defaults ) as $value => $label ) { // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own filter.
			$avatars[] = [
				'value' => (string) $value,
				'label' => wp_strip_all_tags( (string) $label ),
			];
		}

		$toggle = static function ( string $id, string $label, string $description = '' ): array {
			return array_filter(
				[
					'id'          => $id,
					'label'       => $label,
					'description' => $description,
					'type'        => 'boolean',
				]
			);
		};

		$when = static function ( string $field ): array {
			return [
				'field'  => $field,
				'equals' => true,
			];
		};

		return [
			'description' => __( 'Who can comment and how, what needs your approval first, and the avatars shown beside comments.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-discussion-screen/',
			'sections'    => [
				[
					'id'          => 'new-posts',
					'title'       => __( 'New posts', 'admin-redesign-exploration' ),
					'description' => __( 'What a new post allows until you change it on the post itself.', 'admin-redesign-exploration' ),
					'fields'      => [ 'default_comment_status', 'default_ping_status', 'default_pingback_flag' ],
				],
				[
					'id'          => 'comments',
					'title'       => __( 'Commenting', 'admin-redesign-exploration' ),
					'description' => __( 'Who may comment, for how long, and how conversations are laid out.', 'admin-redesign-exploration' ),
					'fields'      => [
						'require_name_email',
						'comment_registration',
						'show_comments_cookies_opt_in',
						'close_comments_for_old_posts',
						'close_comments_days_old',
						'thread_comments',
						'thread_comments_depth',
						'page_comments',
						[ 'comments_per_page', 'default_comments_page' ],
						'comment_order',
					],
				],
				[
					'id'          => 'notifications',
					'title'       => __( 'Notifications', 'admin-redesign-exploration' ),
					'description' => __( 'When WordPress emails you about comments.', 'admin-redesign-exploration' ),
					'fields'      => [ 'comments_notify', 'moderation_notify', 'wp_notes_notify' ],
				],
				[
					'id'          => 'moderation',
					'title'       => __( 'Moderation', 'admin-redesign-exploration' ),
					'description' => __( 'What holds a comment for your approval, and what sends it straight to the trash. Words match inside other words, so “press” matches “WordPress”.', 'admin-redesign-exploration' ),
					'fields'      => [ 'comment_moderation', 'comment_previously_approved', 'comment_max_links', 'moderation_keys', 'disallowed_keys' ],
				],
				[
					'id'          => 'avatars',
					'title'       => __( 'Avatars', 'admin-redesign-exploration' ),
					'description' => __( 'The picture beside a commenter’s name, from their Gravatar or generated for them.', 'admin-redesign-exploration' ),
					'fields'      => [ 'show_avatars', 'avatar_rating', 'avatar_default' ],
				],
			],
			'fields'      => [
				[
					'id'    => 'default_comment_status',
					'label' => __( 'Allow comments on new posts', 'admin-redesign-exploration' ),
					'type'  => 'boolean',
					'map'   => [
						'on'  => 'open',
						'off' => 'closed',
					],
				],
				[
					'id'          => 'default_ping_status',
					'label'       => __( 'Allow pingbacks and trackbacks on new posts', 'admin-redesign-exploration' ),
					'description' => __( 'Notices other blogs send when they link to a post.', 'admin-redesign-exploration' ),
					'type'        => 'boolean',
					'map'         => [
						'on'  => 'open',
						'off' => 'closed',
					],
				],
				$toggle( 'default_pingback_flag', __( 'Notify blogs a post links to', 'admin-redesign-exploration' ) ),
				$toggle( 'require_name_email', __( 'Commenters must give a name and email', 'admin-redesign-exploration' ) ),
				$toggle( 'comment_registration', __( 'Only registered, logged-in users can comment', 'admin-redesign-exploration' ) ),
				$toggle( 'show_comments_cookies_opt_in', __( 'Offer to remember commenters’ details', 'admin-redesign-exploration' ), __( 'Shows a checkbox that sets a cookie with their name, email and website.', 'admin-redesign-exploration' ) ),
				$toggle( 'close_comments_for_old_posts', __( 'Close comments on old posts', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'close_comments_days_old',
					'label'       => __( 'Close comments after', 'admin-redesign-exploration' ),
					'description' => __( 'Days after publishing.', 'admin-redesign-exploration' ),
					'type'        => 'integer',
					'visibleWhen' => $when( 'close_comments_for_old_posts' ),
				],
				$toggle( 'thread_comments', __( 'Allow replies to comments', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'thread_comments_depth',
					'label'       => __( 'Replies nest up to', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'valueType'   => 'integer',
					'elements'    => $depths,
					'visibleWhen' => $when( 'thread_comments' ),
				],
				$toggle( 'page_comments', __( 'Break comments into pages', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'comments_per_page',
					'label'       => __( 'Top-level comments per page', 'admin-redesign-exploration' ),
					'type'        => 'integer',
					'visibleWhen' => $when( 'page_comments' ),
				],
				[
					'id'          => 'default_comments_page',
					'label'       => __( 'Show first', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'elements'    => [
						[
							'value' => 'newest',
							'label' => __( 'The last page', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'oldest',
							'label' => __( 'The first page', 'admin-redesign-exploration' ),
						],
					],
					'visibleWhen' => $when( 'page_comments' ),
				],
				[
					'id'       => 'comment_order',
					'label'    => __( 'Comments are listed', 'admin-redesign-exploration' ),
					'type'     => 'radio',
					'elements' => [
						[
							'value' => 'asc',
							'label' => __( 'Oldest first', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'desc',
							'label' => __( 'Newest first', 'admin-redesign-exploration' ),
						],
					],
				],
				$toggle( 'comments_notify', __( 'Anyone posts a comment', 'admin-redesign-exploration' ) ),
				$toggle( 'moderation_notify', __( 'A comment is held for moderation', 'admin-redesign-exploration' ) ),
				$toggle( 'wp_notes_notify', __( 'Anyone posts a note', 'admin-redesign-exploration' ), __( 'Notes are the comments editors leave on a post in the block editor.', 'admin-redesign-exploration' ) ),
				$toggle( 'comment_moderation', __( 'Every comment must be approved by hand', 'admin-redesign-exploration' ) ),
				$toggle( 'comment_previously_approved', __( 'Commenters need one approved comment first', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'comment_max_links',
					'label'       => __( 'Hold a comment with this many links or more', 'admin-redesign-exploration' ),
					'description' => __( 'Many links is a common sign of spam.', 'admin-redesign-exploration' ),
					'type'        => 'integer',
				],
				[
					'id'          => 'moderation_keys',
					'label'       => __( 'Hold comments containing', 'admin-redesign-exploration' ),
					'description' => __( 'Words, names, URLs, emails or IP addresses, one per line. Checked against the content, name, URL, email, IP address and browser.', 'admin-redesign-exploration' ),
					'type'        => 'textarea',
				],
				[
					'id'          => 'disallowed_keys',
					'label'       => __( 'Send to the trash comments containing', 'admin-redesign-exploration' ),
					'description' => __( 'Same format as above. These comments go straight to the trash.', 'admin-redesign-exploration' ),
					'type'        => 'textarea',
				],
				$toggle( 'show_avatars', __( 'Show avatars', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'avatar_rating',
					'label'       => __( 'Maximum rating', 'admin-redesign-exploration' ),
					'type'        => 'radio',
					'elements'    => [
						[
							'value' => 'G',
							'label' => __( 'G: suitable for all audiences', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'PG',
							'label' => __( 'PG: possibly offensive, usually for audiences 13 and above', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'R',
							'label' => __( 'R: intended for adult audiences above 17', 'admin-redesign-exploration' ),
						],
						[
							'value' => 'X',
							'label' => __( 'X: even more mature than above', 'admin-redesign-exploration' ),
						],
					],
					'visibleWhen' => $when( 'show_avatars' ),
				],
				[
					'id'          => 'avatar_default',
					'label'       => __( 'Default avatar', 'admin-redesign-exploration' ),
					'description' => __( 'For people without a Gravatar of their own.', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'elements'    => $avatars,
					'visibleWhen' => $when( 'show_avatars' ),
				],
			],
		];
	}
}
