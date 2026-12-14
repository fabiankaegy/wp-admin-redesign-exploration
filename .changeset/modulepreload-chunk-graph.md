---
"admin-redesign": patch
---

Boot screens now modulepreload every shared chunk their content module imports, so the browser fetches them with the page instead of after the content module arrives.
