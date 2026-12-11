<?php
/**
 * The inline single-field write.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Lists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_Post;
use WP_REST_Request;
use WP_REST_Response;

/**
 * FieldController module.
 *
 * One route for "the editor changed one cell". It owns no fields of its own: the write is
 * dispatched through the update-field filter, and a field nobody claims is a 404 rather than
 * a silent no-op — an edit that appears to save and does not is worse than an error.
 *
 * The post type comes from the post, never from the request. A caller cannot name a post type
 * that disagrees with the post it is writing to, so there is no shape of request where the
 * capability check and the dispatched write are about different things.
 *
 * @package AdminRedesign\REST
 */
class FieldController implements ModuleInterface {

	use Module;

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return true;
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'rest_api_init', [ $this, 'register_routes' ] );
	}

	/**
	 * Register the field route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_FIELD,
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'update_field' ],
				'permission_callback' => [ $this, 'check_write_permission' ],
				'args'                => [
					'postId' => [
						'type'              => 'integer',
						'required'          => true,
						'sanitize_callback' => 'absint',
					],
					'field'  => [
						'type'              => 'string',
						'required'          => true,
						// Not `sanitize_key()`: DataViews field ids are camelCase, and
						// lowercasing `featuredImage` into `featuredimage` would silently
						// stop matching the provider that owns it.
						'sanitize_callback' => [ self::class, 'sanitize_field_id' ],
					],
					'value'  => [
						'required' => false,
					],
				],
			]
		);
	}

	/**
	 * Strip a DataViews field id to the characters an id may contain, preserving case.
	 *
	 * @param mixed $value Raw field id.
	 *
	 * @return string
	 */
	public static function sanitize_field_id( $value ): string {
		return (string) preg_replace( '/[^A-Za-z0-9_\-]/', '', (string) $value );
	}

	/**
	 * Write permission: `edit_post` on the specific post.
	 *
	 * The per-post check, not the post type's blanket `edit_posts`: an author may edit their
	 * own drafts and nothing else, and this endpoint has to respect that distinction.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool
	 */
	public function check_write_permission( WP_REST_Request $request ): bool {
		$post_id = (int) $request->get_param( 'postId' );

		return $post_id > 0 && current_user_can( 'edit_post', $post_id );
	}

	/**
	 * Dispatch the write, and hand back the reshaped row.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function update_field( WP_REST_Request $request ) {
		$post_id = (int) $request->get_param( 'postId' );
		$field   = self::sanitize_field_id( $request->get_param( 'field' ) );
		$value   = $request->get_param( 'value' );

		if ( '' === $field ) {
			return new WP_Error(
				'admin_redesign_bad_field',
				__( 'That is not a field name.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		$post = get_post( $post_id );

		if ( ! $post instanceof WP_Post ) {
			return new WP_Error(
				'admin_redesign_bad_post',
				__( 'That post could not be found.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		$post_type = (string) $post->post_type;

		if ( null === Lists::registry()->get( $post_type ) ) {
			return new WP_Error(
				'admin_redesign_unknown_type',
				__( 'That post type does not have a DataViews list.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		/** This filter is documented in src/Filters.php */
		$result = apply_filters( Filters::UPDATE_FIELD, null, $post_id, $field, $value, $post_type );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		if ( true !== $result ) {
			return new WP_Error(
				'admin_redesign_unhandled_field',
				sprintf(
					/* translators: %s: DataViews field id. */
					__( 'Nothing knows how to save the “%s” field.', 'admin-redesign-exploration' ),
					$field
				),
				[ 'status' => 404 ]
			);
		}

		$updated = get_post( $post_id );

		return rest_ensure_response(
			[
				'success' => true,
				'row'     => $updated instanceof WP_Post
					? ListController::shape_row( $updated, $post_type )
					: null,
			]
		);
	}
}
