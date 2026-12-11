---
"admin-redesign": minor
---

Settings → General is now a boot page (an exploration). Core fields are a DataForm saved through `/wp/v2/settings`, and anything another plugin added with `add_settings_section()` or `add_settings_field()` appears below them under "More settings", rendered and saved the classic way, errors included. The page renders in place on `options-general.php`, so plugin notices, scripts and screen checks keep working. Turn it off under Settings → Admin DataViews, or open `options-general.php?classic=1`.
