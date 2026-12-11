# A Little World for You: development notes

A cosy 3D browser world built as a birthday gift for Titman: a village with a
cherry tree, frogs, and four houses (Art Studio, Journal, Memories, Music), each
with a working app. Everything the player makes stays in their own browser.

## Running it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build (static, Vercel-ready)
npm run lint
npx tsc --noEmit   # typecheck
```

Deploying: `npx vercel` (or import the folder in the Vercel dashboard). It needs
your own Vercel login, and no environment variables or server are required.

Add `?debug` to the URL to expose `window.__alwfy` (player/camera/world state,
the store, `enterHouse`/`exitHouse`) for automated testing. It contains no
personal data, but you may want to remove it before sharing the link.

## Making it personal

| What | Where |
| --- | --- |
| Birthday message (heading, paragraphs, sign-off, wish prompt) | `src/config/birthday.ts` |
| Mailbox letters, hidden notes, tree whispers | `src/config/messages.ts` |
| Companion frog name, frog greetings | `src/config/world.ts` |
| Character model swap (GLB) | `src/config/character.ts` |

The letters, hidden notes and extra tree whispers in `messages.ts` are **starting
drafts written during development**, not your words. Rewrite them so they sound
like you. The birthday message is the one from the brief, addressed to Titman.

## Architecture (short)

- `src/world/layout.ts` is the single source of truth for where everything is.
  Visuals, collision and interactions all read from it.
- Per-frame state (player, camera, world clock, rain) lives in mutable singletons
  in `src/world/runtime.ts`, not React state. The Zustand store
  (`src/store/gameStore.ts`) only changes on discrete events: location, open app,
  nearby interactable, toasts.
- Collision is custom 2D (circles, oriented boxes, capsules, ellipses) on the XZ
  plane, with terrain height from `src/world/terrain.ts`. There is no physics
  engine.
- Interiors render at `INTERIOR_ORIGIN` (x = 1000) in the same canvas. They are
  lazy-loaded, and the village stays mounted but hidden so stepping outside is
  instant and returns you to the door you came in by.
- Apps are DOM overlays (`src/components/applications/*`), lazy-loaded by
  `AppHost`. They share `AppWindow`, which handles the unsaved-work guard, Esc
  and the beforeunload warning.
- Storage: `src/lib/database.ts` is a small typed IndexedDB wrapper with change
  events, so the 3D rooms update when you save. `src/lib/storage.ts` handles
  usage, persistence and JSON backups.
- Audio: `src/lib/audio.ts` is a synthesised Web Audio engine (wind, water,
  rain, birds, night frogs and crickets, footsteps, doors, chimes, plucked
  strings, generative background music). `src/lib/musicPlayer.ts` plays the
  user's own songs.

## Status

### Done
- **Foundation:** Next.js 16 + R3F scaffold, stores, input (keyboard, mouse and
  touch orbit, pinch zoom, mobile joystick), interaction registry with prompts,
  third-person camera with wall avoidance, start screen.
- **Environment:**
  - Sculpted terrain with paths, pond, stream and bridge.
  - Four distinct houses.
  - Instanced trees with wind, each grown as real branching wood dressed in
    alpha-cut foliage cards painted on canvas. `cherry.ts` has the sakura
    (five-petalled blossom clusters, banded bark with lenticels), and
    `woodland.ts` has the broadleaf trees (serrated, veined leaf sprigs) and
    spruces (whorled branches, needle sprays). The ground's own colouring is the
    lawn: there are no separate grass blades, which read as flat spikes.
  - Ground detail (`Terrain.tsx`, detail textures in `textures.ts`): the vertex
    colours are multiplied in world space by grass, gravel/earth or flagstone
    detail. The `aSurf` attribute picks which one shows.
  - Water (`Water.tsx`): the pond and stream surfaces carry `aDepth` (water
    depth from the terrain), so they are clear over shallows, darker when deep,
    and fade out at the waterline. Two layers of tileable ripple normals drift
    over each other, and Fresnel mirrors the sky at low angles. Pond colours are
    `PALETTE.water` / `waterDeep`; the koi murk uses `water`.
  - Woodwork (`timber.ts`, `propModels.ts`): fence, benches and bridge are built
    from sawn timbers with grain-aligned UVs on a weathered-wood texture and
    merged into one mesh each. Benches have cast-iron ends; lamp posts are
    turned cast iron with glazed lanterns.
  - Mushrooms (`mushrooms.ts`): fly agarics (the big one at `MUSHROOM_SPOTS[0]`
    is the sleepy frog's bed), penny buns and troops of bonnets.
  - **Flower garden** by the pond (`GARDEN` in `layout.ts`, `Garden.tsx`). It
    has a weathered picket fence, a timber arch with a painted name sign, gravel
    aisles, four raised beds and a bench at the back. Fence and beds are
    colliders, so she walks the aisles. The beds are planted as island beds:
    daisies at the edge, then tulips, cosmos, and spires in the middle, each bed
    in its own colour scheme. The four flower species are modelled in
    `flowerGeometry.ts`; `aTint` keeps leaves green while the petals take the
    instance colour. There are also small beds by each house door; there are no
    scattered wild flowers.
  - Koi in the pond (`koiModel.ts`, `Koi.tsx`): lofted bodies with painted
    scales for seven varieties, a swimming wave and fins in the shader,
    burst-and-glide steering, and water murk with depth. They gather when she
    stands at the shore.
  - Rocks (`rocks.ts`): fractured, weathered icospheres with mottled mineral
    colour, crevices, lichen and moss, plus pebble drifts.
  - Central cherry tree with lanterns, benches, lamps and mailbox.
  - Falling petals, clouds, fireflies and rain.
  - Sky and lighting driven by time of day.
- **Character:** procedural rigged stand-in with blended poses (idle, walk, run,
  interact, sit, write, guitar, paint, crouch), hair sway, blinking and held
  props. She is styled from photos of the recipient:
  - an oxblood leather moto jacket over a black top, with a plaid layer at the neckline
  - sunglasses hooked on the top
  - blue flared jeans and dark sneakers
  - a black chain-strap crossbody bag
  - dark, softly wavy hair to the shoulder blades, with a side part

  `face.ts` holds the sculpted head, the painted skin texture and the eyes with
  lids. `hair.ts` holds the textured strand cards; their sway runs in the
  shader. Below the head the cards drape over a simple model of her neck,
  shoulders and back (`backZ`/`frontZ`), so the lengths lie on her back and the
  face-framing pieces rest on her collarbone. `jeans.ts` builds the jeans as
  one skinned surface from waist to hem (hips, thighs and shins), so there's no
  seam at the hips or knees, with topstitched pockets and fly. The hand pose and
  finger geometry live in `buildRig.ts`/`poses.ts`.
- **Plants make way:** flowers bend away from her as she walks
  through them (`applyWind(..., pushRadius)` in `wind.ts`), and no flowers grow
  on the bench or cake-table footprints.
- **Frogs:** 13 frogs (lily pads, flower crown, sleeping on a mushroom, mailbox,
  party hat by the cake, wanderers). They hop, croak, blink and greet you. Ghonokanti,
  the companion frog, follows you everywhere, including indoors.
- **Interiors:**
  - Fade transitions, room title card, "Step outside" button and door
    interaction.
  - Each room has its own collision, and wall-mounted pieces hide with their
    wall in dollhouse view.
  - Art Studio: easel, desk, gallery wall of your paintings, secret canvas.
  - Journal: writing desk, bookcases, reading chair.
  - Memories: cork board of polaroids, pinned photos in frames.
  - Music: guitar, ukulele, record player that spins while your music plays,
    hidden note.
- **Apps:**
  - Painting: brush with smoothing and pen pressure, palette, colour picker,
    size, eraser, undo/redo, clear, new, save to gallery, PNG download,
    keyboard shortcuts, unsaved-work guard.
  - Gallery: grid and lightbox, rename, download, delete, "keep painting".
  - Journal: autosave, browse by month, search, date editing, focus mode,
    export (.txt/.md/.json), privacy note.
  - Memories:
    - Upload with validation, resize and thumbnails (HEIC handled where the
      browser supports it).
    - Captions, dates, albums, arranging, lightbox, download, delete, pin to
      wall.
  - Music:
    - Songs from files (ID3 title, artist and cover art read), direct audio
      links, or YouTube / YouTube Music song and playlist links
      (`src/lib/youtube.ts`). Playlist ordering and editing.
    - YouTube songs play in YouTube's official embedded player
      (youtube-nocookie.com), which YouTube requires to stay visible.
      `YouTubeDock` keeps that one iframe on screen: over the cover spot
      (`data-yt-anchor`) while the Music app is open, otherwise as a small
      corner card with play/pause and stop. Titles fill in from YouTube on
      first play.
    - Shuffle and repeat, volume, seek, visualiser, lock-screen controls
      (play/pause, next/previous, stop, seek, progress).
    - Keeps playing until the tab or browser is closed, including in a
      background tab or with the phone locked. Song files and links play
      through one plain `<audio>` element, never the world's Web Audio graph,
      because phones pause Web Audio in the background. The visualiser listens
      in via `captureStream()` where available. The world's own sounds pause
      while the tab is hidden.
    - YouTube songs that won't load (private playlists, Liked music, automatic
      Mix playlists) are detected: YouTube silently ignores them, so the player
      checks it really switched within 10 s and otherwise stops and explains.
    - Preferences persisted; background music ducks while your songs play.
  - Instrument: guitar and ukulele with strum-by-drag, chords and keys.
  - Settings: volumes and mute, time of day, weather, graphics, camera, storage
    usage, "keep my things", backup and restore, plain-language privacy.
  - Letters: mailbox letters delivered one at a time (the flag is up while
    unread), hidden notes.
- **Polish:**
  - Day/night cycle (about 24 minutes) or fixed time; occasional rain showers.
  - Sittable benches.
  - Tree whispers, including on their own while you sit under the tree.
  - Birthday cake: wish, blow out the candle, petals and confetti, message.
    The candle relights later.
  - Note hidden behind a tree near the north-east edge.

### Pending
- Unit tests (Vitest) for collision, terrain, the database wrapper and painting
  history. They were deferred to a dedicated pass.
- Testing on real phones (iPhone Safari, Android Chrome). Mobile layouts have
  only been checked in a desktop browser at phone size.
- Performance profiling on a low-end phone (shadow and flower budgets may need
  tuning).
- Optional: a sculpted character GLB (see below) and recorded ambience.

## Assets that would make it better (optional)

Everything is currently made in code, so nothing is missing for it to work.

- **Character GLB:**
  - Facing +Z, feet at y = 0, about 1.72 m tall.
  - Draco or Meshopt compressed, textures 2K or smaller.
  - Clips named `Idle`, `Walk`, `Run`, `Interact`, `Sit`, `Paint`, `Write`,
    `Guitar`, `Crouch`, or edit the map in `src/config/character.ts`.
  - Put it at `public/models/character.glb` and set `glbUrl`.
  - Bone or socket names for held props (brush, pen, guitar) would need wiring
    in `GLBCharacter.tsx`.
- **Ambient recordings (CC0):** wind, birdsong, stream and rain loops could
  replace the synthesised layers in `src/lib/audio.ts` if you want more realism.

## Known issues and limitations

- The character is a **procedural stand-in** built entirely in code. She is
  styled after the recipient's photos and made as pretty and lifelike as this
  approach allows, but she is not a likeness and not a sculpted, skinned model.
  For a real likeness, commission or make a GLB (see "Character GLB" above).
  Hair is made of alpha-tested cards, so up very close the strand texture and
  card edges are visible.
- Ambient sounds are **synthesised**, so birds and water are impressionistic,
  not recordings.
- Music links must be **YouTube / YouTube Music** links or point **directly at
  an audio file**. Spotify, Apple Music and other streaming links can't be
  played (API and terms restrictions). Some YouTube music videos are blocked
  from embedding by their owners; the player says so. Linked and YouTube songs
  can't feed the visualiser because of cross-origin rules, so it shows a gentle
  stand-in animation for them. Safari and Firefox lack `captureStream()`, so
  uploaded songs get the stand-in there too. There is no YouTube account
  sign-in: songs are added by pasting share links.
- **YouTube in the background on phones:** YouTube's player usually pauses
  when the phone locks or you switch apps (background play is a YouTube Premium
  feature), and a website can't override that. Uploaded songs and audio links
  keep playing. In a desktop background tab, YouTube generally keeps playing
  (not yet verified here).
- **Storage can be cleared by the browser.** iOS Safari in particular may evict
  site data under storage pressure or after long inactivity. The Settings
  screen offers "keep my things" (persistent storage) and backups. Backups
  embed files as base64, so including songs can make them large; songs are
  off by default.
- HEIC photos only open in browsers that can decode them (Safari). Elsewhere a
  friendly message suggests JPG.
- `howler` is installed (it was in the requested stack) but not used. The music
  player uses `HTMLAudioElement` plus Web Audio, which supports the visualiser
  and keeps one audio context. It can be removed with `npm uninstall howler
  @types/howler`.
- ESLint: `react-hooks/immutability` is turned off only for the 3D folders,
  because R3F mutates three.js objects in `useFrame` by design.
  `@next/next/no-img-element` is turned off for the apps folder, because they
  show local `blob:` images, which `next/image` can't optimise.
- Automated checks so far: typecheck, lint, production build, and headless
  Chrome runs (software WebGL) covering the start flow, movement, collision,
  interiors and every app. They have not been run on real devices yet.
