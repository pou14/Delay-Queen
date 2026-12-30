# Standalone 3D flight study

This is a visual-review prototype, not part of the annual recap. It uses a fictional TPE–SFO flight. The existing V2 recap, export eligibility and player have not been changed.

Run `npm install` if needed, then `npm run dev -- --host 127.0.0.1` and open `/experiments/recap-3d/`. The prototype has a scrubber and can record its 14-second portrait canvas locally when the browser supports Canvas capture and MediaRecorder. MP4 is selected when supported; otherwise it saves WebM. This is a review tool, not a production export implementation. Close the page to release its WebGL resources. A WebGL initialization failure displays an error; V2 remains untouched.

The aircraft moves over a Three.js sphere on a spherical great-circle path. Its position, flight altitude, scale, banking and camera poses are illustrative; they are not aircraft position or altitude records. The local Canvas map texture uses pale water, land outlines and borders, without live map tiles. Geographic data contains no points of interest or unvisited city labels.

## Sources and licenses

- [Three.js r180](https://github.com/mrdoob/three.js/blob/r180/LICENSE): MIT, installed as an application dependency. The Three.js examples include the Meshopt decoder, which is MIT licensed by Arseny Kapoulkine.
- [Basis Universal](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE): Apache-2.0. The local `basis_transcoder.js` and `.wasm` are copied from Three.js r180 and are needed to decode the model's KTX2 textures. A copy of the Apache license is bundled beside the transcoder.
- [Twin-Jet Airliner v1, LOD1](https://tevy.dev/models/narrowbody-airliner): CC0 1.0, by tevy. The 662 KB glTF model is locally bundled without modifications; landing-gear nodes are hidden at runtime. SHA-256: `5782f2eb63717e2fa89ae5bc26a435b91c5dec92b57297ae05bb935d7918a735`.
- [Natural Earth 1:110m land and country boundaries](https://www.naturalearthdata.com/about/terms-of-use/): public domain. Land is the existing V2 asset; boundaries were extracted from Natural Earth 1:110m Admin 0 boundary lines and rounded to two decimals. Coordinates for TPE and SFO come from the app's existing OurAirports dataset.

No music or sound assets are included. This prototype has no server-side rendering or provider API calls. It requires WebGL; frame rate, memory use and hardware behavior are not yet validated on a physical phone. The reviewed reference links were not accessible to the web reader, so the prototype follows the written brief rather than claiming to match those clips.
