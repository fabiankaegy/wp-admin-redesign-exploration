<?php
/**
 * The Dashboard as a boot page, rendered in place on `index.php`.
 *
 * The widgets are still core's meta boxes. `wp_dashboard_setup()` runs exactly as on the classic
 * screen, so `wp_dashboard_setup`, `wp_add_dashboard_widget()`, `remove_meta_box()` and the
 * user's Screen Options (hidden boxes, collapsed boxes, the order and column of each box) all
 * keep working. What changes is who draws each box:
 *
 * - Core's own widgets (At a Glance, Activity, Quick Draft, Site Health Status, WordPress
 *   Events and News, and the Welcome panel) are rewritten as React components. This screen
 *   sends their data, gathered through the same queries and filters core's callbacks use.
 *   A core widget is only rewritten while its callback is still core's: a plugin that swaps
 *   the callback gets its own output, like any other widget.
 * - Every other widget is in compatibility mode: its callback prints into a hidden holder, as
 *   it would print into the classic screen, and the app moves (not copies) that markup into a
 *   card. The box keeps its id and the `postbox`/`inside` classes plugins style and script
 *   against, and its scripts stay bound to it.
 *
 * A widget's "Configure" step (`?edit=<widget>`) and its POST stay on the classic screen,
 * which is the only one that knows how to draw and save a control callback.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Community_Events;
use WP_Query;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * DashboardScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class DashboardScreen extends AbstractInPlaceScreen {

	/**
	 * Core widgets the app draws itself, by id, with the callback core registers them with.
	 *
	 * @var array<string, string>
	 */
	private const CORE_WIDGETS = [
		'dashboard_site_health' => 'wp_dashboard_site_health',
		'dashboard_right_now'   => 'wp_dashboard_right_now',
		'dashboard_activity'    => 'wp_dashboard_site_activity',
		'dashboard_quick_press' => 'wp_dashboard_quick_press',
		'dashboard_primary'     => 'wp_dashboard_events_news',
	];

	/**
	 * The meta box contexts, in column order.
	 *
	 * @var string[]
	 */
	private const CONTEXTS = [ 'normal', 'side', 'column3', 'column4' ];

	/**
	 * Id of the hidden holder classic widget output is printed into.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-dashboard-legacy';

	/**
	 * REST namespace for the news feed.
	 *
	 * @var string
	 */
	private const REST_NAMESPACE = 'admin-redesign/v1';

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'index.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_DASHBOARD;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Dashboard' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-dashboard';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignDashboard';
	}

	/**
	 * Everyone who can log in sees a dashboard.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'read';
	}

	/**
	 * Home is the current submenu item.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		return 'index.php';
	}

	/**
	 * The dashboard is a page load, not a screen of the app shell.
	 *
	 * @return bool
	 */
	protected function joins_shell(): bool {
		// Plugin widgets often start from inline scripts in their own markup, and the shell
		// imports a screen's markup, where scripts don't run. A page load runs them.
		return false;
	}

	/**
	 * A widget's Configure step and the welcome panel's no-JavaScript toggle stay classic.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return ! isset( $_GET['edit'] ) && ! isset( $_GET['welcome'] );
	}

	/**
	 * The news feed route.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'rest_api_init', [ $this, 'register_routes' ] );
	}

	/**
	 * Set the widgets up the way `index.php` does before its header, then print the page.
	 *
	 * `load-index.php` fires before `index.php` loads the dashboard API, so this loads it.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( $this->should_take_over() ) {
			require_once ABSPATH . 'wp-admin/includes/dashboard.php';

			wp_dashboard_setup();

			// What index.php loads for widgets: thickbox for "View details", the update scripts.
			if ( current_user_can( 'install_plugins' ) ) {
				wp_enqueue_script( 'plugin-install' );
				wp_enqueue_script( 'updates' );
			}

			if ( current_user_can( 'upload_files' ) ) {
				wp_enqueue_script( 'media-upload' );
			}

			add_thickbox();
		}

		parent::take_over();
	}

	/**
	 * The dashboard's meta boxes, flattened: id, title, context, callback.
	 *
	 * Ordered the way `do_meta_boxes()` orders them: a box the user moved goes to the column
	 * and position they put it in, the rest follow by priority. Boxes removed with
	 * `remove_meta_box()` (stored as `false`) are left out.
	 *
	 * @return array<string, array<int, array<string, mixed>>> Boxes per context.
	 */
	private function get_boxes(): array {
		global $wp_meta_boxes;

		$screen = get_current_screen();
		$page   = $screen ? $screen->id : 'dashboard';
		$all    = [];

		foreach ( self::CONTEXTS as $context ) {
			foreach ( [ 'high', 'sorted', 'core', 'default', 'low' ] as $priority ) {
				foreach ( (array) ( $wp_meta_boxes[ $page ][ $context ][ $priority ] ?? [] ) as $id => $box ) {
					if ( false === $box || empty( $box['callback'] ) || isset( $all[ $id ] ) ) {
						continue;
					}

					$all[ $id ] = [
						'id'       => (string) $id,
						'title'    => (string) $box['title'],
						'callback' => $box['callback'],
						'args'     => $box['args'] ?? null,
						'context'  => $context,
					];
				}
			}
		}

		$order   = get_user_option( "meta-box-order_$page" );
		$columns = array_fill_keys( self::CONTEXTS, [] );

		if ( is_array( $order ) ) {
			foreach ( self::CONTEXTS as $context ) {
				foreach ( explode( ',', (string) ( $order[ $context ] ?? '' ) ) as $id ) {
					if ( '' !== $id && isset( $all[ $id ] ) ) {
						$columns[ $context ][] = $all[ $id ];
						unset( $all[ $id ] );
					}
				}
			}
		}

		foreach ( $all as $box ) {
			$columns[ $box['context'] ][] = $box;
		}

		return $columns;
	}

	/**
	 * Whether the app draws this box itself: a core widget whose callback is still core's.
	 *
	 * @param array<string, mixed> $box Box.
	 *
	 * @return bool
	 */
	private static function is_rewritten( array $box ): bool {
		return isset( self::CORE_WIDGETS[ $box['id'] ] ) && self::CORE_WIDGETS[ $box['id'] ] === $box['callback'];
	}

	/**
	 * A box title without the Configure link core appends to it, and the link on its own.
	 *
	 * @param string $title Box title as registered.
	 *
	 * @return array{0: string, 1: string} Title text, Configure URL.
	 */
	private static function split_title( string $title ): array {
		$configure = '';

		if ( preg_match( '/<span class="postbox-title-action"><a href="([^"]+)"/', $title, $match ) ) {
			$configure = html_entity_decode( $match[1] );
			$title     = (string) preg_replace( '/\s*<span class="postbox-title-action">.*$/s', '', $title );
		}

		// Text only for screens without JavaScript (Quick Draft's "Your Recent Drafts") goes.
		$title = (string) preg_replace( '/<span class="hide-if-js">.*?<\/span>/s', '', $title );

		return [ trim( html_entity_decode( wp_strip_all_tags( $title ) ) ), $configure ];
	}

	/**
	 * The artwork of core's welcome banner.
	 *
	 * @return string The SVG markup, or an empty string when the file is missing.
	 */
	private static function get_banner_svg(): string {
		$file = ABSPATH . 'wp-admin/images/dashboard-background.svg';

		return is_readable( $file ) ? (string) file_get_contents( $file ) : ''; // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
	}

	/**
	 * Whether the welcome panel shows, and whether it is core's, the way index.php decides.
	 *
	 * @return array<string, mixed>|null Null when the user can't have one.
	 */
	private static function get_welcome(): ?array {
		if ( ! has_action( 'welcome_panel' ) || ! current_user_can( 'edit_theme_options' ) ) {
			return null;
		}

		$option = (int) get_user_meta( get_current_user_id(), 'show_welcome_panel', true );
		$hide   = ( 0 === $option || ( 2 === $option && wp_get_current_user()->user_email !== get_option( 'admin_email' ) ) );

		global $wp_filter;
		$callbacks = 0;
		foreach ( $wp_filter['welcome_panel']->callbacks ?? [] as $priority ) {
			$callbacks += count( $priority );
		}

		list( $version ) = explode( '-', wp_get_wp_version() );
		$block_theme     = wp_is_block_theme();

		return [
			'visible'    => ! $hide,
			// Core's panel, and nothing else hooked in: the app draws it.
			'isCore'     => 1 === $callbacks && false !== has_action( 'welcome_panel', 'wp_welcome_panel' ),
			'version'    => $version,
			'aboutUrl'   => admin_url( 'about.php' ),
			// Core's banner artwork, inlined as core does: the file isn't valid XML (its root
			// repeats `fill`), so it only draws when the HTML parser reads it.
			'bannerSvg'  => self::get_banner_svg(),
			'blockTheme' => $block_theme,
			'links'      => [
				'newPage'   => admin_url( 'post-new.php?post_type=page' ),
				'siteEditor' => $block_theme ? admin_url( 'site-editor.php' ) : '',
				'styles'    => $block_theme ? admin_url( 'site-editor.php?p=%2Fstyles' ) : '',
				'customize' => current_user_can( 'customize' ) ? wp_customize_url() : '',
				'themes'    => admin_url( 'themes.php' ),
			],
		];
	}

	/**
	 * At a Glance: the counts, the version line and what plugins add to it.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_glance(): array {
		$items = [];

		foreach ( [ 'post', 'page' ] as $post_type ) {
			$object = get_post_type_object( $post_type );
			$count  = wp_count_posts( $post_type );

			if ( ! $object || ! $count || ! current_user_can( $object->cap->edit_posts ) ) {
				continue;
			}

			$items[] = [
				'id'    => $post_type,
				'count' => (int) $count->publish,
				'label' => wp_strip_all_tags( $object->labels->name ),
				'url'   => admin_url( 'post' === $post_type ? 'edit.php' : 'edit.php?post_type=' . $post_type ),
			];
		}

		$comments   = wp_count_comments();
		$moderation = 0;

		if ( $comments && ( $comments->approved || $comments->moderated ) ) {
			$items[] = [
				'id'    => 'comment',
				'count' => (int) $comments->approved,
				'label' => __( 'Comments' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				'url'   => admin_url( 'edit-comments.php' ),
			];

			$moderation = current_user_can( 'moderate_comments' ) ? (int) $comments->moderated : 0;
		}

		/** This filter is documented in wp-admin/includes/dashboard.php */
		$extra = array_values( array_filter( array_map( 'strval', (array) apply_filters( 'dashboard_glance_items', [] ) ) ) );

		$theme  = wp_get_theme();
		$update = null;

		if ( current_user_can( 'update_core' ) ) {
			$cur = get_preferred_from_update_core();

			if ( isset( $cur->response ) && 'upgrade' === $cur->response ) {
				$update = [
					'version' => (string) $cur->current,
					'url'     => network_admin_url( 'update-core.php' ),
				];
			}
		}

		$privacy = null;

		if ( ! is_network_admin() && ! is_user_admin() && current_user_can( 'manage_options' ) && ! get_option( 'blog_public' ) ) {
			/** This filter is documented in wp-admin/includes/dashboard.php */
			$text    = apply_filters( 'privacy_on_link_text', __( 'Search engines discouraged' ) ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			$privacy = [
				'text' => wp_strip_all_tags( (string) $text ),
				'url'  => admin_url( 'options-reading.php' ),
			];
		}

		return [
			'items'      => $items,
			'extra'      => $extra,
			'moderation' => $moderation,
			'moderationUrl' => admin_url( 'edit-comments.php?comment_status=moderated' ),
			'version'    => get_bloginfo( 'version', 'display' ),
			'theme'      => [
				'name' => $theme->display( 'Name', false ),
				'url'  => current_user_can( 'switch_themes' ) ? admin_url( 'themes.php' ) : '',
			],
			'update'     => $update,
			'privacy'    => $privacy,
		];
	}

	/**
	 * Posts for one Activity block, through core's query and its filter.
	 *
	 * @param string $status `future` or `publish`.
	 * @param string $order  `ASC` or `DESC`.
	 * @param int    $max    How many.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_activity_posts( string $status, string $order, int $max ): array {
		/** This filter is documented in wp-admin/includes/dashboard.php */
		$query_args = apply_filters(
			'dashboard_recent_posts_query_args',
			[
				'post_type'      => 'post',
				'post_status'    => $status,
				'orderby'        => 'date',
				'order'          => $order,
				'posts_per_page' => $max,
				'no_found_rows'  => true,
				'cache_results'  => true,
				'perm'           => 'future' === $status ? 'editable' : 'readable',
			]
		);

		$posts = [];

		foreach ( ( new WP_Query( $query_args ) )->posts as $post ) {
			$posts[] = [
				'id'    => $post->ID,
				'title' => html_entity_decode( get_the_title( $post ) ),
				'url'   => current_user_can( 'edit_post', $post->ID ) ? get_edit_post_link( $post->ID, 'raw' ) : get_permalink( $post ),
				'date'  => get_post_time( 'c', false, $post ),
			];
		}

		return $posts;
	}

	/**
	 * The most recent comments the user may see, the way core's Activity picks them.
	 *
	 * @param int $total How many.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_activity_comments( int $total ): array {
		$query = [
			'number' => $total * 5,
			'offset' => 0,
		];

		if ( ! current_user_can( 'edit_posts' ) ) {
			$query['status'] = 'approve';
		}

		$comments = [];

		for ( $round = 0; $round < 5 && count( $comments ) < $total; $round++ ) {
			$possible = get_comments( $query );

			if ( empty( $possible ) || ! is_array( $possible ) ) {
				break;
			}

			foreach ( $possible as $comment ) {
				$post_id = (int) $comment->comment_post_ID;

				if ( 'spam' === $comment->comment_approved || 'trash' === $comment->comment_approved ) {
					continue;
				}

				if ( ! current_user_can( 'edit_post', $post_id ) && ( post_password_required( $post_id ) || ! current_user_can( 'read_post', $post_id ) ) ) {
					continue;
				}

				$can_edit   = current_user_can( 'edit_comment', $comment->comment_ID );
				$comments[] = [
					'id'       => (int) $comment->comment_ID,
					'author'   => html_entity_decode( get_comment_author( $comment ) ),
					'avatar'   => get_avatar_url( $comment, [ 'size' => 64 ] ),
					'excerpt'  => html_entity_decode( wp_strip_all_tags( get_comment_excerpt( $comment ) ) ),
					'type'     => (string) $comment->comment_type,
					'status'   => '1' === (string) $comment->comment_approved ? 'approved' : 'hold',
					'date'     => mysql_to_rfc3339( $comment->comment_date_gmt ),
					'postId'   => $post_id,
					'postTitle' => html_entity_decode( get_the_title( $post_id ) ),
					'postUrl'  => current_user_can( 'edit_post', $post_id ) ? get_edit_post_link( $post_id, 'raw' ) : get_permalink( $post_id ),
					'link'     => get_comment_link( $comment ),
					'canEdit'  => $can_edit,
					'editUrl'  => $can_edit ? admin_url( 'comment.php?action=editcomment&c=' . $comment->comment_ID ) : '',
					// Core's own moderation actions take these, so the hooks they fire are core's.
					'nonces'   => $can_edit ? [
						'approve' => wp_create_nonce( 'approve-comment_' . $comment->comment_ID ),
						'delete'  => wp_create_nonce( 'delete-comment_' . $comment->comment_ID ),
					] : null,
					'extraActions' => $can_edit ? self::get_extra_comment_actions( $comment ) : [],
				];

				if ( count( $comments ) === $total ) {
					break;
				}
			}

			$query['offset'] += $query['number'];
			$query['number']  = $total * 10;
		}

		return $comments;
	}

	/**
	 * Row actions plugins add to a comment through `comment_row_actions`, which the app shows
	 * after its own. Core's keys are left out: the app draws those itself.
	 *
	 * @param \WP_Comment $comment Comment.
	 *
	 * @return string[] Action links, as the plugins print them.
	 */
	private static function get_extra_comment_actions( \WP_Comment $comment ): array {
		$core = [ 'approve', 'unapprove', 'reply', 'edit', 'spam', 'unspam', 'trash', 'untrash', 'delete', 'view', 'quickedit' ];

		/** This filter is documented in wp-admin/includes/class-wp-comments-list-table.php */
		$actions = (array) apply_filters( 'comment_row_actions', array_fill_keys( $core, '' ), $comment );

		return array_values( array_filter( array_map( 'strval', array_diff_key( $actions, array_flip( $core ) ) ) ) );
	}

	/**
	 * Activity: scheduled posts, recent posts, recent comments, and the moderation counts.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_activity(): array {
		$counts = wp_count_comments();

		return [
			'future'      => self::get_activity_posts( 'future', 'ASC', 5 ),
			'recent'      => self::get_activity_posts( 'publish', 'DESC', 5 ),
			'comments'    => self::get_activity_comments( 5 ),
			'canModerate' => current_user_can( 'moderate_comments' ),
			// The counts core lists under its comments, as the Comments screen's views.
			'counts'      => [
				'all'      => (int) $counts->all,
				'mine'     => (int) get_comments(
					[
						'user_id' => get_current_user_id(),
						'count'   => true,
						'status'  => 'all',
					]
				),
				'moderated' => (int) $counts->moderated,
				'approved' => (int) $counts->approved,
				'spam'     => (int) $counts->spam,
				'trash'    => (int) $counts->trash,
			],
			'commentsUrl' => admin_url( 'edit-comments.php' ),
			'userId'      => get_current_user_id(),
		];
	}

	/**
	 * Quick Draft: the user's three latest drafts, through core's query and its filter.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_quick_draft(): array {
		/** This filter is documented in wp-admin/includes/dashboard.php */
		$query_args = apply_filters(
			'dashboard_recent_drafts_query_args',
			[
				'post_type'      => 'post',
				'post_status'    => 'draft',
				'author'         => get_current_user_id(),
				'posts_per_page' => 4,
				'orderby'        => 'modified',
				'order'          => 'DESC',
			]
		);

		$drafts = [];

		foreach ( get_posts( $query_args ) as $draft ) {
			$drafts[] = self::draft_payload( $draft );
		}

		return [
			'drafts'      => array_slice( $drafts, 0, 3 ),
			'hasMore'     => count( $drafts ) > 3,
			'allUrl'      => admin_url( 'edit.php?post_status=draft' ),
		];
	}

	/**
	 * One draft, as the Quick Draft list shows it.
	 *
	 * @param \WP_Post $draft Draft.
	 *
	 * @return array<string, mixed>
	 */
	private static function draft_payload( \WP_Post $draft ): array {
		return [
			'id'      => $draft->ID,
			'title'   => html_entity_decode( get_the_title( $draft ) ),
			'url'     => get_edit_post_link( $draft->ID, 'raw' ),
			'date'    => get_post_modified_time( 'c', false, $draft ),
			'excerpt' => wp_trim_words( wp_strip_all_tags( strip_shortcodes( $draft->post_content ) ), 10 ),
		];
	}

	/**
	 * Site Health Status: the counts the last full run stored.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_site_health(): array {
		$stored = get_transient( 'health-check-site-status-result' );
		$counts = false !== $stored ? json_decode( (string) $stored, true ) : null;

		return [
			'counts' => is_array( $counts ) ? array_map( 'intval', array_merge( [ 'good' => 0, 'recommended' => 0, 'critical' => 0 ], $counts ) ) : null,
			'url'    => admin_url( 'site-health.php' ),
		];
	}

	/**
	 * WordPress Events and News: the cached events, and what the browser needs to ask for more.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_events(): array {
		require_once ABSPATH . 'wp-admin/includes/class-wp-community-events.php';

		$user_id        = get_current_user_id();
		$saved_location = get_user_option( 'community-events-location', $user_id );
		$client         = new WP_Community_Events( $user_id, $saved_location ? $saved_location : [] );

		return [
			'nonce' => wp_create_nonce( 'community_events' ),
			'cache' => $client->get_cached_events(),
		];
	}

	/**
	 * Print each compatibility-mode widget the way the classic screen does, into a hidden holder.
	 *
	 * The box is a `postbox` with the widget's id and an `inside`, which is what plugins style
	 * and script against. The app moves each one into its card. Hidden boxes print too, as on
	 * the classic screen, so turning one on in "Show on dashboard" needs no reload.
	 *
	 * The welcome panel, when a plugin hooks into it, prints the same way.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		self::render_admin_email_notice();

		echo '<div id="' . esc_attr( self::LEGACY_ELEMENT_ID ) . '" hidden>';

		$welcome = self::get_welcome();

		if ( $welcome && ! $welcome['isCore'] ) {
			echo '<div id="welcome-panel" class="welcome-panel admin-redesign-dashboard-legacy-welcome">';
			wp_nonce_field( 'welcome-panel-nonce', 'welcomepanelnonce', false );
			/** This action is documented in wp-admin/index.php */
			do_action( 'welcome_panel' );
			echo '</div>';
		}

		foreach ( $this->get_boxes() as $boxes ) {
			foreach ( $boxes as $box ) {
				if ( self::is_rewritten( $box ) ) {
					// What plugins print at the end of At a Glance stays, under the rewritten widget.
					if ( 'dashboard_right_now' === $box['id'] ) {
						self::render_hook_output( 'dashboard_right_now', [ 'rightnow_end', 'activity_box_end' ] );
					}
					continue;
				}

				printf( '<div id="%s" class="postbox admin-redesign-dashboard-legacy-box"><div class="inside">', esc_attr( $box['id'] ) );
				call_user_func( $box['callback'], '', $box );
				echo '</div></div>';
			}
		}

		self::render_control_forms();

		echo '</div>';
	}

	/**
	 * Each widget's Configure form, the one the classic screen draws at `?edit=<widget>`.
	 *
	 * Printed up front so Configure opens inside the card. The form posts to `index.php` as on
	 * the classic screen: a POST is not this page's, so core's `wp_dashboard_setup()` saves it
	 * and redirects back here.
	 *
	 * @return void
	 */
	private static function render_control_forms(): void {
		global $wp_dashboard_control_callbacks;

		foreach ( array_keys( (array) $wp_dashboard_control_callbacks ) as $widget_id ) {
			printf( '<div class="admin-redesign-dashboard-control" data-control="%s">', esc_attr( (string) $widget_id ) );
			_wp_dashboard_control_callback( '', [ 'id' => (string) $widget_id ] );
			echo '</div>';
		}
	}

	/**
	 * The notice core shows after "Remind me later" on the admin email check, adopted with the
	 * other notices. Same window as core's: a minute.
	 *
	 * @return void
	 */
	private static function render_admin_email_notice(): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		if ( empty( $_GET['admin_email_remind_later'] ) ) {
			return;
		}

		/** This filter is documented in wp-login.php */
		$interval = (int) apply_filters( 'admin_email_remind_interval', 3 * DAY_IN_SECONDS );
		$passed   = time() - ( (int) get_option( 'admin_email_lifespan' ) - $interval );

		if ( $passed < MINUTE_IN_SECONDS ) {
			wp_admin_notice(
				sprintf(
					/* translators: %s: Human-readable time interval. */
					__( 'The admin email verification page will reappear after %s.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
					human_time_diff( time() + $interval )
				),
				[
					'type'        => 'success',
					'dismissible' => true,
				]
			);
		}
	}

	/**
	 * Output of actions core fires inside a widget, in an element the app adopts.
	 *
	 * @param string   $widget  Widget id.
	 * @param string[] $actions Actions.
	 *
	 * @return void
	 */
	private static function render_hook_output( string $widget, array $actions ): void {
		ob_start();
		foreach ( $actions as $action ) {
			do_action( $action ); // phpcs:ignore WordPress.NamingConventions.ValidHookName.UseUnderscores -- core's own hooks.
		}
		$html = (string) ob_get_clean();

		// `wp_dashboard_quota()` prints nothing on a single site, and a few spaces is still nothing.
		if ( '' !== trim( $html ) ) {
			printf( '<div class="admin-redesign-dashboard-extra" data-widget="%s">%s</div>', esc_attr( $widget ), $html ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugins' own output, printed as core prints it.
		}
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$screen  = get_current_screen();
		$hidden  = $screen ? get_hidden_meta_boxes( $screen ) : [];
		$closed  = get_user_option( 'closedpostboxes_dashboard' );
		$closed  = is_array( $closed ) ? $closed : [];
		$columns = [];
		$widgets = [];
		$data    = [];

		foreach ( $this->get_boxes() as $context => $boxes ) {
			$column = [];

			foreach ( $boxes as $box ) {
				list( $title, $configure ) = self::split_title( $box['title'] );

				$rewritten = self::is_rewritten( $box );
				$column[]  = $box['id'];

				$widgets[ $box['id'] ] = [
					'id'           => $box['id'],
					'title'        => $title,
					'kind'         => $rewritten ? 'core' : 'legacy',
					'configureUrl' => $configure,
					'hidden'       => in_array( $box['id'], $hidden, true ),
					'closed'       => in_array( $box['id'], $closed, true ),
				];

				if ( $rewritten ) {
					switch ( $box['id'] ) {
						case 'dashboard_right_now':
							$data['glance'] = self::get_glance();
							break;
						case 'dashboard_activity':
							$data['activity'] = self::get_activity();
							break;
						case 'dashboard_quick_press':
							$data['quickDraft'] = self::get_quick_draft();
							break;
						case 'dashboard_site_health':
							$data['siteHealth'] = self::get_site_health();
							break;
						case 'dashboard_primary':
							$data['events'] = self::get_events();
							break;
					}
				}
			}

			// Every context, empty ones too: the app shows as many columns as fit, as core does.
			$columns[] = [
				'context' => $context,
				'widgets' => $column,
			];
		}

		return [
			'title'           => $this->title(),
			'classicUrl'      => $this->get_classic_url(),
			'legacyElementId' => self::LEGACY_ELEMENT_ID,
			'ajaxUrl'         => admin_url( 'admin-ajax.php' ),
			'page'            => $screen ? $screen->id : 'dashboard',
			'nonces'          => [
				'postboxes' => wp_create_nonce( 'closedpostboxes' ),
				'welcome'   => wp_create_nonce( 'welcome-panel-nonce' ),
				'order'     => wp_create_nonce( 'meta-box-order' ),
			],
			'hasControl'      => array_keys( (array) ( $GLOBALS['wp_dashboard_control_callbacks'] ?? [] ) ),
			'columns'         => $columns,
			'widgets'         => (object) $widgets,
			'welcome'         => self::get_welcome(),
			'canCreatePosts'  => current_user_can( 'edit_posts' ),
			'newsPath'        => '/' . self::REST_NAMESPACE . '/dashboard-news',
		] + $data;
	}

	/**
	 * `GET /admin-redesign/v1/dashboard-news`: the two feeds core's widget shows, as items.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			self::REST_NAMESPACE,
			'/dashboard-news',
			[
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => [ $this, 'get_news' ],
				'permission_callback' => static fn () => current_user_can( 'read' ),
			]
		);
	}

	/**
	 * The feeds, with core's filters, read through `fetch_feed()` and its 12-hour cache.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response
	 */
	public function get_news( WP_REST_Request $request ): WP_REST_Response { // phpcs:ignore VariableAnalysis.CodeAnalysis.VariableAnalysis.UnusedVariable -- the route's signature.
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		$feeds = [
			'primary'   => [
				/** This filter is documented in wp-admin/includes/dashboard.php */
				'url'   => apply_filters( 'dashboard_primary_feed', __( 'https://wordpress.org/news/feed/' ) ),
				/** This filter is documented in wp-admin/includes/dashboard.php */
				'items' => (int) apply_filters( 'dashboard_primary_items', 2 ),
			],
			'secondary' => [
				/** This filter is documented in wp-admin/includes/dashboard.php */
				'url'   => apply_filters( 'dashboard_secondary_feed', __( 'https://planet.wordpress.org/feed/' ) ),
				/** This filter is documented in wp-admin/includes/dashboard.php */
				'items' => (int) apply_filters( 'dashboard_secondary_items', 3 ),
			],
		];
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		$out = [];

		foreach ( $feeds as $type => $feed ) {
			$rss = fetch_feed( $feed['url'] );

			if ( is_wp_error( $rss ) ) {
				continue;
			}

			foreach ( $rss->get_items( 0, max( 0, $feed['items'] ) ) as $item ) {
				$out[] = [
					'type'  => $type,
					'title' => html_entity_decode( wp_strip_all_tags( (string) $item->get_title() ) ),
					'url'   => esc_url_raw( (string) $item->get_permalink() ),
					'date'  => (string) $item->get_date( 'c' ),
				];
			}
		}

		return new WP_REST_Response( $out );
	}
}
