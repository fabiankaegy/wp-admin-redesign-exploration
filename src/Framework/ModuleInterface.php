<?php
/**
 * The contract every module of the plugin implements.
 *
 * @package AdminRedesign\Framework
 */

namespace AdminRedesign\Framework;

/**
 * A unit of hooks that `PluginCore` registers on `init`.
 */
interface ModuleInterface {

	/**
	 * Lower numbers register first.
	 *
	 * @return int
	 */
	public function load_order();

	/**
	 * Whether the module should register on this request.
	 *
	 * @return bool
	 */
	public function can_register();

	/**
	 * Add the module's hooks.
	 *
	 * @return void
	 */
	public function register();
}
