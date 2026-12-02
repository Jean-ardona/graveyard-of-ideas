# Kiro playbook (how to use this pack)

## 0. First steps
1. Create a public GitHub repo, copy this folder in, set your name in LICENSE (MIT), commit. Keep `.kiro/` committed.
2. Open the folder in Kiro. Check that it detects the steering files and the spec "graveyard-core". If a file format is not recognized in your Kiro version, recreate the file through Kiro's own steering/spec panels and paste the content.
3. In Kiro, run the spec tasks one at a time, starting at task 1. Let Kiro write code; use your own time for review, testing on your machine, and art direction.

## 1. Spending credits wisely
The planning is already written here, so credits go to implementation. Run one task per session, keep prompts short ("Implement task 2.1 from the spec"), and avoid asking Kiro to regenerate whole files.

## 2. Property-based tests to ask Kiro for (task 2.4)
- P1 Resurrect never duplicates: after resurrect, the project count is unchanged and ids stay unique.
- P2 Slot uniqueness: no two resting projects share a slot, ever, after any sequence of bury / resurrect / restAgain.
- P3 Slot ownership: only resting projects have a slot; resurrected and accomplished never do.
- P4 Export/import round trip: import(export(data)) equals data.
- P5 Import validation: malformed or hostile JSON is rejected and never replaces existing data.
- P6 Seed once: seeding never runs after the user has emptied the collection.
- P7 Resurrect requires a next action: resurrect without one always fails and leaves data unchanged.
- P8 History is append-only: history length never decreases, deletion aside.
- P9 State machine guard: no second major cinematic can start while one is running.

### Book interaction properties (task 5.3, details in the design)
- P10 Sequence consistency: t and progress stay in range, phase matches t, closed and open are fixed points.
- P11 Opening completes: enough ticks after OPEN always end in open, t never decreases.
- P12 Reversal retraces: CLOSE keeps t, then t only decreases to closed; pose depends on t only.
- P13 Open/close round trip returns to the initial state and page 0.
- P14 One sequence at a time: OPEN only from closed, never restarts a running sequence.
- P15 Pointer and input invariants: pointerLockReleased is true exactly in open (including page turning); inputLocked is true exactly when not closed.
- P16 Skip fixed points: SKIP ends in open when opening, in closed when closing.
- P17 Frame-rate independence: splitting the same duration into different dt values gives the same result.
- P18 Page model invariants: index, progress and leaf angles in range; idle means progress 0; turned leaves form a prefix.
- P19 50 percent rule: release at or above 50% completes the turn, below returns; cancel never changes the page.
- P20 Keyboard turning equals a completed drag; next then prev returns to the same page; ends are no-ops.
- P21 Closing waits for pages: CLOSE during a turn leaves open only when the page model is idle.
- P22 Rendered leaf angle follows the cover (0 when the cover is closed).
- P23 Page layout shows the required content per page (title and date; reason and idea; next action and reduced version; never goal, epitaph or notes); the resurrection button is disabled without a handler.
- P24 Key routing: Escape closes, E closes only outside text fields, arrows turn pages only outside text fields.

### Curved page turn (task 5.3.6, design properties 16-22; design property N is playbook P(N+9))
- P25 The leaf is flat at the ends: progress 0 gives every segment angle 0, progress 1 gives pi, and the strip lies on the flat leaf.
- P26 Arc length is constant: every segment has length width / segments, the strip starts at the hinge, the total equals the leaf width.
- P27 Angles are finite and inputs are clamped: NaN, infinities and out-of-range progress give the result of the clamped value; angles in [0, pi]; positions and normals finite.
- P28 Curvature is symmetric around the middle of the turn: same at progress and 1 - progress, never positive, largest at 0.5.
- P29 The spine angle opens monotonically: segment 0 equals pi * progress, the rigid leaf angle.
- P30 The shape depends on the progress alone: forward, back and forward again write bit-identical angles, positions and normals.
- P31 Only the turning leaf is deformed: `turningLeafIndex` is null at rest and otherwise the one leaf strictly between 0 and pi; no curl with the cover below 1 or with reduced motion.

### Two drag zones and closing gestures (fix after 5.3.6; test tags use design numbers 28-32, so playbook P(N+4))
- P32 The wrong direction does nothing: dragging right from the right page or left from the left page leaves the whole page state equal to its starting state, with no progress and no direction (no jitter).
- P33 Next then previous returns to the same page: a completed drag from the right zone followed by a completed drag from the left zone ends idle on the starting page.
- P34 A closing gesture needs half the distance: from the left zone on page 0 or the right zone in the end position, a release at or above 50% requests close and below it does not; no leaf moves; cancel never requests it.
- P35 No leaf is both turned and unturned: for any sequence of drags from both sides, keys and ticks, leaf angles are non-increasing, at most one leaf lies strictly between 0 and pi, and idle means every leaf is exactly 0 or pi.
- P36 Curl strength scales the bend: strength 0 is rigid, 1 is the full tip lag, a stronger curl never bends less; flat ends, constant arc length, finite angles and symmetry hold at any strength.

