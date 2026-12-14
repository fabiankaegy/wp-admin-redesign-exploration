---
"admin-redesign": minor
---

Settings → Writing, Reading, Discussion, Media, Permalinks and Privacy are now boot pages too, in the same two-column sections as General. Each has a short description and docs links, and uses toggles, radios and selects instead of checkbox lists. Fields that depend on another one, like the static homepage pages, only show when they apply. Plugin sections, notices and inline errors work the same as on General. Permalinks still saves through core's own handler, so rewrite rules flush and plugins that read its POST keep working. Each screen has a "Classic view" link, and `?classic=1` opens the classic screen.
