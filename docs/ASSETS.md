# Assets log
Record every external asset here: name, source URL, license, date. Prefer procedural assets.

## Fonts

### IM Fell English (regular)
- Family: IM Fell English, by Igino Marini (digitization of the Fell Types).
- Source: https://github.com/google/fonts/tree/main/ofl/imfellenglish (files fetched from `raw.githubusercontent.com/google/fonts/main/ofl/imfellenglish/`).
- License: SIL Open Font License 1.1. The copyright line in the file declares no Reserved Font Name. Files are shipped unmodified (no subsetting, no format conversion).
- Date added: 2026-11-15.
- Location: `public/fonts/im-fell-english/`.
- Use: ancient font for the page-1 title of the book (task 5.3.5). Not displayed yet.

| File | Size |
|---|---|
| `IMFeENrm28P.ttf` | 194,992 bytes |
| `OFL.txt` | 4,452 bytes |

The italic file (`IMFeENit28P.ttf`, 202,368 bytes) is not shipped; nothing uses it.

### Guardian voice (7 files)
- Files: public/audio/voice/guardian_01.mp3 to guardian_07.mp3
- Source: ElevenLabs text-to-speech (AI-generated), https://elevenlabs.io
- Voice used: <nom ou ID de la voix dans ElevenLabs>, model: <modèle choisi>
- Generated on: <date>, with the <Free / Starter / ...> plan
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

Total: 548,359 bytes. The fields in angle brackets above are the ones only the author of the files can fill in (voice, model, date, plan, editor, terms). Everything else is checked against the repository.
- Post-processing: pitch down and slowdown, EQ, reverb, normalize, fade out in <nom de l'éditeur en ligne, AudioMass ou autre>
- License and terms: <résumé de ce que dit ElevenLabs pour ton plan>, terms checked on <date>: https://elevenlabs.io/terms
- Attribution: "Voice generated with ElevenLabs" (credits screen/README)
- Used for: guardian intro cinematic, subtitled
