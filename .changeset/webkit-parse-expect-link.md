---
"admin-redesign": patch
---

The admin no longer crashes WebKit 27.2 tabs. Moving between screens, opening the post or page table and switching colour schemes parse a fetched admin page, and core's render-blocking `<link rel="expect">` in it crashed WebKit's `DOMParser`. It is now taken out before parsing.