### Cover scrub on the closing gesture (fix after the two-zone drag fix; test tags use design numbers 33-36, so playbook P(N+4))
- P37 The cover angle is monotonic in the drag progress: a longer closing drag never opens the cover more; the angle is `COVER_OPEN_ANGLE * (1 - progress)`.
- P38 Release below 50% returns exactly to the open state: after release or cancel, the book is `open` at `t = TOTAL`, cover progress 1, the page model equals a fresh one and the cover angle is exactly `COVER_OPEN_ANGLE`.
- P39 Release above 50% reaches closed without a jump: the closing starts at the scrubbed cover value, the cover never reopens, and the book ends `closed` on page 0.
- P40 The cover angle never leaves the open-to-closed range: for any progress (NaN, infinities, zero, out of range), any status and reduced motion, the open fraction is in [0, 1] and the angle in [0, `COVER_OPEN_ANGLE`].
### Back closing from the end position (fix after the cover scrub; test tags use design numbers 37-41, so playbook P(N+4)); updated by the end-position fix: the back-close gesture now starts in the end position (index `END_INDEX = PAGE_COUNT`), not on the last page
- P41 The back board angle is monotonic in the drag progress and stays in range: a longer drag from the right zone in the end position never lowers it; for any input (NaN, infinities, out of range, any side, index or reduced motion) it is in [0, pi].
- P42 Release below 50% returns exactly to the end-position open state: after release or cancel, the book is `open` at `t = TOTAL`, side `front`, swing 0, cover 1, the page model equals a fresh one in the end position.
- P43 Release above 50% reaches closed with the back up and then the rest pose face up: the swing at release equals the dragged one, it reaches pi, then the book ends `closed`, all progress values 0, side `front`, page 0.
- P44 The flip is one continuous rotation of exactly 180 degrees: from back up, the swing never increases, each step is bounded, the total is pi, it only turns while the book is at full lift, and it lasts `BACK_FLIP.seconds`.
- P45 Both covers closed never coexists with a turning leaf: for random sequences of open, skip, close, tick, keys and drags, a closed front cover with the back closed or the book closed has no turning leaf; a back close only happens in the end position.

