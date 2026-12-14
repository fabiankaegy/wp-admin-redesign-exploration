<?php
/**
 * Comments as a boot page, rendered in place on `edit-comments.php`.
 *
 * A DataViews table over core's `/wp/v2/comments` (the `root/comment` entity), paged, searched
 * and filtered by status on the server. Moderation goes through the same endpoint (`status`:
 * approve, hold, spam, unspam, trash, untrash) and permanent deletion through its DELETE, so
 * every hook core fires on a status change still fires. Editing a comment happens in place.
 *
 * What the endpoint leaves out comes from admin context, for the rows on screen, through one
 * admin-ajax request: the post each comment is on, and the columns and row links plugins add
 * to the classic list (`manage_edit-comments_columns`, `manage_comments_custom_column`,
 * `comment_row_actions`). The views (All, Mine, Pending, Approved, Spam, Trash) are counted as
 * the classic screen counts them.
 *
 * A request carrying a classic bulk action, or its result, stays on the classic screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Comment;
use WP_Post;

/**
 * CommentsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class CommentsScreen extends AbstractInPlaceScreen {

	/**
	 * Admin-ajax action that returns posts, plugin cells and row links for some comments.
	 *
	 * @var string
	 */
	public const EXTRAS_ACTION = 'admin_redesign_comment_extras';

	/**
	 * Core's own columns, which the app draws itself.
	 *
	 * @var string[]
	 */
	private const CORE_COLUMNS = [ 'cb', 'author', 'comment', 'response', 'date' ];

	/**
	 * Query args that mean a classic operation or its result.
	 *
	 * @var string[]
	 */
	private const CLASSIC_ARGS = [ 'action', 'action2', 'delete_comments', 'approved', 'unapproved', 'spammed', 'unspammed', 'trashed', 'untrashed', 'deleted', 'ids', 'error' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'edit-comments.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_COMMENTS;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Comments' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-comments';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignComments';
	}

	/**
	 * Same as the classic menu item.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'edit_posts';
	}

	/**
	 * Only the plain list.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		foreach ( self::CLASSIC_ARGS as $arg ) {
			if ( isset( $_GET[ $arg ] ) && '' !== $_GET[ $arg ] && '-1' !== $_GET[ $arg ] ) {
				return false;
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return true;
	}

	/**
	 * The ajax handler.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'wp_ajax_' . self::EXTRAS_ACTION, [ $this, 'ajax_extras' ] );
	}

	/**
	 * Posts, plugin cells and row links for the comments on screen.
	 *
	 * @return void
	 */
	public function ajax_extras(): void {
		check_ajax_referer( self::EXTRAS_ACTION );

		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_send_json_error( null, 403 );
		}

		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- cast to integers.
		$ids     = array_filter( array_map( 'intval', (array) wp_unslash( $_POST['ids'] ?? [] ) ) );
		$columns = array_keys( self::get_plugin_columns() );
		$extras  = [];

		foreach ( array_slice( $ids, 0, 200 ) as $id ) {
			$comment = get_comment( $id );

			if ( ! $comment instanceof WP_Comment || ! current_user_can( 'edit_comment', $id ) ) {
				continue;
			}

			$post  = get_post( (int) $comment->comment_post_ID );
			$cells = [];

			foreach ( $columns as $column ) {
				ob_start();
				/** This action is documented in wp-admin/includes/class-wp-comments-list-table.php */
				do_action( 'manage_comments_custom_column', $column, $id );
				$cells[ $column ] = (string) ob_get_clean();
			}

			$extras[ $id ] = [
				'post'    => $post instanceof WP_Post ? [
					'title'   => '' !== $post->post_title ? $post->post_title : __( '(no title)' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
					'editUrl' => current_user_can( 'edit_post', $post->ID ) ? (string) get_edit_post_link( $post->ID, 'raw' ) : '',
					'viewUrl' => (string) get_permalink( $post ),
				] : null,
				'link'    => (string) get_comment_link( $comment ),
				'columns' => $cells,
				/** This filter is documented in wp-admin/includes/class-wp-comments-list-table.php */
				'actions' => RowLinks::parse( (array) apply_filters( 'comment_row_actions', [], $comment ) ),
			];
		}

		wp_send_json_success( $extras );
	}

	/**
	 * Columns plugins add to the classic list, id => label.
	 *
	 * @return array<string, string>
	 */
	private static function get_plugin_columns(): array {
		/** This filter is documented in wp-admin/includes/class-wp-screen.php */
		$columns = (array) apply_filters( 'manage_edit-comments_columns', array_fill_keys( self::CORE_COLUMNS, '' ) );
		$plugin  = [];

		foreach ( $columns as $id => $label ) {
			if ( ! in_array( $id, self::CORE_COLUMNS, true ) ) {
				$plugin[ (string) $id ] = wp_strip_all_tags( (string) $label );
			}
		}

		return $plugin;
	}


	/**
	 * Counts for the views, as the classic screen's links count them.
	 *
	 * @return array<string, int>
	 */
	private static function get_counts(): array {
		$counts = wp_count_comments();

		return [
			'all'      => (int) $counts->moderated + (int) $counts->approved,
			'mine'     => (int) get_comments(
				[
					'user_id' => get_current_user_id(),
					'count'   => true,
					'status'  => 'all',
				]
			),
			'hold'     => (int) $counts->moderated,
			'approved' => (int) $counts->approved,
			'spam'     => (int) $counts->spam,
			'trash'    => (int) $counts->trash,
		];
	}

	/**
	 * Page 1 of `/wp/v2/comments` as `queryFromView()` in `content.jsx` asks for it: the screen
	 * opens on the classic "All" (approved and pending), newest first, twenty to a page, narrowed
	 * to one post when `?p=` names one.
	 *
	 * @return string|null
	 */
	protected function first_batch_path(): ?string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a filter.
		$post_id = isset( $_GET['p'] ) ? absint( $_GET['p'] ) : 0;
		$post    = $post_id ? get_post( $post_id ) : null;

		return add_query_arg(
			array_filter(
				[
					'context'  => 'edit',
					'page'     => 1,
					'per_page' => 20,
					'orderby'  => 'date_gmt',
					'order'    => 'desc',
					'status'   => [ 'approve', 'hold' ],
					'post'     => $post instanceof WP_Post ? $post->ID : null,
				]
			),
			'/wp/v2/comments'
		);
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a filter.
		$post_id = isset( $_GET['p'] ) ? absint( $_GET['p'] ) : 0;
		$post    = $post_id ? get_post( $post_id ) : null;

		return [
			'title'          => $this->title(),
			'classicUrl'     => $this->get_classic_url(),
			'currentUserId'  => get_current_user_id(),
			'canModerate'    => current_user_can( 'moderate_comments' ),
			'counts'         => self::get_counts(),
			'post'           => $post instanceof WP_Post ? [
				'id'    => $post->ID,
				'title' => $post->post_title,
			] : null,
			'pluginColumns'  => self::get_plugin_columns(),
			'extras'         => [
				'url'    => admin_url( 'admin-ajax.php' ),
				'action' => self::EXTRAS_ACTION,
				'nonce'  => wp_create_nonce( self::EXTRAS_ACTION ),
			],
			'classicEditUrl' => admin_url( 'comment.php?action=editcomment&c=%d' ),
		];
	}
}
