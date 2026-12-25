# ROMPILIPOMPOM

**A cinematic 3D endless runner for the browser.** Run through a rain-slicked harbor city at night — vault barriers, slide under portals, grab coins, pocket harbor amber and cap your luck with **lucky star** coins to ignite the **ROAR**: **ROMPILIPOMPOM!**

Built with Three.js, plain ES modules, the Web Audio API and a fully procedural asset pipeline. No backend, no external APIs, no paid assets — everything lives in this repository and runs as a static site on GitHub Pages.

![ROMPILIPOMPOM gameplay](docs/gameplay.jpg)

| Main menu | Shop |
| --- | --- |
| ![Main menu](docs/menu.jpg) | ![Shop](docs/shop.jpg) |
| **Gameplay** | **Mobile (landscape)** |
| ![Gameplay](docs/gameplay.jpg) | ![Mobile gameplay](docs/mobile.jpg) |

The full **Harbor Ember** interface design lives in `docs/ui/` as a FigCraft project (`rompilipompom_ui.figcraft`, authored by `build_design.mjs`) with ten mockup renders in `docs/ui/renders/`.

---

## Highlights

- **Signature power: the Roar** — only **lucky star** coins charge it. Every 10 lucky stars unleashes a 6-second ROMPILIPOMPOM roar: a deep, layered announcer voice (`public/assets/audio/rompilipompom.wav`), an over-the-top roar pose, an energy aura with orbiting rings and sparks, a screen-wrapping banner, **1.5× speed**, a camera FOV punch, shake and a bloom pulse. While roaring, your magnet sweeps up coins from **all three lanes**. There is no invincibility — hitting an obstacle mid-roar is death. Charge does not build while the roar is active and nothing carries over when it ends; you need 10 fresh stars to fire again. Ignition is hitch-free: the aura, its warm light and the boost post/UI state are pre-warmed at load, and the ~250-node jackpot cue is scheduled in timed batches on a single audio clock, so the frame the roar fires stays as smooth as any other.
- **Casino-flavored roar** — a slot-machine lever *clunk*, reel whirr, accelerating ticks, a three-reel stop *thud*, a rising bell arpeggio, a *cha-ching* and a coin shower, layered under drums, body and breath.
- **Three collectibles** — spinning gold **coins** (+1 coin unit of score), rare **harbor amber** crystals (+5 coin units of score, big burst and bell) and **lucky star** coins (+3 coin units of score, +1 roar charge, violet sparks and chime). Lucky stars replace the last 3 coins of a coin run with a 25% chance per breather section. Amber no longer charges the roar; it is pure score.
- **Coin combo chain** — the first coin starts nothing; the **third** coin within a pickup streak opens the combo. Collect more coins (each coin counts 1, lucky stars 3, amber 5) to grow the chain, and let it drop if **2 seconds** pass without a pickup, when the run ends or when you return to the menu. A compact pill above the touch-control row shows the live count with a pop on every pickup and a tier color shift. Three voiced callouts fire as the chain hits milestones: **15 → "pompa"** (a punchy female arcade announcer), **30 → "amonga"** (a bright young male announcer, a brighter sibling of the ROMPILIPOMPOM voice) and **60 → "kongalala"** (a deep male announcer with chest and growl). Each one opens with a quick two-beat stutter of its first syllable — a light arcade-announcer bounce — before the full word slams in over the tier-up stinger. Higher counts keep the ×N readout and stay in the top tier. The ROMPILIPOMPOM roar voice itself is untouched.
- **Sculpted 3D mascot** — "Rompi": a stocky stylized shark-headed streetwear figure, built as a high-density procedural sculpt (~367k vertices / ~361k sculpted faces across body and head, Draco-compressed to a ~4 MB GLB). Blue-grey cranium with a white underslung muzzle and throat, a heavy V brow over half-lidded glossy layered eyes, sculpted slanted nostrils, a wide jagged interlocking grin with individual curved fangs, tongue and gums, five carved gill slits per cheek with crest ridges, dermal ripples, scars and a tall falcate dorsal fin with rayed ridges. He wears an oversized black hoodie with the hood down — bunched into a pouch with a hanging V point on the upper back — heavy stacked fabric folds, ribbed cuffs and hem, rope drawstrings with ribbed metal aglets, grommets, crown-over-"R" prints on the chest and across the back, stitched raglan seams, a kangaroo pocket and topstitching; baggy washed charcoal cargo pants with knee and ankle stacking, flat-felled seams, bellows flap pockets and back welt pockets; articulated clawed hands with knuckles, palm creases and curved dark talons; and chunky paneled low-top sneakers with piped and stitched eyestays, metal eyelets, criss-cross laces and bow, tongue label, padded collar, heel pull tab, raised toe cap, midsole pinstripe groove and lugs plus underfoot tread bars. One rigged GLB with seven skeletal clips: `Idle`, `Run`, `Jump`, `Land`, `Slide`, `Boost`, `Death`.
- **Harbor Ember UI** — the complete interface has been rebuilt around one design system: near-black harbor panels (`#070608` / `#17100e`), warm ink text, ember/gold gradients, teal and violet accents, and Russo One / Oswald / Inter typography. Main menu, shop, settings, pause, game-over, loading and the in-run HUD (score stack, roar meter, district pill, combo readout, close-call and district banners, touch controls) all share it. Every state was designed first in FigCraft and exported as mockups (`docs/ui/renders/`). On portrait phones the one-time "turn your phone sideways" nudge is now a compact top-left card that never touches the top-right SHOP button.
- **Living menu showcase** — while the menu is open, Rompi idles on a lit turntable pedestal under a hero camera, ringed by three rotating gold HUD arcs and tick marks. Drag anywhere on the scene to spin him — the spin carries inertia and settles back into a slow auto-rotate. The pedestal folds away the instant a run starts and rebuilds when you return to the menu.
- **Close-call bonuses** — squeezing past an obstacle without touching it pays out. Clearance is measured continuously against each obstacle's real box while it passes the runner plane (sideways squeeze, skimmed jump or slide, tight vault all count). The best call of a frame triggers a **"CLOSE CALL +50"** pop, a spark burst, a light shake, +2 coins (×1.5 at full roar), +1 combo step and progress toward the Close Calls mission. Real collisions are excluded — the bonus only fires for gaps you actually survived. Close-call pops and district banners use separate anchor lines on desktop, portrait and landscape phones so they never stack on top of each other.
- **District progression** — the endless street cycles through four districts every **850 m** with a 70 m crossfade: **Harbor Sunset → Neon Market → Wet Pier → Underpass → Harbor Sunset**. Each one owns its fog, sky, sun, hemisphere, fill and neon palette, so the harbor shifts from warm burnt orange to violet neon, cold steel-blue pier to dark sodium-lit underpass. Entering a district fires a "NOW ENTERING" banner with its tagline and updates the district pill under the distance readout.
- **Wet-street juice** — sneaker plants throw puddle splash bursts; the Roar vents shoulder steam from Rompi; rain streaks lengthen, thicken and fall faster as the boost FOV pushes in; and hard landings, fast-fall skids and boost touches fan asphalt sparks and wet mist off the road.
- **English harbor district** — procedural PBR wet asphalt (albedo, normal, roughness) with puddles reflecting a generated environment map, physically based lights, golden-hour sky with drifting clouds, distant cranes, English neon signs (COFFEE, HARBOR, MOTOR, BAKERY, ANCHOR BAR, 24/7, HOTEL), "ROMPILIPOMPOM — DON'T STOP. RUN." billboards, autumn street trees, instanced leaves, steam vents, light rain and drifting dust. The district system recolors the whole lighting and neon rig on the fly.
- **Post-processing chain** — ACES filmic tone mapping, Unreal bloom, SSAO (High/Ultra), depth of field (Ultra) and a custom color grading pass. Low quality skips post-processing entirely.
- **Endless, escalating track** — 12 pre-built 36 m city blocks recycled in a rolling window; the pattern director assembles obstacle combinations and coin routes that grow denser and faster with distance (13.5 → 34 m/s asymptotic ramp).
- **Addictive SoundCraft soundtrack** — the music is a 45-second, 24-bar synthwave/outrun loop at 128 BPM in A minor (`public/assets/audio/music_loop.mp3`), scored in the ArtCraft **SoundCraft** DAW with 11 instrument tracks (pumping sidechained saw bass, four-on-the-floor kick, gated snare, hats, toms, lead hook, arpeggio, pad, stabs, sub and cymbals) through chorus/mod-delay spreaders, EQ, bus compression, saturation and plate reverb. A second SoundCraft layer (`public/assets/audio/music_boost.mp3`) — octave-up lead, chugging gate synth and extra hats — sits sample-locked behind the main loop and fades in the instant the Roar fires, so the track lifts during every boost and drops back for the next run-up. Both loops are decoded into Web Audio buffers and looped seamlessly; menu, dying and game-over states pull a warm low-pass over the track, and the announcer ducks it.
- **Complete audio system** — SoundCraft music loops, harbor ambience, footsteps, jump, land, slide, coin ping, amber bell, lucky chime, roar start/end, crash, game over, new-record fanfare, UI blips and the announcer recording over the top. If the music MP3s ever fail to load, a built-in procedural Web Audio sequencer takes over. Unlocks on the first user gesture; has master / music / effects sliders and a mute button.
- **Desktop + mobile** — keyboard, swipe gestures and optional on-screen touch buttons; portrait and landscape layouts; safe-area support; scroll, pinch and double-tap zoom are blocked only during play.
- **Persistent progress** — best score, lifetime coins, best distance, total runs and all settings are stored in `localStorage`.
- **Four quality presets + Auto** — Auto detects touch devices, GPU class and CPU/memory hints, starts at a sensible preset (Low on phones and software renderers) and watches frame rate live — under Auto it steps down one tier if FPS stays below 40.

