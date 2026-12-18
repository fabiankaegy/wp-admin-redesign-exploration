<?php
/**
 * The Site Menu block: shows the site menu.
 *
 * It has no `ref` and no menu record of its own, so there is no menu to select, no unsaved-menu
 * or deleted-menu state and no fallback to create. It renders a Navigation block built from the
 * site menu, so it keeps Navigation's responsive overlay, submenus, styles and interactivity
 * without copying any of it.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * SiteMenuBlock.
 *
 * @package AdminRedesign\SiteMenu
 */
class SiteMenuBlock implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Editor script handle and asset name.
	 *
	 * @var string
	 */
	private const HANDLE = 'admin-redesign-site-menu-block';

	/**
	 * Asset name in `dist/js/`.
	 *
	 * @var string
	 */
	private const ASSET_SLUG = 'site-menu-block';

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
		$this->setup_asset_vars(
			dist_path: ADMIN_REDESIGN_DIST_PATH,
			fallback_version: ADMIN_REDESIGN_VERSION
		);

		add_action( 'init', [ $this, 'register_block' ] );
	}

	/**
	 * Register the block and its editor script.
	 *
	 * @return void
	 */
	public function register_block(): void {
		$args = [ 'render_callback' => [ $this, 'render' ] ];

		if ( file_exists( ADMIN_REDESIGN_DIST_PATH . 'js/' . self::ASSET_SLUG . '.js' ) ) {
			wp_register_script(
				self::HANDLE,
				ADMIN_REDESIGN_DIST_URL . 'js/' . self::ASSET_SLUG . '.js',
				$this->get_asset_info( self::ASSET_SLUG, 'dependencies' ),
				$this->get_asset_info( self::ASSET_SLUG, 'version' ),
				true
			);
			wp_add_inline_script(
				self::HANDLE,
				'window.adminRedesignSiteMenu = ' . wp_json_encode(
					[
						'manageUrl' => SiteStructureScreen::get_page_url(),
						'canManage' => current_user_can( SiteMenuController::CAPABILITY ),
					],
					JSON_HEX_TAG | JSON_UNESCAPED_SLASHES
				) . ';',
				'before'
			);
			wp_set_script_translations( self::HANDLE, 'admin-redesign-exploration' );

			$args['editor_script_handles'] = [ self::HANDLE ];
		}

		register_block_type( ADMIN_REDESIGN_PATH . 'assets/blocks/site-menu', $args );
	}

	/**
	 * Render the site menu as a Navigation block.
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 *
	 * @return string
	 */
	public function render( array $attributes ): string {
		$items = SiteStructure::for_render();

		if ( empty( $items ) ) {
			return '';
		}

		return render_block(
			[
				'blockName'    => 'core/navigation',
				'attrs'        => self::navigation_attributes( $attributes ),
				'innerBlocks'  => self::inner_blocks( $items ),
				'innerHTML'    => '',
				'innerContent' => [],
			]
		);
	}

	/**
	 * Navigation's attributes from this block's.
	 *
	 * Colors arrive through the color support (`textColor`, `style.color.text`) and Navigation
	 * reads its own (`textColor`, `customTextColor`). The layout controls map onto Navigation's
	 * flex layout.
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 *
	 * @return array<string, mixed>
	 */
	public static function navigation_attributes( array $attributes ): array {
		$style = is_array( $attributes['style'] ?? null ) ? $attributes['style'] : [];
		$nav   = [
			'overlayMenu'       => $attributes['overlayMenu'] ?? 'mobile',
			'submenuVisibility' => $attributes['submenuVisibility'] ?? 'hover',
			'showSubmenuIcon'   => $attributes['showSubmenuIcon'] ?? true,
			'hasIcon'           => $attributes['hasIcon'] ?? true,
			'icon'              => $attributes['icon'] ?? 'handle',
			'layout'            => [
				'type'           => 'flex',
				'orientation'    => $attributes['orientation'] ?? 'horizontal',
				'justifyContent' => $attributes['justifyContent'] ?? 'left',
				'flexWrap'       => $attributes['flexWrap'] ?? 'wrap',
			],
		];

		foreach ( [ 'textColor', 'backgroundColor', 'fontSize', 'fontFamily', 'align', 'anchor' ] as $key ) {
			if ( ! empty( $attributes[ $key ] ) ) {
				$nav[ $key ] = $attributes[ $key ];
			}
		}

		if ( ! empty( $style['color']['text'] ) ) {
			$nav['customTextColor'] = $style['color']['text'];
		}

		if ( ! empty( $style['color']['background'] ) ) {
			$nav['customBackgroundColor'] = $style['color']['background'];
		}

		$nav_style = array_filter(
			[
				'typography' => $style['typography'] ?? null,
				'spacing'    => isset( $style['spacing']['blockGap'] ) ? [ 'blockGap' => $style['spacing']['blockGap'] ] : null,
			]
		);

		if ( ! empty( $nav_style ) ) {
			$nav['style'] = $nav_style;
		}

		return $nav;
	}

	/**
	 * Navigation link and submenu blocks for the menu items.
	 *
	 * @param array<int, array<string, mixed>> $items Items from `SiteStructure::for_render()`.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function inner_blocks( array $items ): array {
		$blocks = [];

		foreach ( $items as $item ) {
			$attrs = [
				'label' => esc_html( (string) $item['label'] ),
				'url'   => (string) $item['url'],
			];

			if ( in_array( $item['kind'], [ 'page', 'homepage', 'posts-page' ], true ) && $item['id'] ) {
				$attrs += [
					'kind' => 'post-type',
					'type' => 'page',
					'id'   => (int) $item['id'],
				];
			} elseif ( in_array( $item['kind'], [ 'category', 'tag' ], true ) ) {
				$attrs['kind'] = 'taxonomy';
				$attrs['type'] = $item['kind'];
			} else {
				$attrs['kind'] = 'custom';
			}

			$children = self::inner_blocks( (array) $item['children'] );

			$blocks[] = [
				'blockName'    => empty( $children ) ? 'core/navigation-link' : 'core/navigation-submenu',
				'attrs'        => $attrs,
				'innerBlocks'  => $children,
				'innerHTML'    => '',
				'innerContent' => array_fill( 0, count( $children ), null ),
			];
		}

		return $blocks;
	}
}
