<?php
/**
 * The single term editor (`term.php`: Edit Category, Edit Tag, …) as a boot page, rendered in
 * place.
 *
 * Drawn by the term screens' own page (`admin-redesign-terms`) in its edit mode, with the same
 * form the split view puts beside the list: name, slug, parent, description and the taxonomy's
 * registered meta, saved over REST to `/wp/v2/{rest_base}/{id}`.
 *
 * What plugins print on this screen is printed here too, as core prints it, inside core's own
 * `edittag` form: `{$taxonomy}_term_edit_form_tag` on the form tag, `{$taxonomy}_term_edit_form_top`,
 * `{$taxonomy}_edit_form_fields` and `{$taxonomy}_edit_form` (and their deprecated aliases). The app
 * moves that form into the page as sections, so plugin scripts bound to it keep working, and when
 * one of its fields changed Save submits it to `edit-tags.php` with core's `editedtag` action and
 * nonce. Core runs `wp_update_term()` with the POST, the `edit_term` / `edited_{$taxonomy}`
 * callbacks that save plugin fields read it, and core redirects back here with its message.
 *
 * A term whose taxonomy has no DataViews term screen (unregistered, or switched off) keeps the
 * classic screen, as do `?classic=1` and every POST.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\TermEditReturnLink;
use AdminRedesign\Constants;
use AdminRedesign\REST\TermsController;
use AdminRedesign\Settings;
use AdminRedesign\TermLists;
use WP_Taxonomy;
use WP_Term;

/**
 * TermEditScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class TermEditScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-term-edit-form';

	/**
	 * Whether this request is drawn by the boot page. Read by `TermEditReturnLink`, which prints
	 * its link on the classic screen only.
	 *
	 * @var bool
	 */
	private static bool $rendering = false;

	/**
	 * The term this request edits, once resolved. False until then.
	 *
	 * @var WP_Term|null|false
	 */
	private $term = false;

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'term.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_TERM_EDIT;
	}

	/**
	 * The taxonomy's own "Edit Category" label, as core titles the screen.
	 *
	 * @return string
	 */
	public function title(): string {
		$taxonomy = $this->taxonomy_object();

		return $taxonomy ? (string) $taxonomy->labels->edit_item : __( 'Edit Tag' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * The term screens' page, in its edit mode.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return TermsScreen::PAGE_DIR;
	}

	/**
	 * The term screens' config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return TermsScreen::CONFIG_VAR;
	}

	/**
	 * What core's `term.php` checks.
	 *
	 * @return bool
	 */
	protected function user_can_view(): bool {
		$term = $this->term();

		return null !== $term && current_user_can( 'edit_term', $term->term_id );
	}

	/**
	 * Only a term whose taxonomy has a term screen that is switched on.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		return null !== $this->list_config();
	}

	/**
	 * The menu the term's list lives under: the one the request names, as core picks it.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		$config = $this->list_config();

		if ( null === $config ) {
			return 'edit.php';
		}

		$post_type = $this->request_post_type();
		$parents   = TermsScreen::get_parent_slugs( $config );
		$wanted    = 'attachment' === $post_type ? 'upload.php' : ( '' === $post_type || 'post' === $post_type ? 'edit.php' : 'edit.php?post_type=' . $post_type );

		return in_array( $wanted, $parents, true ) ? $wanted : TermsScreen::get_primary_parent_slug( $config );
	}

	/**
	 * The term list's own menu item.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		$config = $this->list_config();

		return null !== $config ? (string) $config['pageSlug'] : '';
	}

	/**
	 * Whether the boot page draws this request.
	 *
	 * @return bool
	 */
	public static function is_rendering(): bool {
		return self::$rendering;
	}

	/**
	 * Mark the request as the boot page's before the header prints, so the classic return link
	 * stands down.
	 *
	 * @return void
	 */
	public function take_over(): void {
		self::$rendering = $this->should_take_over();

		parent::take_over();
	}

	/**
	 * The term `tag_ID` names, in the taxonomy the request names (or its own), or null.
	 *
	 * @return WP_Term|null
	 */
	private function term(): ?WP_Term {
		if ( false !== $this->term ) {
			return $this->term;
		}

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading which term to show.
		$id       = isset( $_REQUEST['tag_ID'] ) ? absint( $_REQUEST['tag_ID'] ) : 0;
		$taxonomy = isset( $_REQUEST['taxonomy'] ) ? sanitize_key( wp_unslash( $_REQUEST['taxonomy'] ) ) : '';
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		$term       = $id ? get_term( $id, $taxonomy ) : null;
		$this->term = $term instanceof WP_Term ? $term : null;

		return $this->term;
	}

	/**
	 * The term's taxonomy, or null.
	 *
	 * @return WP_Taxonomy|null
	 */
	private function taxonomy_object(): ?WP_Taxonomy {
		$term     = $this->term();
		$taxonomy = $term ? get_taxonomy( $term->taxonomy ) : false;

		return $taxonomy instanceof WP_Taxonomy ? $taxonomy : null;
	}

	/**
	 * The term list config of the term's taxonomy, when its screen is registered and on.
	 *
	 * @return array<string, mixed>|null
	 */
	private function list_config(): ?array {
		$taxonomy = $this->taxonomy_object();

		if ( null === $taxonomy || ! $taxonomy->show_ui || ! Settings::is_enabled( Settings::taxonomy_key( $taxonomy->name ) ) ) {
			return null;
		}

		return TermLists::registry()->get( $taxonomy->name );
	}

	/**
	 * The `post_type` the request came with, as core reads it for the menu.
	 *
	 * @return string
	 */
	private function request_post_type(): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return isset( $_GET['post_type'] ) ? sanitize_key( wp_unslash( $_GET['post_type'] ) ) : '';
	}

	/**
	 * Core's `edittag` form with everything plugins print into it, laid out as sections.
	 *
	 * Fields printed on `{$taxonomy}_edit_form_fields` are table rows, so they share one "More
	 * fields" section. Output of the other hooks is split at its headings, one section each, as
	 * the other screens do with plugin markup. Hidden until the app moves it in.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		$tag = $this->term();

		if ( null === $tag ) {
			return;
		}

		$taxonomy = $tag->taxonomy;
		$intro    = '<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>';
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<?php
			/** This action is documented in wp-admin/edit-tag-form.php */
			do_action( "{$taxonomy}_pre_edit_form", $tag, $taxonomy );
			?>
			<form name="edittag" id="edittag" method="post" action="<?php echo esc_url( admin_url( 'edit-tags.php' ) ); ?>" class="validate"
				<?php
				/** This action is documented in wp-admin/edit-tag-form.php */
				do_action( "{$taxonomy}_term_edit_form_tag" );
				?>
			>
				<input type="hidden" name="action" value="editedtag" />
				<input type="hidden" name="tag_ID" value="<?php echo esc_attr( (string) $tag->term_id ); ?>" />
				<input type="hidden" name="taxonomy" value="<?php echo esc_attr( $taxonomy ); ?>" />
				<?php
				wp_original_referer_field( true, 'previous' );
				wp_nonce_field( 'update-tag_' . $tag->term_id );

				ob_start();
				/** This action is documented in wp-admin/edit-tag-form.php */
				do_action( "{$taxonomy}_term_edit_form_top", $tag, $taxonomy );
				LegacySection::render_split( (string) ob_get_clean(), __( 'More fields', 'admin-redesign-exploration' ), $intro );

				$this->render_core_fields( $tag );

				ob_start();
				$this->do_deprecated_action( 'form_fields', $tag );
				/** This action is documented in wp-admin/edit-tag-form.php */
				do_action( "{$taxonomy}_edit_form_fields", $tag, $taxonomy );
				$rows = (string) ob_get_clean();

				if ( '' !== trim( $rows ) ) {
					LegacySection::render(
						esc_html__( 'More fields', 'admin-redesign-exploration' ),
						$intro,
						'<table class="form-table" role="presentation">' . $rows . '</table>'
					);
				}

				ob_start();
				$this->do_deprecated_action( 'form', $tag );
				/** This action is documented in wp-admin/edit-tag-form.php */
				do_action( "{$taxonomy}_edit_form", $tag, $taxonomy );
				LegacySection::render_split( (string) ob_get_clean(), __( 'More settings', 'admin-redesign-exploration' ), $intro );
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * Core's own fields, as core prints them (`edit-tag-form.php`), hidden.
	 *
	 * The page edits them in its form, but plugin scripts written for the classic screen read
	 * and write them by id: Yoast SEO's analysis reads `#name`, `#slug` and `#description` for its
	 * snippet preview, writes `#slug` from its snippet editor, and moves its own description
	 * editor into `.term-description-wrap`. The app keeps them in step with its form both ways,
	 * and they are posted with the plugin fields, so a classic save stores what the form shows.
	 *
	 * @param WP_Term $tag Term.
	 *
	 * @return void
	 */
	private function render_core_fields( WP_Term $tag ): void {
		$edit = get_term( $tag->term_id, $tag->taxonomy, OBJECT, 'edit' );

		if ( ! $edit instanceof WP_Term ) {
			return;
		}

		/** This filter is documented in wp-admin/edit-tag-form.php */
		$slug = apply_filters( 'editable_slug', $edit->slug, $edit );
		?>
		<table class="form-table admin-redesign-term-core-fields" role="presentation" hidden>
			<tr class="form-field form-required term-name-wrap">
				<th scope="row"><label for="name"><?php echo esc_html_x( 'Name', 'term name' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string. ?></label></th>
				<td><input name="name" id="name" type="text" value="<?php echo esc_attr( $edit->name ); ?>" size="40" aria-required="true" /></td>
			</tr>
			<tr class="form-field term-slug-wrap">
				<th scope="row"><label for="slug"><?php esc_html_e( 'Slug' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string. ?></label></th>
				<td><input name="slug" id="slug" type="text" value="<?php echo esc_attr( (string) $slug ); ?>" size="40" /></td>
			</tr>
			<?php if ( is_taxonomy_hierarchical( $tag->taxonomy ) ) : ?>
				<tr class="form-field term-parent-wrap">
					<td><input name="parent" id="parent" type="hidden" value="<?php echo esc_attr( (string) $edit->parent ); ?>" /></td>
				</tr>
			<?php endif; ?>
			<tr class="form-field term-description-wrap">
				<th scope="row"><label for="description"><?php esc_html_e( 'Description' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string. ?></label></th>
				<td><textarea name="description" id="description" rows="5" cols="50" class="large-text"><?php echo $edit->description; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped by the term's `edit` filter, as core prints it. ?></textarea></td>
			</tr>
		</table>
		<?php
	}

	/**
	 * Core's back-compat hooks from before `{$taxonomy}_edit_form_fields` and `{$taxonomy}_edit_form`.
	 *
	 * @param string  $which `form_fields` or `form`.
	 * @param WP_Term $tag   Term.
	 *
	 * @return void
	 */
	private function do_deprecated_action( string $which, WP_Term $tag ): void {
		$replacement = 'form_fields' === $which ? '{$taxonomy}_edit_form_fields' : '{$taxonomy}_edit_form';

		if ( 'category' === $tag->taxonomy ) {
			do_action_deprecated( "edit_category_{$which}", [ $tag ], '3.0.0', $replacement );
		} elseif ( 'link_category' === $tag->taxonomy ) {
			do_action_deprecated( "edit_link_category_{$which}", [ $tag ], '3.0.0', $replacement );
		} else {
			do_action_deprecated( "edit_tag_{$which}", [ $tag ], '3.0.0', $replacement );
		}
	}

	/**
	 * The term screen's config, plus the term and what the editor needs around it.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$config   = (array) $this->list_config();
		$tag      = $this->term();
		$taxonomy = $this->taxonomy_object();
		$screen   = new TermsScreen( $config );

		$screen->enqueue_extra_assets();

		$payload = $screen->get_app_config();

		if ( null === $tag || null === $taxonomy ) {
			return $payload;
		}

		$return = [
			'taxonomy' => $tag->taxonomy,
			'tag_ID'   => $tag->term_id,
		];

		if ( '' !== $this->request_post_type() ) {
			$return['post_type'] = $this->request_post_type();
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- carried along, validated where it is read.
		if ( isset( $_GET[ TermEditReturnLink::RETURN_ARG ] ) ) {
			$return[ TermEditReturnLink::RETURN_ARG ] = rawurlencode( esc_url_raw( wp_unslash( $_GET[ TermEditReturnLink::RETURN_ARG ] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		}

		$payload['term']       = TermsController::shape_row( $tag, $tag->taxonomy );
		$payload['classicUrl'] = add_query_arg( [ ...$return, 'classic' => '1' ], admin_url( 'term.php' ) );
		$payload['editor']     = [
			'title'           => $this->title(),
			'backUrl'         => TermEditReturnLink::resolve_return_url( $config ),
			// "All Categories", the list's own menu label, as "All users" leads back from a user.
			'backLabel'       => html_entity_decode( (string) $taxonomy->labels->all_items, ENT_QUOTES, get_bloginfo( 'charset' ) ),
			'legacyElementId' => self::LEGACY_ELEMENT_ID,
			'message'         => self::get_message( $tag->taxonomy ),
		];

		return $payload;
	}

	/**
	 * The result of the classic save this page came back from, as core words it.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array{type: string, text: string}|null
	 */
	private static function get_message( string $taxonomy ): ?array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a result code.
		if ( empty( $_GET['message'] ) ) {
			return null;
		}

		// Sets `$message` from `$_REQUEST['message']` and `$taxonomy`, through `term_updated_messages`.
		$message = false;
		require ABSPATH . 'wp-admin/includes/edit-tag-messages.php';

		if ( ! is_string( $message ) || '' === $message ) {
			return null;
		}

		return [
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a result code.
			'type' => isset( $_GET['error'] ) ? 'error' : 'success',
			'text' => wp_strip_all_tags( $message ),
		];
	}
}
