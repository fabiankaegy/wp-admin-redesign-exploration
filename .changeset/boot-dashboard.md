---
"admin-redesign": minor
---

An exploration of the Dashboard as a boot page. Core's widgets are rewritten in React, and every other widget runs in compatibility mode: its own markup is moved into a card, so plugin widgets work unchanged. Turn it off under Settings → Admin DataViews, or open `?classic=1`.