---

## Controls

### Desktop

| Action | Keys |
| --- | --- |
| Lane left | `A` / `←` |
| Lane right | `D` / `→` |
| Jump | `W` / `↑` / `Space` |
| Slide | `S` / `↓` |
| Pause / resume | `Esc` or `P` |
| Mute / unmute | `M` |

### Touch

- **Swipe** anywhere on the play field: left / right / up / down.
- Optional on-screen buttons: ◀ ▶ on the left, jump/slide on the right. Enable them in **Settings → On-screen touch buttons** (Auto shows them on touch devices only).
- Tap the pause button in the top-right corner.

On the main menu, drag Rompi with the mouse or a finger to spin his showcase turntable.

On a phone held upright, the first main menu of each page load fades in a one-time "turn your phone sideways" card for three seconds, then fades it out. It is click-through, sits in the top-left corner clear of the SHOP button, and never appears during play, after pausing, or on later menu visits; only refreshing the page brings it back.

---

## Gameplay and scoring

| Rule | Value |
| --- | --- |
| Lanes | 3 (springy, smooth transitions) |
| Base speed | 13.5 m/s, asymptotic ramp to 34 m/s over ~1500 m |
| Distance score | 10 points per meter (×1.35 envelope at full roar) |
| Gold coin | +25 points (×1.5 at full roar) — does not charge the roar |
| Harbor amber | +125 points (5 coin value) — does not charge the roar |
| Lucky star coin | +75 points (3 coin value), +1 roar charge (×1.5 at full roar) |
| Roar | 10 lucky stars → 6.0 s, **1.5× speed**, all-lane magnetic pickup |
| Coin combo | Opens on the 3rd coin in a streak, ends after 2.0 s with no pickup |
| Combo value | Coins 1, lucky stars 3, harbor amber 5 — every pickup adds its value |
| Combo callouts | 15 → **"pompa"** · 30 → **"amonga"** · 60 → **"kongalala"** (higher counts stay in the top tier) |
| Close call | +2 coins (×1.5 at full roar), +1 combo step, spark burst and "CLOSE CALL" pop — real collisions still kill |
| Districts | New district every 850 m (70 m crossfade): Harbor Sunset → Neon Market → Wet Pier → Underpass → repeat |
| Obstacles during roar | No invincibility — a hit is death |
| Obstacles | Barrier (jump), low portal (slide), crate stack, dumpster, van (change lane) |

