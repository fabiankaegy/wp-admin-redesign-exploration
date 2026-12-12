---
"admin-redesign": patch
---

Leave other plugins' screens as they draw them. Plugin pages and the lists of plugin post types and taxonomies no longer get the boot frame, which broke headers, sticky bars and full-screen layouts in WooCommerce, Yoast, Elementor, WPForms, ACF, AIOSEO, Wordfence and others, and they stay light in the Night and Slate schemes instead of turning their own white cards' text near-white. A screen built from core's `.wrap` markup can opt back in with `admin_redesign_classic_chrome_plugin_screen`. Boot pages from any plugin or core are now detected on their own, and WooCommerce's "Store coming soon" toolbar badge no longer collapses.
