# Crushboom

Write a love letter, sign it, fold it into a paper plane and send the link. The recipient breaks a crystal heart to find the letter inside.

## Usage

```bash
bun install
bun dev
```

Add `#debug` to the URL for the Tweakpane panel and render stats (loaded only in that case).

## Structure

- `src/script.js`: the whole visit, step by step.
- `src/scripts/`: DOM side (letter canvas and style picker, buttons and screens, intro, cursor, sounds).
- `src/webgl/World.js`: loads `sources.json`, then builds the heart, the envelope and the background text.
- `api/`: link previews (Open Graph page and image), served with `dist/` by `server.js` (`bun run build && bun start`).

## Assets

`assets/bake.py` rebuilds the gold wreath (joined mesh, fresh UVs, AO + roughness and normal maps projected in 3D so no seam shows), the envelope AO and the paper grain tile:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/bake.py -- wreath envelope grain
```

It needs `cwebp` on the PATH. The wreath step reads `public/models/arma.glb`, its own output.

## Credits

- Gold PBR maps: [Metal048B](https://ambientcg.com/view?id=Metal048B), ambientCG (CC0).
- Music: "Cinematic Background Waltz" by MusicLFiles, Pixabay Content License.
