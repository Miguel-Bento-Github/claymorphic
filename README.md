# Claymorphic examples

To use this app run <br>
`yarn && yarn dev`

<img style='width: 40vw; border-radius: 2rem' src="./home.png">

## Two timelines

The published page in `docs/` switches between 2022 and 2026.

- `docs/2022/` is the original build from 25 January 2022. Leave it as it is. Its source is still in this folder (`index.html`, `index.ts`, `sass/`).
- `docs/index.html`, `docs/style.css` and `docs/main.js` are the page around it: the notes on 2022 and the 2026 version. They have no build step.
- `docs/clay.js` holds the clay: shapes, finishes and the light.
- `docs/relief.js` places the pieces under the page elements and is the same file as in the neumorphism repo. Change both.
