# MorphLab website

Immersive 3D marketing site for MorphLab ("morph") Revit MEP plugins, plus a full-screen kiosk mode for the exhibition stand.

- Project brief: [CLAUDE.md](CLAUDE.md)
- Build phases: [PROMPTS.md](PROMPTS.md)
- Original prototype: [reference/prototype.html](reference/prototype.html)

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint
```

Stack: Next.js 16, React 19, three.js / React Three Fiber / drei, GSAP, Lenis, zustand, Tailwind CSS v4.

### Night lighting map

The stage's reflections and ambient light come from a pre-baked environment map, `public/env/night-pmrem.png`, so no
visitor's GPU has to build it on load. Its light panels (sky bands, moon, city glow) live in
[scripts/bake-env/index.html](scripts/bake-env/index.html). After changing them, rebake:

```bash
npm run bake:env   # open the printed URL in Chrome: the page renders the map and saves the PNG
```

## Exhibition kiosk (`/kiosk`, `/kiosk/hospital`)

Two full-screen kiosks for the touch screen / TV on the stand, built into the same offline export:

| Kiosk | URL | Attract loop |
|---|---|---|
| MorphLab building | `/kiosk/` | building, Level 1, each plugin |
| Hospital explorer | `/kiosk/hospital/` | the hospital's guided tour (night, arrivals, helipad, patient journey, theatres, ICU, floors, MEP, day) |

Both behave the same way:

- Opens straight into an **attract loop**: an auto tour under a "Touch to explore" prompt.
- The first touch only wakes it. The visitor then explores freely; after **60 s without input** it resets to the whole building and goes back to the attract loop (any open demo video closes).
- No site sections and no Exit button. The cursor is hidden, touch targets are at least 56 px, and page zoom and the context menu are blocked. The screen is kept awake.
- If the GPU context is lost, the page reloads itself. After 6 hours it also reloads once, during the attract loop, so it starts fresh.

### 1. Build the offline export (on any machine with internet)

```bash
npm install
npm run build:kiosk      # static export into out/
```

Fonts are downloaded and bundled at build time, so the result needs **no internet** at the stand. Copy the whole project folder to the stand PC, or at least `out/`, `scripts/` and `package.json`.

> `build:kiosk` and `build` share `.next/`. Run `npm run build` again before deploying the public site.

### 2. Run it on the stand PC (offline)

You need [Node.js](https://nodejs.org) 20+ installed. No `npm install` is needed to serve.

**Windows (one click):** double-click `scripts\start-kiosk.bat` (MorphLab building) or `scripts\start-kiosk-hospital.bat` (hospital explorer). It:

1. starts the local server (minimised window), and
2. opens Chrome, or Edge if Chrome is missing, in kiosk mode at `http://127.0.0.1:4173/kiosk/` (or `/kiosk/hospital/`).

Close the kiosk with **Alt+F4**, then close the server window.

**Manually / macOS / Linux:**

```bash
npm run kiosk:serve      # http://127.0.0.1:4173/kiosk/  (PORT=8080 to change)
```

Then launch Chrome in kiosk mode:

```bash
# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk http://127.0.0.1:4173/kiosk/ --user-data-dir=%LOCALAPPDATA%\MorphLabKiosk --no-first-run --noerrdialogs --disable-session-crashed-bubble --disable-pinch --overscroll-history-navigation=0
# macOS
open -na "Google Chrome" --args --kiosk http://127.0.0.1:4173/kiosk/ --user-data-dir=/tmp/morphlab-kiosk --no-first-run --noerrdialogs --disable-pinch
```

No Node on the stand PC? Any static server that serves `out/` works, for example `python -m http.server 4173 --directory out`. Opening `out/kiosk/index.html` directly from disk (`file://`) does **not** work, because the pages load their scripts from `/_next/...`.

### 3. Stand PC checklist

- **Start with Windows:** press Win+R, type `shell:startup`, and put a shortcut to `scripts\start-kiosk.bat` (or `start-kiosk-hospital.bat`) there.
- **Power and screen:** set Windows "Screen" and "Sleep" to **Never**, and turn off notifications (Focus assist).
- **GPU:** keep Chrome's "Use graphics acceleration when available" on. If the screen shows "This screen cannot show the 3D building" (or the hospital's "This device cannot show the 3D model" over a still image), WebGL is off. On a laptop with two GPUs, set Chrome to "High performance" in Windows Settings > System > Display > Graphics: the hospital holds 60 fps at 1920×1080 on an RTX 3050 laptop GPU, but drops to about 40 fps in the MEP x-ray on Intel UHD integrated graphics.
- **Display:** use a landscape TV (1920×1080 or 4K) or a portrait touch screen; both are supported. Set Windows scaling so the kiosk text is readable from a step back.
- **Test run:** leave it running for an hour before the show and check that the attract loop keeps cycling.
