# Multi-flight 3D montage: review checkpoint

This is a standalone fictional visual study. It is not integrated into Wrapped and does not read personal records, request flight data, or upload video. The earlier globe study remains in `experiments/recap-3d/` for comparison.

Run `npm install` if needed, then `npm run dev -- --host 127.0.0.1` and open `/experiments/recap-3d-montage/`. The scrubber uses the same deterministic time-based renderer as the local recorder. Choose 1080p or 720p, then record; keep the page open and in the foreground. MediaRecorder selects MP4 where available and WebM otherwise. This experimental page is not a production export implementation; it has no cancellation control and closing the page stops recording. The recording is silent.

## What this study shows

Six fictional completed flights travel TPE → SFO → LAX → DFW → IAH → SFO → TPE. The map is a tilted Three.js vector surface with a real, locally bundled 3D passenger jet and camera. Flight paths are great-circle interpolations between the airport coordinates; aircraft scale, altitude, speed, camera, and separation of overlapping route lines are visual illustrations, not actual GPS tracks. Status categories and colors reuse the app's existing helpers and palette. The counter tracks arrivals and the distance is the great-circle sum.

The overview now settles into a north-up, overhead camera. It fits the sampled great-circle route geometry (including repeated-route padding) instead of rotating geography to fill portrait space. A horizontal map panel sits within the branded portrait composition. Longitude copies are aligned to a common neighborhood for compact regional/date-line itineraries. The camera/atlas framing follows the route bounds rather than fixed Pacific coordinates. The timing helpers adapt pacing to the number of records, showing every flight in its recorded order. The six-flight and dense fictional fixtures use the regional map. The helpers have unit coverage, but grouping, disconnected itineraries, global geographic coverage, the final network at large scale, and integration with live privacy-safe data require further implementation and validation before production use.

## Assets and licenses

- [Three.js r180](https://github.com/mrdoob/three.js/blob/r180/LICENSE): MIT. The included Meshopt decoder is MIT. The local Basis Universal transcoder is Apache-2.0; its license is bundled alongside it.
- [Twin-Jet Airliner v1, LOD1](https://tevy.dev/models/narrowbody-airliner): CC0 1.0. The same locally bundled model from the earlier study is used; gear nodes are hidden at runtime.
- [Natural Earth 1:50m land and country boundaries](https://www.naturalearthdata.com/about/terms-of-use/): public domain. `land50.json` and `borders50.json` are a regional subset of the official shapefiles, rounded to three decimal places. The underlying airport coordinates are from the app's existing OurAirports dataset. No map tile service is used.

## Review and limitations

The two sample MP4 files and representative decoded frames are in `review/`. In the recorded desktop Chrome run, the 1080 × 1920 MP4 measured 16.01 seconds at 29.92 fps and the 720 × 1280 MP4 measured 16.05 seconds at 29.97 fps. Browser playback and decoded frames were checked after recording. Chrome on a desktop rendered the samples using mobile-sized browser viewports; the recorded metadata reports approximately 30 fps, but this is not a guarantee of sustained frame rate on other devices. No physical iPhone or installed PWA was tested. The map atlas can use up to 6144 × 2181 pixels (about 54 MB of raw RGBA pixels before GPU copies, mipmaps, video and canvas buffers); it falls back to the device's maximum texture size, which can reduce detail. A 1080p real-time recording can be slow or fail on memory-constrained devices; the 720p option is available. WebGL initialization or context loss displays an error rather than changing the existing recap.

The brief's YouTube and TikTok references were not accessible to the web reader, so this study follows the written direction and does not claim an exact match. No music or sound effects are included. No new dependencies, paid services or recurring costs were added for this revision.

### North-up revision

The new framing math has focused tests for regional zoom, unwrapped Pacific paths, and north-up projection. The existing geographic asset is a regional subset, so global/world-spanning itinerary rendering and mobile performance still require validation before integration. Earlier review videos predate this orientation correction; regenerate them locally with the recorder. No new video or browser verification is claimed by this change.

### Crowded-map and vector-quality revision

Open the same preview with `?scenario=dense` to review 60 fictional records across nearby and distant airports. Routes are grouped by unordered airport pair and status (all flights still count toward totals); no unlimited parallel lanes. The north-up overview clusters nearby airport pins by projected screen distance, shows their airport count, and positions a limited number of nonoverlapping labels. It retains actual route geometry; a cluster is a display summary, not a new airport. Busy histories use thinner route strokes. Unknown departure status is displayed separately.

Land now uses triangulated Natural Earth vector polygons and separately styled vector boundaries rather than a 6144px texture atlas. This eliminates the former raster atlas allocation and its close-up blurring. The palette matches the app's off-white land and soft boundaries, with lavender water to match the film. The geographic source remains the existing 1:50m regional subset, not street-level or complete global coverage. Prior recordings predate this revision. Browser playback, device performance, and new exported frames still need verification.

### Sequential-flight revision

Every route is animated once, in input order, including repeated flights. Counts increment one at each arrival. Dense histories use a minimum 0.48s per short flight and 0.78s per long flight, so their total duration grows rather than skipping records. When adjacent records have different airports, an explicit camera-only reposition hides the aircraft and holds flight counts and distance; no unrecorded flight is drawn. The dense fixture now forms a connected walk in both directions. The standalone page still uses fictional records; integration must supply the user's chronological eligible records. Earlier review videos predate this revision.
