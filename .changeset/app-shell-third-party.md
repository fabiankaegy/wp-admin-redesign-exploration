---
"admin-redesign": patch
---

The app shell now accounts for third-party scripts when it moves between screens: plugin menu icons keep their colours, body classes and elements that scripts add at runtime are left alone, localized script data is refreshed, and a screen that carries a script the shell cannot account for is loaded as a page instead.
