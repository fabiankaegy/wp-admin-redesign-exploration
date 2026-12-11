<?php
/**
 * The built-in title write.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;

/**
 * TitleProvider module.
 *
 * The one field the shell ships an update provider for. Inline title editing is the reason
 * most people want a DataViews list in the first place, and a field endpoint with no provider
 * behind it is a 404 dressed up as a feature — so the shell owns this one rather than leaving
 * it to the site.
 *
 * Every other editable field belongs to whoever added it, through the same filter.
 *
 * @package AdminRedesign\Providers
 */
class TitleProvider implements ModuleInterface {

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
	 * Priority 20, so a site that wants different title semantics (a slug that follows the
	 * title, a validation rule) can claim the field at the default priority and this never
	 * runs.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( Filters::UPDATE_FIELD, [ $this, 'update_title' ], 20, 5 );
	}

	/**
	 * Write a new title.
	 *
	 * @param true|WP_Error|null $result    Result so far; a non-null value means somebody
	 *                                      already handled this field.
	 * @param int                $post_id   Post ID.
	 * @param string             $field     DataViews field id.
	 * @param mixed              $value     New value.
	 * @param string             $post_type Post type slug.
	 *
	 * @return true|WP_Error|null
	 */
	public function update_title( $result, int $post_id, string $field, $value, string $post_type ) {
		unset( $post_type );

		if ( null !== $result || 'title' !== $field ) {
			return $result;
		}

		/*
		 * An empty title is allowed — core allows it, the classic quick-edit allows it, and the
		 * list renders "(no title)" for it, exactly as `edit.php` does. Refusing it here would
		 * be this plugin inventing a rule the rest of WordPress does not have.
		 */
		$title = sanitize_text_field( (string) $value );

		$updated = wp_update_post(
			[
				'ID'         => $post_id,
				'post_title' => $title,
			],
			true
		);

		if ( is_wp_error( $updated ) ) {
			return $updated;
		}

		return true;
	}
}
