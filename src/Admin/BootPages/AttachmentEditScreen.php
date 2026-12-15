<?php
/**
 * One attachment's edit screen as a boot page, rendered in place on `post.php?action=edit`.
 *
 * The file large on the left, its details on the right: the Media Library's details form (core's
 * registered attachment fields, saved over REST), then whatever plugins add to the classic screen.
 * Images are edited in place, through core's own image editor handler, so an edit keeps the
 * original to restore, as the classic editor does.
 *
 * Plugins keep what they had. Their `attachment_fields_to_edit` fields, their meta boxes and what
 * they print on the `edit_form_*` actions are printed inside a form that posts to `post.php` the
 * way the classic form does, so `attachment_fields_to_save`, `edit_attachment` and `save_post`
 * callbacks see the request they expect. Core's own boxes go in the same form (Discussion, Author,
 * Slug, an audio file's Metadata), with the ones the editor has hidden in
 * Screen Options still posted, so a save never closes comments by leaving their checkbox out.
 * Attachment taxonomies in REST are edited in the details form instead of core's term boxes.
 *
 * Anything that is not a plain edit of an attachment the actor may edit falls through to core:
 * a POST, `?classic=1`, another post type, a trashed file, a file someone has open on the classic
 * screen (its lock), and an editor a plugin swaps in through `replace_editor`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\Settings;
use WP_Post;

/**
 * AttachmentEditScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class AttachmentEditScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-attachment-form';

	/**
	 * The classic screen's save box, which this page draws itself.
	 *
	 * @var string[]
	 */
	private const SKIPPED_BOXES = [ 'submitdiv' ];

	/**
	 * Meta box contexts, in the order core draws them.
	 *
	 * @var string[]
	 */
	private const CONTEXTS = [ 'normal', 'advanced', 'side' ];

	/**
	 * Meta box priorities, in the order core draws them.
	 *
	 * @var string[]
	 */
	private const PRIORITIES = [ 'high', 'sorted', 'core', 'default', 'low' ];

	/**
	 * The attachment being edited, once the request has been looked at.
	 *
	 * @var WP_Post|null
	 */
	private ?WP_Post $attachment = null;

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'post.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_ATTACHMENT_EDIT;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Edit Media' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * The page that draws it.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-attachment';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignAttachment';
	}

	/**
	 * Under Media.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'upload.php';
	}

	/**
	 * The Library item, which points at the boot library when that is on.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		return MediaScreen::is_boot_supported() && Settings::is_enabled( Constants::SCREEN_MEDIA )
			? Constants::MEDIA_PAGE_SLUG
			: 'upload.php';
	}

	/**
	 * `post.php` is every post's screen, and the shell only knows screens by file: this one is
	 * left to load as a page.
	 *
	 * @return bool
	 */
	protected function joins_shell(): bool {
		return false;
	}

	/**
	 * The actor may edit this attachment.
	 *
	 * @return bool
	 */
	protected function user_can_view(): bool {
		$attachment = $this->requested_attachment();

		return $attachment instanceof WP_Post && current_user_can( 'edit_post', $attachment->ID );
	}

	/**
	 * A plain edit (see the class docblock).
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		$attachment = $this->requested_attachment();

		if ( ! $attachment instanceof WP_Post || 'trash' === $attachment->post_status ) {
			return false;
		}

		if ( ! function_exists( 'wp_check_post_lock' ) ) {
			require_once ABSPATH . 'wp-admin/includes/post.php';
		}

		if ( wp_check_post_lock( $attachment->ID ) ) {
			return false;
		}

		/** This filter is documented in wp-admin/post.php */
		return true !== apply_filters( 'replace_editor', false, $attachment );
	}

	/**
	 * The attachment `post.php` was asked to edit, or null for any other request.
	 *
	 * @return WP_Post|null
	 */
	private function requested_attachment(): ?WP_Post {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$action = isset( $_GET['action'] ) ? sanitize_key( wp_unslash( $_GET['action'] ) ) : '';
		$id     = isset( $_GET['post'] ) && is_numeric( $_GET['post'] ) ? (int) $_GET['post'] : 0;
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( 'edit' !== $action || $id <= 0 ) {
			return null;
		}

		$post = get_post( $id );

		return $post instanceof WP_Post && 'attachment' === $post->post_type ? $post : null;
	}

	/**
	 * Take the screen over, with the globals `post.php` would have set for what is printed.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( ! $this->should_take_over() ) {
			return;
		}

		global $post, $post_type, $post_type_object, $post_ID, $wp_meta_boxes; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited

		// phpcs:disable WordPress.WP.GlobalVariablesOverride.Prohibited -- what post.php itself sets before the header.
		$post             = get_post( $this->requested_attachment()->ID, OBJECT, 'edit' );
		$post_type        = 'attachment';
		$post_type_object = get_post_type_object( 'attachment' );
		$post_ID          = $post->ID;
		// phpcs:enable WordPress.WP.GlobalVariablesOverride.Prohibited

		/*
		 * No post lock is taken. The classic screen keeps its lock alive with the heartbeat; this
		 * page has none, so a lock taken here would go stale and, for its 150 seconds, send anyone
		 * else who opens the file to the classic takeover dialog for nothing. A lock the classic
		 * screen holds is still honoured (see `is_main_view()`).
		 */
		$this->attachment = $post;

		/*
		 * Before the header, where the classic screen does it, so a plugin that enqueues its
		 * box's assets from `add_meta_boxes` still gets them into the head. It also queues the
		 * classic image editor and hooks its form onto `edit_form_after_title`; this page has its
		 * own editor, so neither is drawn.
		 */
		require_once ABSPATH . 'wp-admin/includes/meta-boxes.php';
		register_and_do_post_meta_boxes( $post );
		remove_action( 'edit_form_after_title', 'edit_form_image_editor' );
		wp_dequeue_script( 'image-edit' );
		wp_dequeue_style( 'imgareaselect' );

		// An audio or video file's Featured image box opens the media modal, as it does there.
		if ( ! empty( $wp_meta_boxes['attachment']['side']['low']['postimagediv'] ) ) {
			wp_enqueue_media( [ 'post' => $post->ID ] );
		}

		parent::take_over();
	}

	/**
	 * The classic form, holding what plugins print and core's own boxes.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		$post = $this->attachment;

		if ( ! $post instanceof WP_Post ) {
			return;
		}

		$user_id = get_current_user_id();
		$hidden  = get_hidden_meta_boxes( get_current_screen() );
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings admin-redesign-attachment-legacy" hidden>
			<form name="post" action="<?php echo esc_url( admin_url( 'post.php' ) ); ?>" method="post" id="post"
				<?php
				/** This action is documented in wp-admin/edit-form-advanced.php */
				do_action( 'post_edit_form_tag', $post );
				?>
			>
				<?php wp_nonce_field( 'update-post_' . $post->ID ); ?>
				<input type="hidden" id="user-id" name="user_ID" value="<?php echo (int) $user_id; ?>" />
				<input type="hidden" id="hiddenaction" name="action" value="editpost" />
				<input type="hidden" id="originalaction" name="originalaction" value="editpost" />
				<input type="hidden" id="post_author" name="post_author" value="<?php echo esc_attr( (string) $post->post_author ); ?>" />
				<input type="hidden" id="post_type" name="post_type" value="attachment" />
				<input type="hidden" id="original_post_status" name="original_post_status" value="<?php echo esc_attr( $post->post_status ); ?>" />
				<input type="hidden" id="post_ID" name="post_ID" value="<?php echo (int) $post->ID; ?>" />
				<input type="hidden" id="referredby" name="referredby" value="<?php echo esc_url( admin_url( 'upload.php' ) ); ?>" />
				<?php
				$this->render_compat_fields( $post );
				$this->render_form_actions( $post );
				$this->render_meta_boxes( $post, $hidden );
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * Fields plugins add through `attachment_fields_to_edit`, as the classic screen prints them.
	 *
	 * @param WP_Post $post The attachment.
	 *
	 * @return void
	 */
	private function render_compat_fields( WP_Post $post ): void {
		$compat = get_compat_media_markup( $post->ID );
		$item   = (string) ( $compat['item'] ?? '' );

		if ( '' === trim( wp_strip_all_tags( $item, true ) ) && ! preg_match( '/<(input|select|textarea)\b/i', $item ) ) {
			return;
		}

		$this->render_box( 'attachment-compat', __( 'More details', 'admin-redesign-exploration' ), $item );
	}

	/**
	 * What plugins print on the classic form's own actions, kept to one section when there is any.
	 *
	 * @param WP_Post $post The attachment.
	 *
	 * @return void
	 */
	private function render_form_actions( WP_Post $post ): void {
		ob_start();
		/** This action is documented in wp-admin/edit-form-advanced.php */
		do_action( 'edit_form_top', $post );
		/** This action is documented in wp-admin/edit-form-advanced.php */
		do_action( 'edit_form_after_title', $post );
		/** This action is documented in wp-admin/edit-form-advanced.php */
		do_action( 'edit_form_after_editor', $post );
		/** This action is documented in wp-admin/edit-form-advanced.php */
		do_action( 'edit_form_advanced', $post );
		$html = (string) ob_get_clean();

		if ( '' === trim( $html ) ) {
			return;
		}

		// Hidden inputs and scripts only: keep them in the form, with no section around them.
		if ( '' === trim( wp_strip_all_tags( $html, true ) ) && ! preg_match( '/<(select|textarea)\b|<input\b(?![^>]*type=["\']hidden)/i', $html ) ) {
			echo $html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own output.
			return;
		}

		$this->render_box( 'attachment-form-extras', __( 'More settings', 'admin-redesign-exploration' ), $html );
	}

	/**
	 * Every meta box registered for attachments but the save box, in core's order.
	 *
	 * @param WP_Post  $post   The attachment.
	 * @param string[] $hidden Boxes the editor has hidden in Screen Options.
	 *
	 * @return void
	 */
	private function render_meta_boxes( WP_Post $post, array $hidden ): void {
		global $wp_meta_boxes;

		$boxes = $wp_meta_boxes['attachment'] ?? [];

		foreach ( self::CONTEXTS as $context ) {
			foreach ( self::PRIORITIES as $priority ) {
				foreach ( (array) ( $boxes[ $context ][ $priority ] ?? [] ) as $box ) {
					if ( ! is_array( $box ) || empty( $box['callback'] ) || in_array( $box['id'], self::SKIPPED_BOXES, true ) ) {
						continue;
					}

					if ( $this->is_covered_taxonomy_box( $box ) ) {
						continue;
					}

					ob_start();
					call_user_func( $box['callback'], $post, $box );
					$html = (string) ob_get_clean();

					$this->render_box( (string) $box['id'], (string) $box['title'], $html, in_array( $box['id'], $hidden, true ) );
				}
			}
		}
	}

	/**
	 * Whether a box is core's own term box for a taxonomy the details form already edits.
	 *
	 * Every taxonomy `MediaScreen::get_taxonomies()` lists has a control in the details form, saved
	 * over REST. Core's checkbox list or tag box for it would be a second, older copy of that
	 * control, and one that needs `post.js` for its tabs and its "Add" link. It would also post its
	 * stale ticks with the classic form after the REST save had written new ones. A box a plugin
	 * draws itself (its own `meta_box_cb`) is kept: it may do more than pick terms.
	 *
	 * @param array<string, mixed> $box A registered meta box.
	 *
	 * @return bool
	 */
	private function is_covered_taxonomy_box( array $box ): bool {
		if ( ! in_array( $box['callback'], [ 'post_categories_meta_box', 'post_tags_meta_box' ], true ) ) {
			return false;
		}

		$taxonomy = (string) ( $box['args']['taxonomy'] ?? '' );

		return in_array( $taxonomy, array_column( MediaScreen::get_taxonomies(), 'slug' ), true );
	}

	/**
	 * One section of the form. The box keeps its id and its `.inside`, which is what a plugin's
	 * styles and scripts for it select by.
	 *
	 * @param string $id     Box id.
	 * @param string $title  Box title, which may contain markup, as core prints it.
	 * @param string $html   Its content.
	 * @param bool   $hidden Whether the editor hid it: still in the form, not on screen.
	 *
	 * @return void
	 */
	private function render_box( string $id, string $title, string $html, bool $hidden = false ): void {
		?>
		<section id="<?php echo esc_attr( $id ); ?>" class="admin-redesign-attachment-box"<?php echo $hidden ? ' hidden' : ''; ?>>
			<?php if ( '' !== trim( $title ) ) : ?>
				<h3 class="admin-redesign-attachment-box__title"><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- printed as core prints it. ?></h3>
			<?php endif; ?>
			<div class="inside"><?php echo $html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own output. ?></div>
		</section>
		<?php
	}

	/**
	 * The REST record the page reads, preloaded.
	 *
	 * @return string|null
	 */
	protected function first_batch_path(): ?string {
		return $this->attachment instanceof WP_Post
			? add_query_arg(
				[
					'context' => 'edit',
					'_embed'  => 'author,wp:attached-to',
				],
				'/wp/v2/media/' . $this->attachment->ID
			)
			: null;
	}

	/**
	 * Hand the app its config, and the Media Library's beside it: the details form reads that one.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		parent::enqueue_config();

		if ( $this->is_taking_over ) {
			MediaScreen::add_config_to( $this->handle() . '-config' );
		}
	}

	/**
	 * What the page needs that the REST record does not carry.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$post = $this->attachment;

		if ( ! $post instanceof WP_Post ) {
			return [];
		}

		$backup = get_post_meta( $post->ID, '_wp_attachment_backup_sizes', true );

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading flags for the page.
		$message     = isset( $_GET['message'] ) ? absint( $_GET['message'] ) : 0;
		$open_editor = isset( $_GET['image-editor'] );
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return [
			'id'              => $post->ID,
			'title'           => $this->title(),
			'classicUrl'      => add_query_arg( 'classic', '1', get_edit_post_link( $post->ID, 'url' ) ),
			'libraryUrl'      => MediaScreen::is_boot_supported() && Settings::is_enabled( Constants::SCREEN_MEDIA )
				? MediaScreen::get_page_url()
				: admin_url( 'upload.php' ),
			'ajaxUrl'         => admin_url( 'admin-ajax.php' ),
			'imageEditor'     => [
				'canEdit'    => wp_attachment_is_image( $post ) && wp_image_editor_supports( [ 'mime_type' => $post->post_mime_type ] ),
				'nonce'      => wp_create_nonce( 'image_editor-' . $post->ID ),
				'canRestore' => is_array( $backup ) && isset( $backup['full-orig'] ),
				'open'       => $open_editor,
			],
			// Core's own message after a classic save (`redirect_post()`): every one of them is
			// "Media file updated." for an attachment.
			'saved'           => $message > 0,
			'legacyElementId' => self::LEGACY_ELEMENT_ID,
		];
	}
}
