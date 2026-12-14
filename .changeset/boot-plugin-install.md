---
"admin-redesign": minor
---

Plugins → Add Plugin is now a boot page, rendered in place on `plugin-install.php`. The plugin directory shows as cards with the directory's lists (Featured, Popular, Recommended, Favorites) as the views row, and search by keyword, author or tag. A card installs, activates or updates its plugin without leaving the page, and opens the plugin's details in a drawer: banner, requirements, and the directory's sections as tabs. Upload plugin takes a .zip file by click or drop and hands it to core's installer. The lists come from core's `plugins_api()`, so its filters still apply. Switch the screen off under Settings → Admin DataViews, or open `plugin-install.php?classic=1`.