Difficulty tiers unlock denser obstacle patterns as distance grows; gaps always leave a traversable line. Hitting an obstacle — even mid-roar — triggers the death animation and the game-over card: final score, distance, coins, previous best and a **NEW RECORD** ribbon when you beat it.

Saved keys (prefix `rpp.`): `highscore`, `totalCoins`, `bestDistance`, `runs`, `settings` and `extras` (equipped skin, owned skins, mission progress). **Settings → Reset progress** clears run stats and keeps your settings; the shop's coin bank and skins live in `rpp.extras`.

---

## Tech stack

- [Three.js](https://threejs.org/) 0.188 (WebGL 2)
- [Vite](https://vite.dev/) 8 (Rolldown) — dev server and production build
- Plain ES modules, HTML5, CSS3 (no UI framework)
- Web Audio API — SoundCraft-composed music loops decoded and mixed in Web Audio; effects and ambience synthesized at runtime
- Self-hosted fonts via Fontsource: **Russo One**, **Oswald**, **Inter**
- FigCraft for the Harbor Ember UI design source and mockup renders (`docs/ui/`)
- Python (Pillow, NumPy, SciPy) and Blender 5.x for the offline asset pipeline

There are no runtime dependencies beyond Three.js and the bundled fonts. Everything under `public/` loads through relative URLs (`import.meta.env.BASE_URL` → `./`), so the same build works at a domain root, under `https://<user>.github.io/<repo>/`, or in any subfolder.

---

## Getting started

### Requirements

- **Node.js 20.19+ or 22.12+** (Vite 8 requirement) and npm
- A modern browser with WebGL 2: Chrome, Edge or Firefox on desktop; Safari 15+ on iOS

### Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173/`. The dev server is exposed on LAN (`host: true`); the network URL Vite prints is handy for touch testing on a phone.

### Production build

```bash
npm run build     # emits the static site into dist/
npm run preview   # serves dist/ at http://localhost:4173/
```

`dist/` is a self-contained static bundle: `index.html`, hashed JS/CSS, fonts and the `assets/` folder copied from `public/` (textures, `models/character.glb` + its `draco/` decoder, `audio/rompilipompom.wav`, `audio/combo_pompa.wav`, `audio/combo_amonga.wav`, `audio/combo_kongalala.wav`, `audio/music_loop.mp3`, `audio/music_boost.mp3`).

---

## Deploying to GitHub Pages

The repository already ships `.github/workflows/pages.yml`: on every push to `main` it builds the game and publishes `dist/` to Pages. `vite.config.js` sets `base: './'`, so the build runs unchanged at `https://<user>.github.io/<repo-name>/`.

### Step 1 — push the project to GitHub

```bash
git init
git add -A
git commit -m "ROMPILIPOMPOM first release"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

(With the GitHub CLI: `gh repo create <repo> --public --source=. --push`.)

### Step 2 — enable Pages via GitHub Actions

1. Open the repository on GitHub → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push any commit to `main` (or after the first run exists, go to **Actions → Deploy to GitHub Pages → Run workflow**).
4. Wait for the **Deploy to GitHub Pages** workflow to turn green. The site URL appears in the deployment summary and under **Settings → Pages**.

### Step 3 — verify

Open `https://<user>.github.io/<repo>/`. The loading screen should reach 100% and hand over to the main menu. If the page loads unstyled or `character.glb` fails to load, check that the Pages source is **GitHub Actions** — not "Deploy from a branch", which serves raw sources.

### Alternative — manual deploy with a `gh-pages` branch

If you prefer not to use Actions:

```bash
npm run build
npx gh-pages -d dist -b gh-pages
```

Then under **Settings → Pages** set **Source: Deploy from a branch**, pick the `gh-pages` branch and the `/ (root)` folder, and save. Repeat the two commands to publish updates. (`gh-pages` is fetched on demand by `npx`; it is not a project dependency.)

### Notes

- `dist/` and `node_modules/` are gitignored; CI builds `dist/` from source.
- No environment variables, server code or secret keys are needed.
- The same build works unchanged on a custom domain or a user site (`https://<user>.github.io/`).

---

## Project structure

```text
rompilipompom/
├── index.html                  # App shell: canvas, HUD, loading, menu, pause, settings, game-over DOM
├── vite.config.js              # relative base './', dev/preview hosts, Three.js vendor chunk
├── .github/workflows/pages.yml # GitHub Pages build + deploy workflow
├── docs/                       # README screenshots + FigCraft UI design
│   ├── menu.jpg · shop.jpg · gameplay.jpg · mobile.jpg
│   └── ui/
│       ├── build_design.mjs            # authors the FigCraft document (screens + components)
│       ├── rompilipompom_ui.figcraft   # Harbor Ember design source
│       └── renders/                    # 10 exported mockups (menu, HUD, shop, settings, …)
├── public/
│   ├── favicon.svg
│   └── assets/
│       ├── audio/
│       │   ├── rompilipompom.wav      # signature announcer recording
│       │   ├── combo_pompa.wav        # 15-coin combo callout
│       │   ├── combo_amonga.wav       # 30-coin combo callout
│       │   ├── combo_kongalala.wav    # 60-coin combo callout
│       │   ├── music_loop.mp3         # SoundCraft main loop (45 s, 128 BPM)
│       │   └── music_boost.mp3        # SoundCraft Roar overdrive layer (45 s)
│       ├── draco/                     # Draco decoder (wasm + js wrapper) served for character.glb
│       ├── models/character.glb       # rigged, Draco-compressed shark mascot + 7 animation clips
│       └── textures/*.png             # procedural PBR maps, neon signs, billboard, sprites
├── scripts/                    # offline asset pipeline (never shipped to the browser)
│   ├── gen_textures.py         # world + UI PBR textures, English neon signs (NumPy/Pillow)
│   ├── gen_char_textures.py    # shark, hoodie, denim and sneaker textures -> scripts/src_textures/
│   ├── build_character.py      # Blender headless character + rig + clips -> GLB
│   ├── char/                   # Blender modules: geo_head, geo_body, rig, anim
│   ├── gen_voice.py            # VoiceStudio/OmniVoice announcer + mastering -> WAV
│   ├── gen_combo_voices.py     # combo callouts (pompa / amonga / kongalala) with take gating -> WAV
│   ├── combo_raw/              # cached clean VoiceStudio raw takes used by gen_combo_voices.py
│   └── music/
│       ├── compose_music.py    # authors the two SoundCraft sessions, bounces, folds the loop tail, encodes MP3
│       ├── music_main.scraft   # SoundCraft session: main loop (11 tracks)
│       └── music_boost.scraft  # SoundCraft session: Roar overdrive layer (3 tracks)
└── src/
    ├── main.js                 # bootstrap, asset loading, wiring, state machine, main loop, adaptive quality
    ├── core/
    │   ├── config.js           # tuning constants (roar, lucky stars, amber), quality presets, default settings
    │   ├── utils.js            # math helpers, damping, RNG
    │   ├── storage.js          # localStorage wrapper (progress + settings)
    │   └── input.js            # keyboard, swipe gestures, touch buttons, pause/mute shortcuts
    ├── engine/
    │   ├── renderer.js         # WebGL renderer, resize, color space, shadow setup
    │   ├── post.js             # composer: SSAO, DOF, ACES tone mapping, bloom, color grading
    │   └── audio.js            # Web Audio engine: SoundCraft loop + boost layer, fallback sequencer, ambience, SFX, announcer
    ├── game/
    │   ├── materials.js        # texture loading, shared PBR material library, asset URL helper
    │   ├── build.js            # procedural geometry helpers (extrude, sampling, UVs)
    │   ├── environment.js      # sky, sun/hemisphere/fill lights, fog, rain, dust, mood palettes, boost rain/haze
    │   ├── districts.js        # 850 m district cycle, palettes, 70 m crossfade
    │   ├── showcase.js         # menu turntable pedestal, rings, drag-to-spin orbit
    │   ├── extras.js           # shop panel, skins, coin bank, missions, close-call graze detection
    │   ├── ground.js           # scrolling wet road plane and lane markings
    │   ├── track.js            # 12 recycled city blocks + placement, trees, signs, steam
    │   ├── obstacles.js        # pooled obstacle types (barrier, portal, crates, dumpster, van)
    │   ├── collectibles.js     # instanced pools + magnet for coins, amber and lucky stars
    │   ├── particles.js        # pooled spark/smoke systems, puddle splashes, steam and skid spray
    │   ├── player.js           # character controller, skeletal animation blending, physics, attract pose
    │   ├── boost.js            # roar charge meter, duration, aura/light/rings, 1.5× speed
    │   ├── combo.js            # coin combo chain: 3-coin start, 2 s window, milestone tiers
    │   ├── collisions.js       # AABB sweep / pickup resolution helpers
    │   ├── score.js            # distance, coins, roar multipliers, run summary
    │   ├── director.js         # obstacle pattern library, gaps, difficulty tiers, coin routes, lucky clusters
    │   └── cameraRig.js        # chase camera, lane sway, FOV kick, shake, death orbit
    └── ui/
        ├── styles.css          # Harbor Ember tokens, screens, menus, shop, dialogs, rotate hint, responsive rules
        ├── hud.css             # HUD, district pill/banner, close-call pop, roar meter/banner, touch buttons
        └── ui.js               # DOM controller: screens, stats, settings binding, district + close-call popups
```

---

## Graphics and performance

| Preset | Pixel ratio | Shadows | MSAA | Post chain | Particles / rain | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Low** | 1.0 | off | off | none (direct draw) | 35% / 180 | Oldest phones and low-end laptops |
| **Medium** | 1.25 | 1024² PCF | off | Bloom + ACES + grade | 60% / 520 | Good balance for recent phones |
| **High** | 1.75 | 2048² PCF | 4× | + SSAO | 85% / 900 | Default for desktop GPUs |
| **Ultra** | 2.0 | 4096² PCF | 4× | + SSAO + Depth of Field | 100% / 1300 | Maximum visuals, full DOF |

**Auto** (the default) decides at startup: software renderers → Low; touch devices → Medium only with 6+ CPU cores and 6+ GB RAM, otherwise Low; integrated/mobile GPUs → Medium; discrete GPUs → High. During play in Auto mode, if two consecutive 2.2-second windows average under 40 FPS, quality drops one tier with a notification; it never auto-upgrades mid-run.

Performance techniques used throughout:

- **Instancing and pooling** — coins, ambers and lucky stars are three `InstancedMesh` objects; obstacles, particles, spark/smoke systems and rain streaks are pre-allocated pools with no per-frame allocation; block props (windows, leaf cards, lamps, bollards) are merged or instanced per block.
- **Recycled world** — 12 pre-built 36 m blocks sit in a fixed ring; while running only block offsets move, so nothing is allocated.
- **Culling and quality scaling** — blocks outside the view window are hidden; Low skips post-processing passes entirely; rain/steam/particle counts and anisotropic filtering scale with the preset.
- **Lightweight collisions** — axis-aligned footprints evaluated only against nearby active obstacles and collectibles.
- **Clean memory management** — geometries, materials, textures, renderer and audio nodes have disposal paths; resize targets are reused.
- **Battery-friendly mobile defaults** — capped pixel ratio, reduced effects, automatic pause when the tab is hidden.

---

## Regenerating assets (optional)

Every generated asset is checked into the repository; you only need to run this pipeline when you want to change something. The scripts are deterministic and run offline.

```bash
# PBR textures and English neon signage for the city (Python 3 + numpy + Pillow) -> public/assets/textures/
python scripts/gen_textures.py

# Character source textures (shark skin, hoodie, denim, sneaker leather) -> scripts/src_textures/
python scripts/gen_char_textures.py

# Character model + rig + 7 skeletal clips (Blender 5.x) -> public/assets/models/character.glb
blender --background --python scripts/build_character.py

# Signature announcer (local VoiceStudio / OmniVoice + numpy + scipy) -> public/assets/audio/rompilipompom.wav
python scripts/gen_voice.py

# Combo callouts — pompa, amonga, kongalala (cached raw takes in scripts/combo_raw/) -> public/assets/audio/combo_*.wav
python scripts/gen_combo_voices.py

# Soundtrack: author the two SoundCraft sessions, bounce, fold the reverb tail, encode MP3
python scripts/music/compose_music.py
```

The same commands exist as npm scripts: `npm run assets:textures`, `npm run assets:chartex`, `npm run assets:character`, `npm run assets:voice`, `npm run assets:combo`, `npm run assets:music`, or all of them in sequence with `npm run assets`.

`scripts/music/compose_music.py` drives the ArtCraft SoundCraft CLI (`soundcraft-cli.exe`). It writes two `.scraft` session files — `music_main.scraft` (11 tracks: Lead, Arp, Pad, Bass, Stabs, Sub, Kick, Snare, Hats, Toms, Cymbals) and `music_boost.scraft` (BoostLead, BoostGate, BoostHats) — bouncing each from SoundCraft to a 48 kHz 24-bit WAV (48 s = the 45 s loop plus a 3 s reverb/echo tail). A NumPy/SciPy pass folds that tail back over the head of the loop so the seam is click-free, adds TPDF dither down to 16-bit, and an ffmpeg `libmp3lame` pass encodes `music_loop.mp3` (~160 kbps) and `music_boost.mp3` (~128 kbps). Both `.scraft` files can be opened and adjusted directly in the SoundCraft app. No external samples are used — every note is synthesized by SoundCraft's built-in subtractive and drum synths.

`gen_voice.py` first talks to a local VoiceStudio server (`http://127.0.0.1:3900`, override with `VOICESTUDIO_URL`) and asks for a few takes in a middle-aged, low-pitched male announcer tone with a clear, present midrange; if the server does not answer it falls back to Windows' built-in SAPI voice. The raw take is then trimmed, its low end is reinforced, presence lifted, lightly saturated and compressed, a short room tail is added and the result is written as 44.1 kHz stereo 16-bit WAV. In-game the announcer is ducked forward over the music the moment the roar ignites; to swap in a different call, just replace `public/assets/audio/rompilipompom.wav`.

`gen_combo_voices.py` renders the three combo callouts through the same VoiceStudio pipeline and never touches `rompilipompom.wav`. Because VoiceStudio output is nondeterministic (a fair share of takes come back glitched, squeaky or hissy), the script caches clean raw takes in `scripts/combo_raw/{pompa,amonga,kongalala}.wav` and validates both the raw take and the mastered clip — voicing ratio, pitch range, roughness, spectral centroid, hiss share and duration. Delete a cache file to re-synthesize that voice from VoiceStudio, or pass a name (`python scripts/gen_combo_voices.py amonga`) to rebuild just one. Mastering gives all three the arcade-announcer treatment: a tight two-pulse bounce cut from the word's own opening syllable with a short-room glue so it reads as a quick vocal stammer, then the full word slamming in over a sub impact through a saturated, heavily compressed announcer chain with doubles, slap echoes and a hall tail. `pompa` is a punchy female announcer, `amonga` a bright young male with a presence lift and saturated sheen, and `kongalala` a deep male with chest and growl layers.

---

## Browser support

| Platform | Browsers | Notes |
| --- | --- | --- |
| Windows desktop | Chrome, Edge, Firefox | All quality presets up to Ultra |
| iOS / iPadOS | Safari 15+ | Portrait menu, landscape play recommended; touch buttons optional |
| Android | Chrome, Firefox | Auto quality picks Low/Medium based on hardware |

Audio only starts after the first tap or key press (browser autoplay rules). The game pauses itself when the tab loses visibility.

---

## Contributing and licenses

- Game code, procedural textures, procedural city, character model, animations and sound effects: original work produced in this repository.
- Music: original compositions scored in ArtCraft SoundCraft (`scripts/music/`), rendered from the included `.scraft` sessions; no external samples.
- Announcer voice: synthesized with local OmniVoice (VoiceStudio) and processed offline; the operating system speech voice can be used as a fallback. The combo callouts ("pompa", "amonga", "kongalala") use the same pipeline with a stutter-splice arranger and separate mastering chains; the ROMPILIPOMPOM recording is original to this project.
- [Three.js](https://threejs.org/) — MIT License.
- Fonts via [Fontsource](https://fontsource.org/): Russo One, Oswald, Inter — SIL Open Font License 1.1.
