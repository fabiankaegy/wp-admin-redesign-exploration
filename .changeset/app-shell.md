---
"admin-redesign": minor
---

The boot screens now run as one application. A shell mounts core's boot app once per page, renders the admin menu in the browser, and moves between boot screens without loading a page: the menu's current item moves at the click, a screen seen before paints its last frame at once, and the screen's own document is fetched in the background and applied. Every URL still works as a page load. Switch it off with the `admin_redesign_app_shell` filter.
