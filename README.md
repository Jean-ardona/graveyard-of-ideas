# Graveyard of Ideas

A first-person 3D night graveyard for your abandoned projects. Each resting project is a small book in a tomb; resurrect it with a realistic first step and watch it leave.

Live demo: https://graveyard-of-ideas-seven.vercel.app/

Built for Kiroween 2026 (Costume Contest) with Kiro. See `.kiro/` for steering, specs and the playbook in `docs/`.

## Run
Needs Node.js 18 or later (developed on Node 26) and a browser with WebGL.

```
npm install
npm run dev        # http://localhost:5173
npm test           # the unit and property-based tests (Vitest and fast-check)
npm run build      # type check and production build into dist/
npm run preview    # serve the production build
```

Everything is stored in your browser (localStorage); there is no server and no account. Use the menu to export your graveyard to a file and import it back.

## Controls
- Click the scene to look around with the mouse; Esc frees the cursor.
- Move with WASD, ZQSD or the arrow keys; hold Shift to sprint.
- Press E when a prompt appears: open a tomb's book, write a new project at the lectern, open the book of the risen.
- M opens the keeper's ledger (the menu): quality, reduced animations, calm mode, mute, controls, export and import, plain pages without 3D, and the intro replay.
- Every cinematic can be skipped with Escape, Enter or Space and lands on the correct final state.

## License
MIT, see LICENSE. This covers the code; third-party assets keep their own licenses (below).

## Credits
- Skulls and bones: human skeleton model by Salt Lake Manor, https://www.fab.com/listings/b3b80a03-58b6-4125-b1ef-0b8508f12ed6, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: only the skull, rib cage, pelvis and one femur are kept, simplified to about 1 percent of their triangles, recoloured and scattered in the scene.
- Ground, path, plank, stone and paper textures: ambientCG (https://ambientcg.com), CC0.
- Guardian voice: generated with ElevenLabs (https://elevenlabs.io).
- Sound effects and background: Pixabay (Pixabay Content License) and Mixkit (Mixkit Sound Effects Free License, the grass footstep).
- Fonts: IM Fell English, Cinzel, Cinzel Decorative, Grenze Gotisch and Fondamento, SIL Open Font License 1.1.
- Every asset, its source and its license are listed in `docs/ASSETS.md`.