---
"admin-redesign": minor
---

Tools → Import is now a boot page, rendered in place on `import.php`. The importers show as cards, the ones plugins registered and WordPress.org's popular ones, and a card installs its importer or runs it without leaving the page: Run importer activates an installed importer first, then opens its screen. Details opens the plugin's details in the Add Plugins drawer. The importers' own screens (`admin.php?import=…`) stay the plugins' own, with a link back to the list and a light pass over the upload form and the WordPress Importer's author list. The Theme and Plugin File Editors keep core's screens, saving and safety checks, laid out as an editor: the file tree on the left, the code filling the rest, Update File in a bar under it, dark schemes included. Each has its own switch under Settings → Admin DataViews, and `?classic=1` opens core's screen.