### End position after the last page (test tags use design numbers 42-46, so playbook P(N+4))
- P46 Next from the last page reaches the end position and next from the end is a no-op: by key or by a drag past 50%, the page model equals a fresh one at `END_INDEX` with every leaf turned; a key does nothing there and a drag from the right zone is a closing gesture, not a turn.
- P47 Previous from the end position returns to the last page: by key or by a drag from the left zone, leaves 0 and 1 stay turned and the last leaf is unturned; next then returns to the end position.
- P48 The back board is never closed while a leaf is unturned: for random sequences of open, skip, close, keys, drags and ticks, whenever the swing is pi, the dragged back board is at pi, or a back closing is running, every leaf angle is pi.
- P49 Close from the last page ends closed with all leaves turned first and the book face up on its base: the book stays open until the automatic turn has landed, closes from the open pose with no jump (t = TOTAL, cover 1, swing 0), all leaves are turned during the whole closing, and it ends `closed` with all progress 0, side `front` and a fresh page model.
- P50 Close from the end position equals the back close: a close from the end follows exactly the same sequence (phase, `t`, swing, cover) as the pure back close started from the open pose.
- P51 Each page goes on its own leaf face (design property 23): the front ops of leaf j hold exactly the text of page j from `layoutPages` (title, date, labels, saved values, button label, caption), every back is empty, the end position has no face, no goal, epitaph or notes text appears, and no op leaves the page rectangle.
- P52 Wrapped lines fit the page (design property 24): with any positive width per character, every line is no wider than the width unless it is a single character, the lines keep every non-whitespace character in order, the line count never exceeds the limit, and an ellipsis appears only when text was clipped.
- P53 The face key tracks the drawn text (design property 25): the key of a leaf is equal exactly when its ops are equal, the same project gives the same key, and changing one drawn text changes the key of its own leaf and no other.
- P54 The texture size fits the limit and keeps the aspect (design property 26): integers of at least 1, never above the limit, each side within one texel of the exact scaled size; the page face gives 512 x 686 with the default limit 512 x 768.
- P55 The cross-fade never uncovers the page (design property 27): after every step the texture is visible or the overlay is opaque, the overlay is opaque only for an open book at rest, a turn start or leaving `open` shows the texture and hides the overlay in the same step, the texture goes only after the opacity report, and reduced motion has duration 0 with no blank frame.
### Haunted experience layer (Costume Contest; design properties 47-67, so playbook P(N+9); tasks 11.1 to 11.10 and 12.1)
Run order: tasks 11.1 (P58), 11.2 (P56, P57) and 11.3 (P63, P65, P75) are the foundation and run BEFORE 6.1a (the grimoire), in that order. Tasks 11.4 to 11.10 (P59-P62, P64, P66-P74) run after resurrection (tasks 7 and 8) and the menu (9.1), in numeric order. Task 12.1 (P76) stays after task 7. Task numbers did not change, so the references below are still valid.
- P56 Contrast is symmetric and bounded (design 47, task 11.2): `contrastRatio(a, b)` equals `contrastRatio(b, a)`, lies in [1, 21], and is exactly 1 for a color against itself.
- P57 Theme variables round trip (design 48, task 11.2): `parseCssVars(tokensToCssVars(map))` equals the map.
- P58 The keeper's voice never guilts (design 49, task 11.1): every copy function keeps the name unchanged, and the rest of the string matches no banned pattern and has no exclamation mark.
- P59 Subtitles follow the script (design 50, task 11.4): null only in gaps; the visible text is a word-aligned prefix; the revealed word count never decreases; line starts strictly increase.
- P60 The entrance always reaches the correct final state (design 51, task 11.4): valid phases, `t` in range, only `playing` advances, skip and natural end give the same outcome, reduced motion never plays.
- P61 The seen flag is set at ENTER and never cleared (design 52, task 11.4): replay never clears it; a seen start is `done`; ENTER unlocks audio.
- P62 Entrance visuals are bounded (design 53, task 11.4): finite values, densities and alpha in [0, 1], deterministic, whisper gain 0 outside word windows, a smaller motion scale never moves faster.
- P63 Comfort flags only remove effects (design 54, task 11.3): calm mode or reduced animations turns off flashes, shakes and fast mist; `motionScale` is 1 only when both are off.
- P64 The audio mix is silent until unlocked and respects mute and comfort (design 55, task 11.5): gains in [0, 1], master 0 when locked or muted, no thunder without flashes, wind gain non-decreasing in the strength.
- P65 Preferences migrate and round trip (design 56, task 11.3): `calmMode` and `muted` false, `introSeen` equal to the old `seeded`, export then import returns equal data.
- P66 Wind is bounded and continuous (design 57, task 11.6): unit direction, strength in [0, 1], changes proportional to the time step.
- P67 Leaves stay in the graveyard (design 58, task 11.6): positions finite and inside the bounds, count constant, zero `dt` changes nothing.
- P68 Spectre paths are continuous, bounded and harmless (design 59, task 11.7): speed limit, opacity cap 0.35, opacity 0 below the near distance, non-decreasing in the distance.
- P69 Lightning respects the flash limits (design 60, task 11.8): minimum interval, at most one flash per second, multiplier in [1, 1 + MAX_BOOST] (MAX_BOOST was 0.6, raised to 4 after the first look) and exactly 1 outside a flash, nothing starts when not allowed.
- P70 Thunder follows the flash by the distance delay (design 61, task 11.8): delay `min(distance / 343, 12)`, never before the flash, gain in [0.05, 0.6] and non-increasing.
- P71 Skull placements avoid obstacles (design 62, task 11.9): exact count, inside the bounds, outside every obstacle, minimum spacing, deterministic.
- P72 Scare moments happen only where allowed (design 63, task 11.10): zero offset unless exploring, book closed, no sequence and shakes enabled; starts only while walking.
- P73 The shake is bounded and smooth (design 64, task 11.10): envelope in [0, 1], zero at both ends, offset under the peak, look state unchanged.
- P74 Scare cooldown and duration (design 65, task 11.10): 2 to 3 s, one at a time, cooldown respected, deterministic by seed.
- P75 The atmosphere budget fits the limits (design 66, task 11.3): leaves 30 to 60, spectres 3 to 5, no count decreases with quality, Low is the smallest.
- P76 The sigil is deterministic, bounded and symmetric (design 67, task 12.1): same id gives the same spec, 6 to 14 strokes, fold 3 to 8, points inside the unit disc, rotational symmetry.
### Burial ritual (design properties 68-76, so playbook P(N+9); task 6.1b.1 writes P77, P78, P79, P80, P81 and P85; P82 comes with session C and is extended by session D, which also writes P83 and P84)
- P77 The step machine keeps a valid step and only skips optional steps (design 68, task 6.1b.1): `0 <= step < 7` after every event; a required step is never passed with invalid text or skipped; optional steps can be skipped; SEAL is accepted exactly when `canSeal(draft)`; `cinematic` is entered only from a valid last step or an accepted SEAL.
- P78 Forward then back restores the step and the draft (design 69, task 6.1b.1): advancing k valid steps and going back k steps returns to the same step with the same draft values.
- P79 The draft never reaches the store before the commit, and cancel before it restores the previous state (design 70, task 6.1b.1): a projects array held by reference is unchanged and the machine module has no store import; CANCEL in `writing` gives `idle` with an empty draft and a new START begins at step 0 with an empty draft.
- P80 Step validation agrees with the domain, and sealing equals skipping through (design 71, task 6.1b.1): a draft whose steps all validate is accepted by `buryNewProject` when a slot is free; SEAL gives the same input as SKIP_STEP through the remaining optional steps; link text passes only if every non-blank line is a safe http or https link and the count is within the limit.
- P81 The previewed slot is free and is the allocated slot (design 72, task 6.1b.1): `allocateSlot` is null exactly when every slot is used by a resting project, otherwise it is unused and equals the slot `buryNewProject` allocates.
- P82 The commit is single, atomic and precedes the cinematic (design 73, task 6.1b.5, extended by task 6.2.1): over any sequence of events, `commitBurial` runs at most once per ritual; after a success the list is the initial list plus exactly one complete resting project with a unique free slot; after a failure the list is reference-identical to the initial one. Task 6.2.1 adds that no timeline tick runs before COMMIT_OK, for any mix of ticks, commit requests and `dt` (zero, NaN, above the clamp); the driver creates its run only on COMMIT_OK, so before it there is nothing to tick (`burialDriver.test.tsx`).
- P83 Any skip or reload point ends in the final state, and the reveal-pending flag is UI-only (design 74, task 6.2.1): for any tick history and any skip (Escape, Enter, Space or a lost lock), the result is one resting project at its committed slot, the camera at the player's pose captured at `COMMIT_OK` with the camera override released (task 13.6: the burial no longer turns the player toward the slot), glow sprite removed, flag cleared, ritual idle and input free; the flag is cleared by skip, DONE and unmount; a fresh start after a reload has no flag; the persisted payload with the flag set equals the payload with it cleared; a store snapshot at any tick is the initial list before the commit and the initial list plus one complete project after it (`burialDriver.test.tsx`, `revealPending.test.ts`).
- P84 The timeline is bounded, frame-rate independent, in place, and instant with reduced motion (design 75, task 6.2.1): every progress value (`dolly`, `appear`, `glow`, `back`, all functions of `elapsed`, total 4.8 s) stays in [0, 1] for any `dt` (negative, NaN, infinite, above the clamp), the same total time split differently below the clamp gives the same progress, the timeline, progress and effects records keep their identity, skip lands on the final state for any time, and with reduced motion or calm mode one tick reaches the final state (`burialTimeline.test.ts`).
- P85 Locks and the one-cinematic guard (design 76, task 6.1b.1): `inputLocked` is true exactly when the phase is not `idle`, the pointer is released exactly while `writing`, START is accepted only from mode `exploring`, and a book OPEN is refused while the ritual phase is not `idle`.

