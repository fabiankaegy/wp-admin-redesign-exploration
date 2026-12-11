<?php
/**
 * Defaults for a module.
 *
 * @package AdminRedesign\Framework
 */

namespace AdminRedesign\Framework;

/**
 * The default load order; `can_register()` and `register()` are the module's own.
 */
trait Module {

	/**
	 * Lower numbers register first.
	 *
	 * @return int
	 */
	public function load_order() {
		return 10;
	}

	/**
	 * Whether the module should register on this request.
	 *
	 * @return bool
	 */
	abstract public function can_register();

	/**
	 * Add the module's hooks.
	 *
	 * @return void
	 */
	abstract public function register();
}
