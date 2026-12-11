<?php
/**
 * Reads a built asset's `.asset.php` sidecar.
 *
 * @package AdminRedesign\Framework
 */

namespace AdminRedesign\Framework;

use RuntimeException;

/**
 * Version and dependencies of a file in `dist/`, from the sidecar the build writes next to it.
 */
trait GetAssetInfo {

	/**
	 * The `dist/` directory, with a trailing slash.
	 *
	 * @var string|null
	 */
	public $dist_path = null;

	/**
	 * Version to use when an asset has no sidecar.
	 *
	 * @var string|null
	 */
	public $fallback_version = null;

	/**
	 * Point the trait at the plugin's build.
	 *
	 * @param string $dist_path        The `dist/` directory.
	 * @param string $fallback_version Version to use when an asset has no sidecar.
	 *
	 * @return void
	 */
	public function setup_asset_vars( string $dist_path, string $fallback_version ) {
		$this->dist_path        = trailingslashit( $dist_path );
		$this->fallback_version = $fallback_version;
	}

	/**
	 * An asset's sidecar, or one attribute of it.
	 *
	 * Looks in `dist/js/` and then `dist/css/`. An asset without a sidecar reports the fallback
	 * version and no dependencies.
	 *
	 * @param string      $slug      Asset name, without extension.
	 * @param string|null $attribute `version` or `dependencies`; null for the whole sidecar.
	 *
	 * @throws RuntimeException When `setup_asset_vars()` has not run.
	 *
	 * @return mixed
	 */
	public function get_asset_info( string $slug, ?string $attribute = null ) {
		if ( is_null( $this->dist_path ) || is_null( $this->fallback_version ) ) {
			throw new RuntimeException( 'Asset variables not set. Run setup_asset_vars() before get_asset_info().' );
		}

		$asset = [
			'version'      => $this->fallback_version,
			'dependencies' => [],
		];

		foreach ( [ 'js', 'css' ] as $dir ) {
			$file = $this->dist_path . $dir . '/' . $slug . '.asset.php';

			if ( file_exists( $file ) ) {
				$asset = require $file;
				break;
			}
		}

		if ( empty( $attribute ) ) {
			return $asset;
		}

		return $asset[ $attribute ] ?? '';
	}
}
