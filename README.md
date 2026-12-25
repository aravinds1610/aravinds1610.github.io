# aravinds1610.github.io
Portfolio Website

Static site, no build step. Serve the folder (`python3 -m http.server`) and open it in a browser; opening `index.html` directly will not load the 3D robots, because browsers block modules on `file://`.

- `index.html`: all content. Each project is one `<article class="card">` with its own light and dark colour (`--l`, `--d`) and a robot (`data-robot`).
- `assets/css/site.css`: layout and type.
- `assets/js/site.js`: theme, navigation, project picker, camera and rendering. No animation is tied to page scrolling.
- `assets/js/robots.js`: the robots, built and posed in code with inverse kinematics, and the notes pinned to them (`notes`, at most three per project).
- `assets/three/`, `assets/fonts/`: three.js r170 (MIT) and the Google Sans typeface (OFL), served locally.
