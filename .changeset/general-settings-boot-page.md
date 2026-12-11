---
"admin-redesign": minor
---

Settings → General is now a boot page (an exploration), laid out in the admin redesign's settings pattern: two-column sections with a title and description beside the fields. Core fields are a DataForm saved through `/wp/v2/settings`. Anything another plugin added with `add_settings_section()` or `add_settings_field()` gets a section of its own, rendered and saved the classic way, and its errors show under the field they're about. The page renders in place on `options-general.php`, so plugin notices, scripts and screen checks keep working. Turn it off under Settings → Admin DataViews, or open `options-general.php?classic=1`.