### Resurrection sequence (design properties 77-80, so playbook P(N+9); task 7.2)
- P86 The embers finish and the book is gone before any specter step begins (design 77, task 7.2): over any `dt` sequence (zero, NaN, negative, above the clamp), no group B progress (`gather`, `form`, `depart`, `vanish`, `return`), no `groupBTime` and no `specterTime` is above 0 until the embers step is complete, all four parts (cover, spine, pageBlock, pages) are at 1 and `bookGone` is set; consequently the specter active count and the camera follow weight are 0 until then; each step starts only when the previous one is at 1; `done` only after the last step (task 13.3 replaced the steps `smoke`, `rise`, `fly` and `fade`).
- P87 The resurrection timeline is bounded, frame-rate independent, in place and instant with reduced motion (design 78, task 7.2): the steps are `embers` 3.4 s, `gather` 2.0, `form` 1.4, `depart` 3.4, `vanish` 1.0 and `return` 1.6; every progress value in [0, 1], `groupBTime` in [0, 9.4] and `specterTime = min(groupBTime, 7.8)`, position never decreases, the same total time split differently below the clamp gives the same step and time, the state, progress and effects records keep their identity, and one instant tick equals the final-state function (also the hook for task 7.3: a skip at any moment equals the final-state function and cleans up like a natural end; Escape, Enter, Space or a lost lock skip; a reload mid-sequence starts with no held tomb and no replay, because `resurrect` flushes the save synchronously and the held list is never persisted).
- P88 Embers are amber and bounded, and the specter is harmless (design 79, task 7.2): every ember color has red >= green >= blue and the three ember tokens are in the amber hue range; the specter is one `Points` of particles (task 13.2 to 13.4; shed smoke is part of it, there are no smoke sprites): every particle alpha stays in [0, 1] and is 0 before the book is gone and after the end; particle colors and the dot texture are outside the amber hue range (a soft near-black body, no ring); the specter center moves away from the tomb along a fixed heading turned around, with wind, never back toward it, within a bounded distance, and `specterCenter` and `writeSpecter` take no player position; counts grow with quality (`SPECTER_BUDGET` 1200, 1800 and 2500) and Low is the smallest.
- P89 Save first, one resurrection at a time, the tomb is released at the end (design 80, task 7.2): whenever the sequence may run the project is already saved as Resurrected (once, no duplicate, slot cleared); a start is accepted only from the open book, alone, for a resting project with a next action, and a refusal leaves the store untouched; at most one tomb is held; ending the sequence releases it, so the tomb, its collider and its book handle are removed (example test `tombRetiring.test.tsx`).

