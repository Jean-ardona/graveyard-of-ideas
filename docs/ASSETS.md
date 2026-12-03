# Assets log
Record every external asset here: name, source URL, license, date. Prefer procedural assets.

## Fonts

### IM Fell English (regular)
- Family: IM Fell English, by Igino Marini (digitization of the Fell Types).
- Source: https://github.com/google/fonts/tree/main/ofl/imfellenglish (files fetched from `raw.githubusercontent.com/google/fonts/main/ofl/imfellenglish/`).
- License: SIL Open Font License 1.1. The copyright line in the file declares no Reserved Font Name. Files are shipped unmodified (no subsetting, no format conversion).
- Date added: 2026-11-15.
- Location: `public/fonts/im-fell-english/`.
- Use: the body font of the haunted skin (`--font-body`, the plain pages). The book and the summoned pages use Grenze Gotisch and Fondamento since the polish pass (below).

| File | Size |
|---|---|
| `IMFeENrm28P.ttf` | 194,992 bytes |
| `OFL.txt` | 4,452 bytes |

The italic file (`IMFeENit28P.ttf`, 202,368 bytes) is not shipped; nothing uses it.

### Grenze Gotisch (variable weight)
- Family: Grenze Gotisch, by the Grenze Gotisch Project Authors (Omnibus-Type), https://github.com/Omnibus-Type/Grenze-Gotisch.
- Source: https://github.com/google/fonts/tree/main/ofl/grenzegotisch (fetched from `raw.githubusercontent.com/google/fonts/main/ofl/grenzegotisch/`; the file `GrenzeGotisch[wght].ttf` is saved under a name without brackets, its content unmodified).
- License: SIL Open Font License 1.1, no Reserved Font Name.
- Date added: 2026-12-01.
- Location: `public/fonts/grenze-gotisch/`.
- Use: headings of the book pages (project title, field headings, the resurrection button).

| File | Size |
|---|---|
| `GrenzeGotisch-VariableFont_wght.ttf` | 193,492 bytes |
| `OFL.txt` | 4,402 bytes |

### Fondamento (regular and italic)
- Family: Fondamento, by Brian J. Bonislawsky (Astigmatic).
- Source: https://github.com/google/fonts/tree/main/ofl/fondamento (fetched from `raw.githubusercontent.com/google/fonts/main/ofl/fondamento/`).
- License: SIL Open Font License 1.1, Reserved Font Names "Fondamento" and "Fondamento Italic". The files are shipped unmodified, so the names may be kept. The italic is declared in `index.html` as a family of its own, `'Fondamento Italic'`.
- Date added: 2026-12-01.
- Location: `public/fonts/fondamento/`.
- Use: text of the book pages (regular); empty-field hints, the burial date and the page caption (italic).

| File | Size |
|---|---|
| `Fondamento-Regular.ttf` | 87,160 bytes |
| `Fondamento-Italic.ttf` | 78,760 bytes |
| `OFL.txt` | 4,459 bytes |

### Guardian voice (7 files)
- Files: public/audio/voice/guardian_01.mp3 to guardian_07.mp3
- Source: ElevenLabs text-to-speech (AI-generated), https://elevenlabs.io
- Voice and model: the voice name and model were not recorded when the files were generated; the ElevenLabs account history holds them.
- Generated: about 2026-11-27 (the date the files were first committed), on the Free plan.
- Text: the 7 lines of the guardian script, in `src/cinematics/intro/introScript.ts` (the same strings are the subtitles).
- Playback: the files are played exactly as they are. The code applies no reverb, pitch change or effect chain; it only routes them through one master gain (the mute). The timing of each line is the real length of its file.
- Mute: saved in the app data as the `muted` preference (localStorage), on the menu and on the intro screen.

