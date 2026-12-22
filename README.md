# aravinds1610.github.io
Portfolio Website

Static site, no build step. Serve the folder (`python3 -m http.server`) and open it in a browser; opening `index.html` directly will not load the 3D robots, because browsers block modules on `file://`.

- `index.html`: all content. Each project is one `<article class="chapter">` with its own light and dark colour (`--l`, `--d`) and a robot scene (`data-scene`).
- `assets/css/site.css`: layout and type.
- `assets/js/site.js`: theme, scroll behaviour, navigation, camera and rendering.
- `assets/js/robots.js`: the robots, built and posed in code with inverse kinematics.
- `assets/three/`, `assets/fonts/`: three.js r170 (MIT) and the Funnel typefaces (OFL), served locally.