### Cinematic rework (design properties 81-95, so playbook P(N+9); tasks 13.1 to 13.7, written in 13.9)
- P90 The silhouette is deterministic, finite and driven by the count alone (design 81, task 13.2): `silhouetteCount` is an integer in [0, `SPECTER_MAX_PARTICLES`] (2500) for any input (negative, NaN, infinite, fractional); `writeSilhouette` writes exactly three finite floats per point, identical bytes on a second call, the first `k` points of a shape of size `n` equal the shape of size `k`, and every point is within |x| <= 1, 0 <= y <= 2.6, |z| <= 0.3. Test: `specterShape.test.ts`.
- P91 The specter state is finite for any time (design 82, task 13.2): for any count, heading (NaN and infinities included) and time (negative, NaN, infinities, far beyond the end), `writeSpecter` writes only finite positions and alphas, every alpha is in [0, 1], and the returned active count equals the number of alphas above 0. Test: `specterParticles.test.ts`.
- P92 The same time gives the same specter state (design 83, task 13.2): evaluating times in any order, one time twice, or jumping straight to a time (a skip) gives bit-identical `positions` and `colors` to a first evaluation on fresh buffers. Test: `specterParticles.test.ts`.
- P93 All specter particles are gone after the end (design 84, task 13.2): at any time at or after `SPECTER_TOTAL` (7.8, infinity included) and at any time at or before 0, every alpha is 0, every position is the parked position and the active count is 0; at `specterTime` 0 the timeline reports the specter inactive. Test: `specterParticles.test.ts`.
- P94 The active particle count never exceeds the cap (design 85, task 13.2): for any requested count and any time the buffers hold at most `min(count, SPECTER_MAX_PARTICLES)` particles and the active count stays under that number and under the budget of the quality (`SPECTER_BUDGET`: Low 1200, Medium 1800, High 2500, retuned after 13.4; the design text still says 400, 600, 800). Test: `specterParticles.test.ts`.
- P95 The resurrection camera pose is finite for any input (design 86, task 13.5): for any `groupBTime`, captured player pose and tomb frame (non-finite fields included), `writeResurrectionCamera` writes a finite pose with `|pitch| <= 75` degrees and the position equal to the player's finite position. Test: `resurrectionCamera.test.ts`.
- P96 The resurrection camera has no jump and returns to the player's pose (design 87, task 13.5): for any valid pose and `du` in (0, 0.1], yaw (shortest angle) and pitch change by at most `MAX_CAMERA_RATE * du` (3.5 rad/s); for `u <= 0` and `u >= GROUP_B_TOTAL` (9.4) the pose equals the captured player pose exactly; a run to the end and a skip to the end give the same final pose. Test: `resurrectionCamera.test.ts`.
- P97 The specter stays framed while it is on stage (design 88, task 13.5): for a player at least 1.5 m from the tomb, inside its front cone, with any yaw, and any `u` in `[FOLLOW_IN_SECONDS, SPECTER_TOTAL]` with at least one active particle, the angle between the camera forward vector and the direction to the specter center is at most `FRAME_CONE` (0.45 rad). `FRAME_DROP` 0.3 m was retuned in 13.5 for this; the look lag (0.35 s, then 0.1 s) was removed in the polish pass (15.9), because at the launch it put the aim more than a metre behind the specter. A fixed sweep over the launch window from 1.5 to 2.2 m backs the random property. Test: `resurrectionCamera.test.ts`.
- P98 The burial camera pose is finite and has no jump (design 89, task 13.6): for any `elapsed` and any player pose, hold pose and slab point (non-finite fields included), `writeBurialCamera` writes a finite pose with `|pitch| <= 75` degrees; for valid poses and `du` in (0, 0.1] the position changes by at most the dolly speed bound and yaw and pitch by at most `MAX_CAMERA_RATE * du`. Test: `burialCamera.test.ts`.
- P99 The burial camera starts and ends at the player's pose and holds 3 m from the slab (design 90, task 13.6): at `elapsed <= 0` and `elapsed >= 4.8` the pose equals the captured player pose exactly; during the hold (`DOLLY_IN` 1.8 s to 3.4 s) it equals the hold pose, 3.0 m (`HOLD_DISTANCE`) from the slab point horizontally, on the front side of the tomb, looking at the slab (unless the pitch clamp applies); a run to the end and a skip to the end give the same final pose. Test: `burialCamera.test.ts`.
- P100 The page summon is finite for any time (design 91, task 13.7, updated by 14.3 and 14.4): for any kind, direction, quality and time (negative, NaN, infinities), `summonProgress` is in [0, 1] and `writePagePose` writes a finite pose with opacity in [0, 1] and scale above 0; the page opacity follows the reveal window `MAGIC_LOOK.reveal` (full 0.45 to 0.8, short 0.3 to 0.7 of the summon); the rising magic streams (`writeMagic`, `streamState`) are finite, inside `magicBounds`, with alpha in [0, 1] (the full stream bounds are P122). There are no motes or shards. Tests: `pageSummon.test.ts`, `pageMagic.test.ts`.
- P101 Page summon progress is monotonic (design 92, task 13.7): for any kind, direction and `t1 <= t2`, summon progress, summon opacity and dismiss progress do not decrease, summon offset and tilt do not increase, and the dismiss opacity does not increase. Test: `pageSummon.test.ts`.
- P102 A landed page equals the final pose, and two pages are never visible at once (design 93, task 13.7): for `t >= inSeconds` (full 2.2 s, short 0.5 s) the summon pose is `FINAL_POSE` and `isLanded` is true; before it, with a positive duration, `isLanded` is false; in a swap the outgoing and incoming opacity are never both above 0, the incoming stays 0 until the outgoing page has dissolved, and after `outSeconds + inSeconds` the incoming pose is `FINAL_POSE`. Test: `pageSummon.test.ts`.
- P103 The particle count stays within the budget and the cap (design 94, task 13.7, superseded by P119 and P124 in 14.3 and 14.4): the 30 to 40 motes of 13.7 and the shards of 14.2 no longer exist; `clampMagicCount` is an integer in [0, 1600], `magicCount` is 800, 1200 and 1600 for Low, Medium and High, 0 when instant, and the active count never exceeds the count given nor the cap. Tests: `pageMagic.test.ts`, `budget.test.ts`.
- P104 Reduced motion and calm mode make every page animation instant (design 95, task 13.7, updated by 14.3 and 14.4): with `instant` true the durations are 0, the progress is 1, the summon pose is `FINAL_POSE`, the dismiss pose has opacity 0, the swap's incoming page is `FINAL_POSE` and its outgoing page has opacity 0, `isLanded` is true at `t = 0`, `magicCount` is 0, no particle is drawn and no aura is drawn. Tests: `pageSummon.test.ts`, `pageMagic.test.ts`, `magicTransitions.test.tsx`.

Page-count semantics changed with the end position: `index` runs from 0 to `END_INDEX` (3) while `PAGE_COUNT` stays 3, so P9, P10, P11 and P28 to P35 now range over every position (0 to 3), and "next" is possible from the last page. The old rule "the last page closes from the right zone" moved to the end position.