| File | Line | Size |
|---|---|---|
| `guardian_01.mp3` | "Ah… another soul wanders into my grounds." | 79,412 bytes |
| `guardian_02.mp3` | "Tell me… what have you come to bury?" | 57,260 bytes |
| `guardian_03.mp3` | "For every unfinished thought, there is a grave here." | 63,111 bytes |
| `guardian_04.mp3` | "Every forgotten dream, a name carved in stone." | 91,115 bytes |
| `guardian_05.mp3` | "Take the quill. Speak its name… and I shall give it rest." | 104,489 bytes |
| `guardian_06.mp3` | "But remember… nothing buried here is truly lost." | 82,337 bytes |
| `guardian_07.mp3` | "When you are ready to bring one back… call upon me." | 70,635 bytes |

Total: 548,359 bytes.
- Post-processing: none in the repository. The files are played as generated; the code adds no effect.
- License and terms: on the Free plan, ElevenLabs does not grant a commercial license and asks for attribution when the output is shared (https://help.elevenlabs.io/hc/en-us/articles/13313564601361-Can-I-publish-the-content-I-generate-on-the-platform, checked 2026-12-03). This project is a non-commercial hackathon entry and gives the attribution below. A commercial release would need a paid plan or a different voice.
- Attribution: "Voice generated with ElevenLabs" (README credits and the submission write-up)
- Used for: guardian intro cinematic, subtitled

### Sound effects and background (recorded files)
- Source: Pixabay (https://pixabay.com/sound-effects/), under the Pixabay Content License (https://pixabay.com/service/license-summary/), for every file except `one_footstep_on_grass.mp3`, which is from Mixkit (https://mixkit.co/free-sound-effects/), under the Mixkit Sound Effects Free License (https://mixkit.co/license/#sfxFree). Both licenses allow use in a project without attribution; neither allows selling or redistributing the files on their own. The files are shipped unmodified, inside the app.
- Authors and page links: the files were downloaded from the Pixabay and Mixkit search pages and the individual authors were not recorded. Neither license requires attribution. Date added: 2026-12-02.
- Location: `public/audio/sfx/` (renamed from `SFX`, and `ghost_released(resurection).mp3` to `ghost_released_resurrection.mp3`, so the URLs work on case-sensitive hosts).
- Nothing is generated in code any more (`soundSynthesis.ts` is deleted). Nothing is loaded or played before the first click on the title screen; the mute silences all of it. A moment with no recording plays nothing: the spectres' and the scares' whispers are silent.
- Memory: the one-shot files are decoded once at the first click (about 0.6 MB of files). The background is streamed from an audio element, never decoded whole.

| File | Sound id | Played when | Size |
|---|---|---|---|
| `background_sound.mp3` | background | Loops from the first click, for good, at 0.35 | 2,780,264 bytes |
| `page_turn.mp3` | `pageTurn` | A page of an open book starts to turn | 18,390 bytes |
| `book_close.mp3` | `bookClose` | Half a second before the cover of a tomb's book shuts (front cover, or the back board from the last page) | 8,777 bytes |
| `magic_sound.mp3` | `magic` | The book dissolves at a resurrection; stopped when it ends or is skipped | 66,455 bytes |
| `ghost_released_resurrection.mp3` | `ghostReleased` | 3 s before the specter starts to form from the smoke (2.4 s into the resurrection, as the book burns); plays out after a natural end, cut by a skip | 175,542 bytes |
| `thunder.mp3` | `thunder` | After each lightning flash, quieter with distance | 115,774 bytes |
| `one_footstep_on_path.mp3` | `footstepPath` | A footstep on the paving every 1.2 s walking, 0.65 s sprinting, while the player really moves | 14,210 bytes |
| `one_footstep_on_grass.mp3` (Mixkit) | `footstepGrass` | The same, off the paving | 11,284 bytes |
| `ghosts_sounds_for_background.mp3` | `ghosts` | Distant ghosts, low (0.14): first after 30 seconds, then every 4 to 6 minutes, only while exploring | 229,041 bytes |
### Surface textures (generated in code)
- Origin: original. The stone, soil, path, plank and shingle textures are generated in code from tileable value noise (`src/world/surface/surfacePixels.ts`), from fixed seeds, when the scene starts. No image file, no third-party material, no license to track.
- Weight: nothing is downloaded. Five 256 by 256 textures, about 1.7 MB of GPU memory with mipmaps.
### Photo textures (ambientCG, CC0)
- Source: ambientCG, https://ambientcg.com. Every asset there is released under CC0 1.0 (public domain); no attribution is required, and the asset ids are listed here anyway.
- Downloaded as the 1K-JPG version; only the Color and one normal map are kept (NormalGL, or NormalDX for PavingStones050). The files are shipped unmodified. At load they are scaled to 512 by 512 and the colour maps are graded in code (`src/world/surface/surfaceGrade.ts`): their colour is reduced and their brightness set, so the scene keeps its teal palette. The normal maps are used at Medium and High only.
- Date added: 2026-11-27.

| Asset | Page | Used for | License |
|---|---|---|---|
| Grass001 | https://ambientcg.com/view?id=Grass001 | The ground, with all its green taken out and darkened to near-black earth | CC0 1.0 |
| PavingStones050 | https://ambientcg.com/view?id=PavingStones050 | The paths (replaced PavingStones148 on 2026-11-28); only its NormalDX map is kept, flipped to OpenGL in code | CC0 1.0 |
| Planks014 | https://ambientcg.com/view?id=Planks014 | The walls, gables and dark trim of the keeper's hut | CC0 1.0 |
| Asphalt031 | https://ambientcg.com/view?id=Asphalt031 | The tombs, the gate and the hut's foundation, step and chimney | CC0 1.0 |
| Paper006 | https://ambientcg.com/view?id=Paper006 | The book pages and the summoned pages (new project, resurrection, book of the risen): only the Color map, drawn under a 72 percent ivory wash with an aged rim (`src/book/bookPaper.ts`). The book draws its ruled frame in code, the summoned pages in CSS. The NormalGL map is not used | CC0 1.0 |

| File | Size |
|---|---|
| `textures/ground/Grass001_1K-JPG_Color.jpg` | 1,764,300 bytes |
| `textures/ground/Grass001_1K-JPG_NormalGL.jpg` | 2,338,245 bytes |
| `textures/paper/Paper006_1K-JPG_Color.jpg` | 1,244,037 bytes |
| `textures/paper/Paper006_1K-JPG_NormalGL.jpg` | 424,627 bytes |
| `textures/path/PavingStones050_1K-JPG_Color.jpg` | 1,536,402 bytes |
| `textures/path/PavingStones050_1K-JPG_NormalDX.jpg` | 2,295,226 bytes |
| `textures/planks/Planks014_1K-JPG_Color.jpg` | 1,383,788 bytes |
| `textures/planks/Planks014_1K-JPG_NormalGL.jpg` | 2,237,419 bytes |
| `textures/stone/Asphalt031_1K-JPG_Color.jpg` | 855,584 bytes |
| `textures/stone/Asphalt031_1K-JPG_NormalGL.jpg` | 2,010,745 bytes |

### Bones model (Fab, CC BY 4.0)
- Source: a human skeleton model from Fab, https://www.fab.com (source file `sm_human_skeleton.fbx`, as converted by Fab to glTF). Page: https://www.fab.com/listings/b3b80a03-58b6-4125-b1ef-0b8508f12ed6. Author: Salt Lake Manor.
- License: Creative Commons Attribution (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/), as stated on the Fab listing. Attribution is required, and is given here and in the README credits.
- Changes made (as CC BY asks): only four parts are kept (the skull with its jaw, the rib cage, the pelvis and one femur); the texture coordinates are removed (the model has no texture); every mesh is simplified to about 1 percent of its triangles (1,513,308 to 8,588) with meshoptimizer, by `scripts/reduce-skeleton.mjs`. In the game each part is recoloured to the palette, laid on the ground, partly buried and repeated.
- The unreduced source (`scene.gltf` and `scene.bin`, 57 MB) is not shipped: it was moved out of the repository, to `GRAVEHARD-source-assets/fab-human-skeleton` next to it.
- Date added: 2026-11-28.

| File | Size | Triangles |
|---|---|---|
| `models/bones.glb` | 206,480 bytes | 8,588 (skull 3,440, rib cage 2,322, pelvis 2,158, femur 668) |
