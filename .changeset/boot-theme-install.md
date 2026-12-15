---
"admin-redesign": minor
---

Appearance → Add Theme is now a boot page, rendered in place on `theme-install.php`. The theme directory shows as a grid of screenshots with the directory's lists (Popular, Latest, Block Themes, Favorites) as the views row, search by keyword, author or tag, and core's Feature Filter as a menu beside the search field. A card installs its theme and then activates it without leaving the page, and opens the theme's details in a drawer: screenshot, rating, requirements, description and features. Upload theme takes a .zip file by click or drop and hands it to core's installer. The lists come from core's `themes_api()`, so its filters still apply. Switch the screen off under Settings → Admin DataViews, or open `theme-install.php?classic=1`.
