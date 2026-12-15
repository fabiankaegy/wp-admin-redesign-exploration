---
"admin-redesign": patch
---

Third-party Dashboard widgets hold up better. A widget that fills itself in after the page loads (WooCommerce Status) is checked again for dark-scheme contrast once its content arrives, so its figures no longer go dark on dark. A widget given a light body in a dark scheme also gets light design tokens, so widgets built on them (Jetpack Stats) no longer draw dark panels on a white card. Plugin markup is left out of the boot snapshot, which kept plugin scripts from acting on the copy: WooCommerce's sparkline threw "Invalid dimensions for plot" on reloads.
