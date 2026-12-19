<?php
/**
 * PluginCore.
 *
 * @package AdminRedesign\Core
 */

namespace AdminRedesign\Core;

use AdminRedesign\Framework\ModuleInterface;

/**
 * Boots the plugin: text domain, then every module on `init`.
 */
class PluginCore {

	/**
	 * Every module, by class. `init()` registers the ones whose `can_register()` is true.
	 *
	 * @var array<int, class-string<ModuleInterface>>
	 */
	private const MODULES = [
		\AdminRedesign\Admin\BootPages\CommentsScreen::class,
		\AdminRedesign\Admin\BootPages\DashboardScreen::class,
		\AdminRedesign\Admin\BootPages\DiscussionSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\ErasePersonalDataScreen::class,
		\AdminRedesign\Admin\BootPages\ExportPersonalDataScreen::class,
		\AdminRedesign\Admin\BootPages\ExportScreen::class,
		\AdminRedesign\Admin\BootPages\GeneralSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\ImportScreen::class,
		\AdminRedesign\Admin\BootPages\MediaSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\PermalinkSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\PrivacySettingsScreen::class,
		\AdminRedesign\Admin\BootPages\ReadingSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\AttachmentEditScreen::class,
		\AdminRedesign\Admin\BootPages\MediaScreen::class,
		\AdminRedesign\Admin\BootPages\MediaNewScreen::class,
		\AdminRedesign\Admin\BootPages\PluginInstallScreen::class,
		\AdminRedesign\Admin\BootPages\ThemeInstallScreen::class,
		\AdminRedesign\Admin\BootPages\PluginsScreen::class,
		\AdminRedesign\Admin\BootPages\SettingsScreen::class,
		\AdminRedesign\Admin\BootPages\SiteHealthScreen::class,
		\AdminRedesign\Admin\BootPages\TermEditScreen::class,
		\AdminRedesign\Admin\BootPages\ThemesScreen::class,
		\AdminRedesign\Admin\BootPages\ToolsScreen::class,
		\AdminRedesign\Admin\BootPages\AboutScreen::class,
		\AdminRedesign\Admin\BootPages\AuthorizeApplicationScreen::class,
		\AdminRedesign\Admin\BootPages\PrivacyPolicyGuideScreen::class,
		\AdminRedesign\Admin\BootPages\AllSettingsScreen::class,
		\AdminRedesign\Admin\BootPages\ProfileScreen::class,
		\AdminRedesign\Admin\BootPages\EditUserScreen::class,
		\AdminRedesign\Admin\BootPages\UserNewScreen::class,
		\AdminRedesign\Admin\BootPages\UpdatesScreen::class,
		\AdminRedesign\Admin\BootPages\UsersScreen::class,
		\AdminRedesign\Admin\BootPages\WritingSettingsScreen::class,
		\AdminRedesign\SiteMenu\PageMoveRedirects::class,
		\AdminRedesign\SiteMenu\PreviewFrame::class,
		\AdminRedesign\SiteMenu\SiteMenuBlock::class,
		\AdminRedesign\SiteMenu\SiteMenuController::class,
		\AdminRedesign\SiteMenu\SiteStructureScreen::class,
		\AdminRedesign\Admin\BootPreload::class,
		\AdminRedesign\Admin\BootSnapshot::class,
		\AdminRedesign\Admin\ChromeSkin::class,
		\AdminRedesign\Admin\ClassicChrome::class,
		\AdminRedesign\Admin\ClassicListNotice::class,
		\AdminRedesign\Admin\ColorSchemes::class,
		\AdminRedesign\Admin\FileEditorSkin::class,
		\AdminRedesign\Admin\ImporterFrame::class,
		\AdminRedesign\Admin\EditorMediaUpload::class,
		\AdminRedesign\Admin\ScreenManager::class,
		\AdminRedesign\Admin\Shell::class,
		\AdminRedesign\Admin\TermEditReturnLink::class,
		\AdminRedesign\Admin\TermScreenManager::class,
		\AdminRedesign\Admin\VersionBadge::class,
		\AdminRedesign\CoreEntityFields::class,
		\AdminRedesign\Lists::class,
		\AdminRedesign\Providers\DateProvider::class,
		\AdminRedesign\Providers\HierarchyProvider::class,
		\AdminRedesign\Providers\LegacyColumnsProvider::class,
		\AdminRedesign\Providers\MetaProvider::class,
		\AdminRedesign\Providers\PostAttributesProvider::class,
		\AdminRedesign\Providers\TaxonomyProvider::class,
		\AdminRedesign\Providers\TermLegacyColumnsProvider::class,
		\AdminRedesign\Providers\TermMetaProvider::class,
		\AdminRedesign\REST\CoreListBridge::class,
		\AdminRedesign\REST\PluginDirectoryController::class,
		\AdminRedesign\REST\ThemeDirectoryController::class,
		\AdminRedesign\REST\PluginsController::class,
		\AdminRedesign\REST\SavedFilters::class,
		\AdminRedesign\REST\StableMediaOrder::class,
		\AdminRedesign\REST\TermsController::class,
		\AdminRedesign\REST\ThemesController::class,
		\AdminRedesign\TermLists::class,
	];

	/**
	 * The registered module instances, by class.
	 *
	 * @var array<class-string, ModuleInterface>
	 */
	private static array $modules = [];

	/**
	 * Default setup routine.
	 *
	 * @return void
	 */
	public function setup(): void {
		add_action( 'init', [ $this, 'i18n' ] );
		add_action( 'init', [ $this, 'init' ], apply_filters( 'admin_redesign_init_priority', 8 ) );

		do_action( 'admin_redesign_loaded' );
	}

	/**
	 * Registers the text domain.
	 *
	 * @return void
	 */
	public function i18n(): void {
		load_plugin_textdomain( 'admin-redesign-exploration', false, plugin_basename( ADMIN_REDESIGN_PATH ) . '/languages/' );
	}

	/**
	 * Registers every module that can register, in load order.
	 *
	 * @return void
	 */
	public function init(): void {
		if ( ! empty( self::$modules ) ) {
			return;
		}

		do_action( 'admin_redesign_before_init' );

		$modules = array_map( static fn ( string $class_name ) => new $class_name(), self::MODULES );

		usort( $modules, static fn ( ModuleInterface $a, ModuleInterface $b ) => $a->load_order() <=> $b->load_order() );

		foreach ( $modules as $module ) {
			if ( $module->can_register() ) {
				$module->register();
				self::$modules[ get_class( $module ) ] = $module;
			}
		}

		do_action( 'admin_redesign_init' );
	}

	/**
	 * Activate the plugin.
	 *
	 * @return void
	 */
	public function activate(): void {
		$this->init();
		flush_rewrite_rules();
	}

	/**
	 * Deactivate the plugin.
	 *
	 * @return void
	 */
	public function deactivate(): void {
		// Do nothing.
	}

	/**
	 * A registered module, by class name.
	 *
	 * @param string $class_name The class name including the namespace.
	 *
	 * @return ModuleInterface|false
	 */
	public static function get_module( string $class_name ) {
		return self::$modules[ $class_name ] ?? false;
	}
}
