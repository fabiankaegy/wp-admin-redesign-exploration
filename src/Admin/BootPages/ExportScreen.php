<?php
/**
 * Tools → Export as a boot page, rendered in place on `export.php`.
 *
 * Drawn by the generic settings page from a schema. The download is core's own: the app writes
 * its choices into core's field names on a GET form to `export.php` with `download=true`, the
 * request core's handler answers with the WXR file. Whatever plugins print on `export_filters`
 * is in the same form, so their filters are sent along and read by their own `export_args`
 * callbacks.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * ExportScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ExportScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-export-form';

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'export.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_EXPORT;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Export' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * The generic settings page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return AbstractCoreSettingsScreen::GENERIC_PAGE;
	}

	/**
	 * The generic page's config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignCoreSettings';
	}

	/**
	 * Same as the classic menu item.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'export';
	}

	/**
	 * Under Tools.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'tools.php';
	}

	/**
	 * Not the download itself.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return ! isset( $_GET['download'] );
	}

	/**
	 * Core's GET form, with whatever plugins print on `export_filters`.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<form method="get" id="export-filters" action="<?php echo esc_url( admin_url( 'export.php' ) ); ?>">
				<input type="hidden" name="download" value="true" />
				<?php
				ob_start();
				/** This action is documented in wp-admin/export.php */
				do_action( 'export_filters' );
				LegacySection::render_split(
					(string) ob_get_clean(),
					__( 'More options', 'admin-redesign-exploration' ),
					'<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>'
				);
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * The months a post type has content in, newest first, as core's date selects offer them.
	 *
	 * @param string $post_type Post type.
	 * @param string $first     Label of the empty choice.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function month_elements( string $post_type, string $first ): array {
		global $wpdb, $wp_locale;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- the query core's export_date_options() runs.
		$months = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT YEAR( post_date ) AS year, MONTH( post_date ) AS month FROM $wpdb->posts WHERE post_type = %s AND post_status != 'auto-draft' ORDER BY post_date DESC",
				$post_type
			)
		);

		$elements = [
			[
				'value' => '0',
				'label' => $first,
			],
		];

		foreach ( (array) $months as $date ) {
			if ( 0 === (int) $date->year ) {
				continue;
			}

			$month      = zeroise( (int) $date->month, 2 );
			$elements[] = [
				'value' => $date->year . '-' . $month,
				'label' => $wp_locale->get_month( $month ) . ' ' . $date->year,
			];
		}

		return $elements;
	}

	/**
	 * People who have written content of a post type.
	 *
	 * @param string $post_type Post type.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function author_elements( string $post_type ): array {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- the query core's export screen runs.
		$ids      = $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT post_author FROM {$wpdb->posts} WHERE post_type = %s", $post_type ) );
		$elements = [
			[
				'value' => '0',
				'label' => __( 'All' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
		];

		foreach ( get_users( [ 'include' => array_map( 'intval', $ids ) ] ) as $user ) {
			$elements[] = [
				'value' => (string) $user->ID,
				'label' => $user->display_name,
			];
		}

		return $elements;
	}

	/**
	 * Statuses, "All" first.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function status_elements(): array {
		$elements = [
			[
				'value' => '0',
				'label' => __( 'All' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
		];

		foreach ( get_post_stati( [ 'internal' => false ], 'objects' ) as $status ) {
			$elements[] = [
				'value' => (string) $status->name,
				'label' => (string) $status->label,
			];
		}

		return $elements;
	}

	/**
	 * The schema.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$content = [
			[
				'value'       => 'all',
				'label'       => __( 'All content', 'admin-redesign-exploration' ),
				'description' => __( 'Posts, pages, comments, custom fields, terms, navigation menus and custom posts.', 'admin-redesign-exploration' ),
			],
			[
				'value' => 'posts',
				'label' => _x( 'Posts', 'post type general name' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
			[
				'value' => 'pages',
				'label' => __( 'Pages' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
		];

		foreach ( get_post_types( [ '_builtin' => false, 'can_export' => true ], 'objects' ) as $post_type ) {
			$content[] = [
				'value' => (string) $post_type->name,
				'label' => (string) $post_type->label,
			];
		}

		$content[] = [
			'value' => 'attachment',
			'label' => __( 'Media' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		];

		$categories = [
			[
				'value' => '0',
				'label' => __( 'All' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
		];

		foreach ( get_categories( [ 'hide_empty' => true ] ) as $category ) {
			$categories[] = [
				'value' => (string) $category->term_id,
				'label' => $category->name,
			];
		}

		$when = static fn ( string $value ): array => [
			'field'  => 'content',
			'equals' => $value,
		];

		$start = __( 'Start date', 'admin-redesign-exploration' );
		$end   = __( 'End date', 'admin-redesign-exploration' );
		$from  = __( '&mdash; Select &mdash;' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		$from  = html_entity_decode( $from );

		$fields = [
			[
				'id'       => 'content',
				'label'    => __( 'Choose what to export', 'admin-redesign-exploration' ),
				'type'     => 'radio',
				'elements' => $content,
			],
		];
		$values = [ 'content' => 'all' ];

		foreach ( [
			'post'       => [ 'posts', true ],
			'page'       => [ 'pages', false ],
			'attachment' => [ 'attachment', false ],
		] as $type => [ $choice, $has_categories ] ) {
			$prefix = 'attachment' === $type ? 'attachment' : $type;

			if ( $has_categories ) {
				$fields[]      = [
					'id'          => 'cat',
					'label'       => __( 'Category', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'elements'    => $categories,
					'visibleWhen' => $when( $choice ),
				];
				$values['cat'] = '0';
			}

			if ( 'attachment' !== $type ) {
				$fields[]                       = [
					'id'          => $prefix . '_author',
					'label'       => __( 'Author', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'elements'    => self::author_elements( $type ),
					'visibleWhen' => $when( $choice ),
				];
				$values[ $prefix . '_author' ] = '0';
			}

			$months                            = self::month_elements( $type, $from );
			$fields[]                          = [
				'id'          => $prefix . '_start_date',
				'label'       => $start,
				'type'        => 'select',
				'elements'    => $months,
				'visibleWhen' => $when( $choice ),
			];
			$fields[]                          = [
				'id'          => $prefix . '_end_date',
				'label'       => $end,
				'type'        => 'select',
				'elements'    => $months,
				'visibleWhen' => $when( $choice ),
			];
			$values[ $prefix . '_start_date' ] = '0';
			$values[ $prefix . '_end_date' ]   = '0';

			if ( 'attachment' !== $type ) {
				$fields[]                      = [
					'id'          => $prefix . '_status',
					'label'       => __( 'Status', 'admin-redesign-exploration' ),
					'type'        => 'select',
					'elements'    => self::status_elements(),
					'visibleWhen' => $when( $choice ),
				];
				$values[ $prefix . '_status' ] = '0';
			}
		}

		return [
			'title'             => $this->title(),
			'description'       => __( 'Download a file with your site’s content, to move it to another WordPress site or keep a copy.', 'admin-redesign-exploration' ),
			'docs'              => 'https://wordpress.org/documentation/article/tools-export-screen/',
			'saveMode'          => 'classic',
			'saveAlways'        => true,
			'saveLabel'         => __( 'Download export file', 'admin-redesign-exploration' ),
			'saveHint'          => __( 'An XML file in the WordPress export format (WXR).', 'admin-redesign-exploration' ),
			'classicUrl'        => $this->get_classic_url(),
			'isMultisite'       => is_multisite(),
			'legacyElementId'   => self::LEGACY_ELEMENT_ID,
			'hasLegacySections' => true,
			'settingsErrors'    => [],
			'sections'          => [
				[
					'id'          => 'content',
					'title'       => __( 'Content', 'admin-redesign-exploration' ),
					'description' => __( 'Everything, or one kind of content. Narrow posts and pages down by author, date or status.', 'admin-redesign-exploration' ),
					'fields'      => [
						'content',
						'cat',
						'post_author',
						[ 'post_start_date', 'post_end_date' ],
						'post_status',
						'page_author',
						[ 'page_start_date', 'page_end_date' ],
						'page_status',
						[ 'attachment_start_date', 'attachment_end_date' ],
					],
				],
			],
			'fields'            => $fields,
			'values'            => $values,
		];
	}
}
