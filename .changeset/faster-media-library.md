---
"admin-redesign": patch
---

The Media Library opens faster and downloads far less. Grid tiles now load an image sized for the tile instead of the 1024px `large` size. On a standard screen the first screen of tiles went from 20 MB of images to 2 MB, and on a 2x screen from 20 MB to 6 MB. The first batch of files is preloaded with the page instead of waiting on its own request, so the first tiles show about 280 ms sooner. A second batch no longer loads on arrival when the first one already fills the screen. Clicking a file while the details panel is open no longer saves your preferences each time, and no longer redraws every thumbnail in the library.