### Book of the risen (design properties 96-101, so playbook P(N+9); task 8.1)
- P105 Every project is in exactly one section (design 96, task 8.1a): `risenSections` puts every resurrected project in `resurrected` and every accomplished one in `accomplished`, once each, in input order; resting projects are in neither; the two counts add up to the non-resting total.
- P106 The view machine stays consistent (design 97, task 8.1a): after any event sequence (wrong-phase events, empty ids, repeated CONFIRM_DELETE, REST_SAVED with another id, SKIP anywhere) invariants R1 to R5 hold; view events are accepted only in `open`; `uiMode()` is `risen` exactly when the phase is not `closed`; `pointerReleased()` only in `opening` and `open`; an ignored event changes nothing; once landed, Escape steps back confirm, detail, list, closing.
- P107 Delete never happens without a confirmation (design 98, task 8.1a): the `delete` effect comes only from CONFIRM_DELETE in `confirm` with `deleting` false, at most once per entry into `confirm`, and `routeRisenKey` never maps any key to a delete or to CONFIRM_DELETE; after an accepted CANCEL_DELETE, BACK, CLOSE or SKIP nothing is deleting.
- P108 Action guards agree with the domain (design 99, task 8.1a): `canHonor` iff `honor` succeeds, `canRestAgain` iff `restAgain` succeeds, a full graveyard gives the `graveyard_full` calm notice, and a store action whose guard is false leaves the projects list reference-identical.
- P109 The UI state is never persisted (design 100, task 8.1a): the export is identical before and after any event sequence, no phase, view, section, selection or reveal field appears in it, and a fresh machine is closed with no selection, no reveal and no reveal-pending flag.
- P110 The cover sequence is bounded, ordered and instant when reduced (design 101, task 8.1b): for any `tickRisenCover` calls with random direction changes and any `dt` (zero, NaN, negative, infinite, above the clamp), `t` stays in [0, 1] and moves by at most `MAX_FRAME_DELTA / RISEN_COVER.seconds` per call; the same total time split differently below the clamp gives the same `t`; a reversal retraces the same values; `pagesAllowed` is true only at `t = 1`; `instant` reaches the target in one call. Ends snap within 1e-9 so rounding never leaves the pages waiting.
- P111 The torn edge outline is deterministic, closed and close to the rectangle (design 102, task 14.1): for any seed (integers, negatives, NaN, infinities, beyond 32 bits) `writeTornEdge` writes 96 finite points in [0, 1], the same bytes in any order, each within 0.03 of the border, neighbours (last to first included) at most `TORN_MAX_STEP` apart; `tornClipPath` is a `polygon(` string with 96 pairs and the same instance per seed; `restingTilt` is within 0.6 degrees. Test: `tornEdge.test.ts`.
- P112 toRoman is correct and total (design 103, task 14.1): 1 to 3999 give a canonical numeral that parses back to the same number (1 to 7 give I to VII); NaN, infinities, zero, negatives, fractions and 4000 and above give an empty string and never throw. Test: `roman.test.ts`.
- P113 (superseded by P117 in task 14.3; the shard code is removed) Shard positions are finite and inside the bounding box (design 104, task 14.2): for any direction, kind, quality, time (negative, NaN, infinities), instant flag and page size (non-finite or non-positive count as 1), every shard position, size and alpha is finite, positions lie inside `shardBounds`, sizes are in range and alphas in [0, 1]; the eight ember sparks are finite, inside their corner boxes, at most 3 px and at most 0.9 alpha. Tests: `pageShards.test.ts`, `emberSparks.test.ts`.
- P114 (superseded by P118 in task 14.3; the shard code is removed) Every shard lands exactly on its target (design 105, task 14.2): for any kind, quality and `t` at or past the in-time (infinity included) every shard is on `shardTarget(i, width, height)` (stored Float32 values, `Object.is`) with alpha 0 and active count 0; `shardTarget` is deterministic, has prefix equality across counts and lies inside the inset page rectangle; with `instant` the same holds at `t = 0`. Test: `pageShards.test.ts`.
- P115 (superseded by P119 in task 14.3; the shard code is removed) The shard count never exceeds the cap (design 106, task 14.2, replaces P104's mote clause): `shardCount` is an integer in [0, 800]; 400, 600 and 800 for Low, Medium and High, never decreasing with quality, 0 when instant; the active count never exceeds the count given nor the cap. Test: `pageShards.test.ts`, `budget.test.ts`.
- P116 (superseded by P120 in task 14.3; the shard code is removed) The same time gives identical shard buffers (design 107, task 14.2): the buffers for a time `t` are bit-identical to those of a fresh buffer for any sequence of times (repeated, out of order, jumping), and `grainStep` (integer 0 to 4, monotonic, 4 when instant) is identical too. Test: `pageShards.test.ts`.
- P117 (superseded in part by task 14.4: the swap burst, the glow and the gather ring are removed; the streams of P122 to P130 replace them) Magic particles and glow are finite and inside their bounds (design 108, task 14.3): for any direction, kind, quality, time (negative, NaN, infinities) and page size (non-finite or non-positive count as 1), every particle position, size and alpha written by `writeMagic` is finite, positions lie inside `magicBounds`, sizes are in range, alphas are in [0, 1], variants are 0 or 1; `writeGlow` writes a finite alpha in [0, 1] and a scale in [1, 1.5]. Test: `pageMagic.test.ts`.
- P118 (superseded in part by task 14.4: the swap burst, the glow and the gather ring are removed; the streams of P122 to P130 replace them) Nothing is drawn at the start, at the end or when instant (design 109, task 14.3): at `t <= 0` (NaN included) and at `t >= duration` (infinity included) `writeMagic` returns 0 with every alpha 0 and `writeGlow` writes alpha 0; with `instant` the same at every `t`, and the summon pose is `FINAL_POSE`. Test: `pageMagic.test.ts`.
- P119 The particle count stays within the budget and the cap (design 110, task 14.3, replaces P115): `clampMagicCount` is an integer in [0, 1600] for any input; `magicCount` is 800, 1200 and 1600 for Low, Medium and High, never decreasing with quality, Low within 600 to 1000, 0 when instant; the active count never exceeds the count given nor the cap. Tests: `pageMagic.test.ts`, `budget.test.ts`.
- P120 (superseded in part by task 14.4: the swap burst, the glow and the gather ring are removed; the streams of P122 to P130 replace them) The same time gives identical particle buffers (design 111, task 14.3, replaces P116): the typed buffers, the active count and the glow record for a time `t` are bit-identical (`Object.is`) to those of a fresh buffer, for any sequence of times. Test: `pageMagic.test.ts`.
- P121 (superseded in part by task 14.4: the swap burst, the glow and the gather ring are removed; the streams of P122 to P130 replace them) Glow and particle colors are outside the amber hue range (design 112, task 14.3): every color stop of the dot and the glow, and the star, is a pale blue token (`mist` or `revealGlow`), hue 200 to 250 degrees, blue not below red or green, not amber at any alpha; no module of the effect references an ember token; the amber scan allows `TOKENS.ember` only in `src/cinematics` and the theme. Tests: `magicSprites.test.ts`, `skin.test.ts`.
- P122 Streams and aura are finite and inside their bounds (design 113, task 14.4): for any clock, state, page size and count (NaN, infinities, negatives, non-positive sizes), `writeMagic` and `streamState` give finite values, every particle inside `magicBounds`, alpha in [0, 1], size in [`MAGIC_SIZE_MIN`, `MAGIC_SIZE_MAX`].
- P123 The same inputs give identical output in any call order (design 114): the typed buffers and the stream state are bit-identical (`Object.is`) to those of a fresh buffer, however many other times were computed before; no `Math.random`, no clock.
- P124 The active count stays within the budget and the cap (design 115): `magicCount` is 0 when instant and within [0, 1600] and the tier otherwise; the reading level draws between 0.4 and 0.6 of the pool and the intro at least 0.85.
- P125 Particles move continuously (design 116): for `dt` up to 0.05 s a particle moves at most `maxSpeed` times the larger page side times `dt`, except where its alpha is 0 at a respawn.
- P126 The page interior stays almost clean (design 117): the share of active particles inside the text-safe rectangle is at most 0.06 and their alpha at most 0.15.
- P127 Magic colors come from one data place and avoid amber (design 118): colors come only from the `MAGIC_COLORS` tokens, all outside the amber hue range and each in its family range; none is text.
- P128 A swap starts no burst and no glow (design 119): the stream buffers and the aura are identical with and without swaps or page turns; only the page pose animates.
- P129 The streams never stop while a page is open and end in nothing (design 120): the reading state is constant, the intro ends exactly at the reading level, the outro ends at exactly 0 (level, aura and wind), and a skip gives the reading state at once.
- P130 (removed in the polish pass, task 15.1: the world no longer freezes while a page is open) The 3D scene is paused exactly while a page is open (design 121). Only its frame-delta clamp survives, as P131.

### Polish pass (task 15; design section "Polish pass")
- P131 The frame step is clamped (15.1): `clampFrameDelta` is in [0, `MAX_FRAME_DELTA`] for any input, NaN and negatives count as 0. Test: `frameDelta.test.ts`.
- P132 Walking needs the pointer (15.1): `allowsMovement` is true only for `locked` and `fallback`, never for `idle`, `lost` or `released`. Test: `player.test.ts`.
- P133 Ledger keys (15.4): `nextIndex` is -1 for ArrowUp, W and Z, 1 for ArrowDown and S, 0 for any other key; the focus wraps from the first entry to the last. Test: `gameMenu.test.tsx`.
- P134 The guardian float is bounded and still at the ends (15.6): `writeGuardianDrift` is finite for any time and amount, stays within 1.3 times the bob and 1.35 times the sway, is zero at presence 0, and moves while the guardian speaks; every line after the first starts as its move starts. Test: `intro.test.ts`.
- P135 Gate and hut vines never cut through stone or walls (15.7, 15.8): no gate vine point is inside a pillar shaft, inside the passage a vine is only on the ground or on the crossbar, the crossbar wrap stays at its radius, and the hut vine stays outside the walls and under the roof edge. Test: `vines.test.ts`.
- P136 Hut weathering is bounded and deterministic (15.8): every tint is in [0, 1] and the same for the same point, the foot of the walls is darker than the middle, the ridge sag is zero below the eaves and at the gable ends and never more than `RIDGE_SAG`, and the module is pure. Test: `hutWeathering.test.ts`.
- P137 The specter is framed at its launch (15.9): a fixed sweep of headings, distances 1.5 to 2.2 m, front angles, eye heights and times 3.35 to 3.75 s keeps the specter center within `FRAME_CONE`. Test: `resurrectionCamera.test.ts`.
## 3. Hooks worth creating in Kiro
- On save of files in src/domain: run the domain test suite.
- On creating a new file in src/world or src/cinematics: remind to dispose geometries/materials and add cleanup.
- Before commit: check that .gitignore does not exclude .kiro, and that LICENSE exists.

## 4. Write-up outline (follows the five judging criteria)
For each criterion: the claim, then the evidence in the repo and in the demo.

### Potential Impact
- Claim: abandoned projects are common, and a calm place to keep them and restart one with a realistic first step is useful beyond the hackathon.
- Repo: `product.md` (core loop, no guilt, no penalties), requirement 5.1 (resurrection needs a next action), the simple non-3D path, local-only data with export and import.
- Demo: bury a real idea, come back to it, resurrect it with one next action, find it in the grimoire.

### Technological Implementation
- Spec: `graveyard-core` (requirements in EARS, design with numbered properties, tasks run one per session).
- Steering: `product.md`, `tech.md`, `structure.md`, `hackathon.md`.
- Hooks: Perf and Cleanup Review (save in `src/world`, `src/cinematics`), Log Completed Task (tasks.md saved, appends to `docs/KIRO_LOG.md`), Low Quality Render Reminder (save in `src/book`, `src/cinematics`, `src/world`), Pre-submission check (manual).
- Property-based testing: 137 playbook entries (P1 to P137; P130 removed in the polish pass). The static counts that follow were taken before tasks 8.1 to 14.4 and are out of date. The suite has 70 distinct tagged properties (`Feature: graveyard-core, Property N`, design numbers 1 to 85), 118 `fc.assert` calls and 664 tests in 72 files. These are static counts from the source on 2026-11-24. Re-run `npx vitest --run` and record the passing total before submitting.
- Sub-agents: to fill in. `docs/KIRO_LOG.md` does not record which sessions used sub-agents.
- Where Kiro surprised us (from `docs/KIRO_LOG.md`):
  - The cover-scrub property with NaN input found that `dragTo` turned a NaN distance into NaN progress (a real bug, now fixed).
  - Writing "both sides" generators for the two drag zones showed that the older tests dragged "previous" from the wrong page.
  - While coding the curved page, Kiro found that the design's hinge rotation of 0 would make the leaf jump and cut the cover, and corrected it (`f * (pi - turnedLeafAngle(j))`).
  - The mesh comparison test caught a wrong strip origin in the first draft of the curl.
  - The first run of the book axis test failed: the test ignored the board thickness, and the code was right.
  - Property 88 (the specter stays framed) failed now and then in the polish pass. Instead of loosening its tolerance, a probe of 200,000 cases found 115 real failures, all at the specter's launch from the closest reading spots, caused by the camera's look lag; removing the lag brought it to 0 (task 15.9).
- Demo: skip a cinematic mid-way and reload mid-way, both landing on the correct state. Show the test run and the `.kiro` folder.

### Design
- Claim: the haunted theme carries the function, and reading and writing stay legible.
- Repo: the subsection "How the spookiness serves function" below; contrast and copy-tone properties (P56, P58); comfort flags (P63); amber reserved for resurrection (P88); Low quality as the default.
- Demo: the closed book on its tomb, the book opening and turning pages, the embers and the specter, calm mode.

### Innovation
- Claim: other graveyard apps are generated from a GitHub profile. This one is personal and first-person, the book physically leaves its tomb, and resurrection is a real status change that needs a next action.
- Repo: section 5 below; the burial ritual, resurrection and cinematic rework properties (P77 to P104).
- Demo: the full loop from burial to grimoire in one continuous take.

### Presentation
- Claim: one clear loop, shown on the target machine, in under 3 minutes.
- Repo: README (setup, controls, license), this write-up, `docs/ASSETS.md` (every asset licensed).
- Demo: the script below, English subtitles, no copyrighted music.

### 3-minute demo script
| Time | Shot | Point to make |
| --- | --- | --- |
| 0:00-0:15 | Title, then the gate at night | A graveyard for abandoned projects |
| 0:15-0:35 | Entrance voice with subtitles, first steps | Onboarding is part of the world, and it can be skipped |
| 0:35-1:05 | Burial ritual: write the idea, seal it, the book lands on its tomb | Data is saved first, then the cinematic plays |
| 1:05-1:35 | Walk to a tomb, open the book, turn pages, drag the cover closed | Reading stays simple and legible |
| 1:35-2:05 | Add a next action, resurrect: embers, specter flies away | Resurrection is a real status change |
| 2:05-2:20 | Grimoire in the hut: the project is listed as Resurrected | Not deleted, not duplicated |
| 2:20-2:30 | Skip a cinematic, reload, the state is correct | Animations never block |
| 2:30-2:50 | Kiro: spec, steering, hooks, tests passing | How it was built |
| 2:50-2:58 | Closing line and repo URL | |

### How the spookiness serves function (write-up outline)
Judges ask whether the haunted theme enhances the function. One line per element, each with the concrete feature it maps to:
- The closed book means the idea is resting. It stays on its tomb and nothing asks for it.
- The next action is the key to resurrection. The book only wakes with one realistic next action (requirement 5.1), and the entrance teaches this.
- The lantern (the hut with the lectern, the central grimoire) is where you manage projects: create, list, rest again, honor.
- The embers are for resurrection only. Amber appears nowhere else (tokens, book, effects), so the color itself says "this idea is waking".
- The entrance voice is onboarding. The unseen guide is a whisper with synchronized subtitles that teach walking, opening a book with E and the next action; it is shown once, skippable and replayable.
- Supporting points: the sigil identifies each book at a glance; wind and sound tell where you are; scares never block work (no flash or shake while a book is open, calm mode and reduced animations turn them off); the copy never guilts.
- Evidence to cite: P56-P76 (contrast, copy tone, entrance, comfort, scare limits), the copy coverage test, the amber scan and the Low-quality measurements in `docs/KIRO_LOG.md`.

## 5. Differentiation to state clearly (existing graveyard apps exist)
Existing projects mostly generate a graveyard from a GitHub profile. This one is personal and local, first-person and physical (the book leaves its tomb), and resurrection requires a realistic first step.

## 6. Risks to watch
Performance on weak GPUs (test early, Low by default); scope (sound last); video quality (the full loop must fit under 3 minutes); disclose any pre-existing prototype work.

## 7. Submission checklist
Public repo + license visible; /.kiro committed; working URL or test build; text description; video under 3 min on YouTube; write-up; category = Costume Contest; all text in English; deadline December 4, 2026, 2:00 pm PT.
