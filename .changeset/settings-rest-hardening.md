---
"admin-redesign": patch
---

Settings → General no longer lets `/wp/v2/settings` do what the classic screen can't. New User Default Role leaves out Administrator and Editor, as core's dropdown has since WordPress 7.0, so a REST write can't make them the default role for open registration. A site that already has one keeps it as a choice. The role list is also in the classic screen's order now, lowest role first. A REST write of `gmt_offset` is now paired with the timezone, as `options.php` does: with a named timezone the offset is dropped, and without one the timezone is cleared so the offset applies. Before, an offset written while a named timezone was set was stored and silently ignored. The README explains which core options the settings screens add to `/wp/v2/settings`, why core leaves them out, and the Trac tickets about it.
