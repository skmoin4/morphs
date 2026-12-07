# CLAUDE.md: MorphLab Website

This file is the project brief. Read it fully at the start of every session before writing code.

---

## 1. What we are building

A premium, award-level marketing website for **MorphLab (brand name "morph")**, a company that makes **Revit MEP automation plugins**. The site must feel like a top Awwwards / FWA 3D site, not a template. It will also run on a big touchscreen or TV at MorphLab's **exhibition stand**.

The core idea: **the website is a building.** Visitors see a 3D office building, click or scroll into it, the floors lift apart, and inside the ceiling they watch each MorphLab plugin place MEP elements by itself (sprinklers, hangers, wiring, tags). The brand name "morph" is shown literally: things morph and assemble in front of the user.

---

## 2. What the client asked for (original brief)

The client sent this voice-note style message (Hinglish):

> "Apne ko website develop karni hai. Abhi jo ek site dekhi hai, usme click karte hi automatically aage chalta hai. For example, ghar pe click karo to aage aata hai. Is tarike se apna... usko kuch naam se bolte hain. To woh ek baar check kar lo na. Morph ko thoda develop karna hai, apna exhibition bhi hai na, uske hisaab se. To try karke batao na mujhe."

**Meaning:**
- They saw a website where **clicking an object (e.g. a house) automatically moves the camera forward** into the next view. They want the same type of site (interactive / immersive 3D website, click-to-zoom camera transitions, scrollytelling).
- It is for **Morph (MorphLab)**, and it must be ready for their **exhibition**.
- They want us to match that reference **and do better**.

**Facts we already have:**
- Logo: `public/brand/morph-logo.png` (blue "morph" wordmark; the "o" contains a grey grid of squares like a building facade). Ask client for the **SVG** version.
- Brand colours from logo: Morph Blue `#006898`, Logo Grey `#484848`.
- Exhibition date: **not decided yet** (we have time to do quality work).
- Client's reference site link: **not received yet** (ask for it).

**Still needed from client (keep as clearly marked placeholders until received):**
- Logo SVG
- Final text for each plugin + demo videos / screen recordings from Revit
- Contact email, phone, office address
- Exhibition date, venue, stand number
- Reference site link
- Hosting / domain details

Never invent testimonials, client logos, awards, or numbers (like "saves 80% time"). Use placeholders until real data arrives.

---

## 3. The products (content)

MorphLab plugins, all for **Revit 2023 to 2026**, installed with one installer:

| Plugin | Accent | What it does (sample copy, client will confirm) |
|---|---|---|
| **Sprinkler Designer** | Red | Lays out sprinkler heads and branch lines from spacing rules, routes to the main; built-in K80 / K160 / K240 families; pipe tags and quantities |
| **MEP Hangers** | Steel | Places trapeze / rod / clevis hangers along ducts, pipes, cable trays at correct spacing; splits runs for fabrication; custom hanger families with "Morph" naming |
| **Electrical Automation** | Amber | Powers and numbers circuits; "Smart Loop" auto-wiring (select lights → pick phase → run); R / Y / B phase colour tags on every wire; cable tray tags and hanger dimensions |
| **Smart Annotation** | Cyan | Auto-tags MEP elements in clean label rails with no overlaps, ISO 19650 tagging rules, BOD/BOP elevation callouts, quality-check report, AI chat copilot |

---

## 4. Design direction

### Mood
"Midnight blueprint." Dark, cinematic, glowing, precise. Think: an architectural BIM model at night, lit from inside, on a glowing blueprint grid. Premium engineering brand, not a gaming site. Generous whitespace, big confident type, slow elegant motion.

### Colour system (use CSS variables / Tailwind theme tokens)
```
--ink-950:   #04090D   (page background, deepest)
--ink-900:   #071219   (hero / sections)
--ink-800:   #0C1C26   (cards on dark)
--ink-700:   #14293A   (borders on dark)
--morph-600: #006898   (brand primary, from logo)
--morph-400: #1BA3E0   (brighter brand for glows and links)
--cyan-300:  #6FE3FF   (highlight glow, Smart Annotation)
--amber-400: #FFB547   (warm interior lights, Electrical)
--red-500:   #FF4D4D   (Sprinkler)
--steel-300: #9FB3C1   (Hangers)
--paper-50:  #F5F8FA   (light sections)
--white:     #FFFFFF
--grey-600:  #484848   (logo grey)
```
- Dark sections dominate. Use one or two light sections (`--paper-50`) for rhythm (e.g. "How it works", "Contact").
- Gradients: aurora blend `#006898 → #1BA3E0 → #6FE3FF` for headline highlights, glows, CTA hover. Warm `#FFB547` only for lights inside the building.
- Glass cards: `background: rgba(12,28,38,.6)`, `backdrop-filter: blur(16px)`, 1px border `rgba(255,255,255,.08)`, subtle inner glow on hover in the plugin's accent colour.
- Subtle film grain / noise overlay on dark sections (very low opacity) for a premium texture.

### Typography (via `next/font/google`)
- Display / headings: **Sora** (600–700). Hero headline 72–96px desktop, tight line-height (1.0–1.05).
- Body / UI: **Inter** (400–500), 16–18px.
- Numbers / technical labels (tags like "BOD +3225"): **JetBrains Mono**, small.

### Motion principles
- Every motion has a purpose: reveal, guide, or explain the product.
- Easing: `power3.inOut` / `expo.out`. Durations 0.6–1.6s. Nothing bouncy except small "pop" of placed elements.
- Text reveals with GSAP **SplitText** (lines/words sliding up with mask).
- Smooth scroll with **Lenis**, synced to GSAP ScrollTrigger.
- Respect `prefers-reduced-motion`: disable scroll-scrub and heavy 3D motion, show static renders instead.

### Micro-interactions
- Custom cursor (small dot + ring) that grows over clickable 3D objects and buttons; hidden on touch devices.
- Magnetic primary buttons.
- Hover on plugin cards tilts slightly (3D tilt) with accent glow.
- Nav: transparent on hero, glass after scroll; active section indicator.

---

## 5. Site structure and the 3D moments

### Page: `/` (main site)

1. **Preloader / Intro: "Logo Morph"**
   - Show the morph logo. The grey square grid inside the "o" lifts off the logo, the squares fly out in 3D and **assemble into the building** (instanced cubes → building floors). Then the hero appears.
   - Progress shows real asset loading (drei `useProgress`).

2. **Hero: Night building on blueprint grid**
   - 3D office building (4 floors), glass facade with mullion grid (matches logo grid), floors lit from inside with random warm/dim window bays, glowing Morph Blue roof band, blueprint grid ground fading into fog, low-poly trees.
   - Slow auto-rotate + mouse parallax.
   - Left: headline, sub, CTAs ("Step inside the building", "View plugins"), meta row ("4 plugins · Revit 2023–2026 · ISO 19650 tagging").
   - Clicking the building or CTA enters **Explore mode** (below).

3. **Scroll story: "Inside the building" (pinned, scroll-scrubbed)**
   - On scroll, the hero camera dives toward the building; the building becomes an **exploded axonometric view** (floors separate vertically), then focuses on Level 1 above the ceiling.
   - This is the signature moment. Scrub with ScrollTrigger (pin ~300–400vh).

4. **Plugin chapters (one pinned chapter per plugin, scroll-scrubbed)**
   - Same Level 1 ceiling scene, camera moves per chapter, and scroll progress drives the build animation:
     - **Sprinkler:** red main pipe grows, branch lines grow, 35 heads pop in a grid one by one.
     - **Hangers:** rods drop from the slab and trapeze bars snap under ducts, pipes, tray.
     - **Electrical:** cable tray extends, light fixtures switch on (bloom), R/Y/B wires draw themselves with glow.
     - **Smart Annotation:** tags pop in with leader lines in clean rails (HTML labels via drei `<Html>`).
   - Side glass panel per chapter: name, description, bullets, "Watch demo" (video modal), progress dots.

5. **How it works** (light section): Install once → Set your rules → Run and check. Small isometric 3D/illustrated icons.

6. **Why MorphLab** (dark, brand-blue glow): Revit 2023–2026 · Standards first (ISO 19650) · Your families, your naming · AI copilot. Optional slowly rotating wireframe model in background.

7. **Exhibition**: "See MorphLab live at the exhibition", date/venue/stand placeholders, "Book a demo slot" CTA.

8. **Contact**: demo request form (name, company, email, phone, plugins of interest as chips, message). For now submit to a placeholder handler; later connect (Resend / Formspree / API route).

9. **Footer**.

### Explore mode (full-screen interactive, also used by the kiosk)
Port of the working prototype (`reference/prototype.html`):
- States: `exterior → floor → system`.
- Exterior: click building → upper floors fade and lift away, work light turns on, camera flies to Level 1.
- Floor: four 3D hotspots (pulsing buttons) + HUD buttons for each plugin.
- System: camera flies to that system, build animation plays, glass side panel opens (bottom sheet on mobile), Replay / Next plugin, breadcrumbs, Esc goes back.
- Camera view offset shifts the scene so content is never hidden behind the panel.
- **Auto tour** button: cycles all plugins, loops; any touch stops it.
- **Idle reset**: after 60s without input, return to exterior.

### Page: `/kiosk` (exhibition mode)
- Full-screen Explore mode only, no site sections, big touch targets (min 56px), cursor hidden.
- **Attract loop** when idle (auto tour + "Touch to explore" prompt).
- Must work **offline**: build with static export and run from local files / local server on the stand PC.

---

## 6. Tech stack

- **Next.js 16** (App Router, TypeScript, Turbopack default). Pin the exact version that `create-next-app@latest` installs.
- **React 19**
- **three** + **@react-three/fiber v9** (v9 is the React 19 line) + **@react-three/drei v10** + **@react-three/postprocessing** (Bloom, Vignette, Noise)
- **gsap** (all plugins are free now: ScrollTrigger, SplitText, Flip, etc.) + **@gsap/react** (`useGSAP` hook)
- **lenis** (smooth scroll), synced with ScrollTrigger
- **zustand** (global 3D/app state: explore state, current plugin, tour)
- **Tailwind CSS v4** for layout/UI
- **leva** (dev only) for tuning camera positions and lights
- Deployment: Vercel for the public site; `output: 'export'` build for the kiosk.

### Important integration rules
- Three.js only runs in the browser: every 3D component file starts with `"use client"`.
- Load the main Canvas with `next/dynamic` and `{ ssr: false }` **from inside a client component** (not allowed in Server Components).
- Use **ONE persistent `<Canvas>`** fixed behind the page (in the root layout or a client wrapper). Render section scenes into it with drei **`<View>`** / tunnelling. Never create a new WebGL context per section, and never remount the Canvas on route change.
- Register GSAP plugins once at module level (`gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP)`), not inside re-rendering components.
- Never drive per-frame animation through React state. Use `useFrame`, refs, and GSAP tweens on object properties.

---

## 7. Performance budget (non-negotiable)

- 60 fps on a mid-range laptop; 30+ fps on a mid-range phone.
- Total 3D assets < 8 MB (Draco / Meshopt compressed GLB, KTX2 or WebP textures).
- Use `InstancedMesh` (drei `<Instances>`) for repeated items: mullions, sprinkler heads, hangers, light fixtures.
- Bake shadows / AO where possible; only one real-time shadow-casting light.
- drei `<PerformanceMonitor>` + `<AdaptiveDpr>`: drop DPR, bloom and shadows on weak devices.
- Mobile (< 768px): lighter scene (no postprocessing, fewer trees, lower DPR), scroll story simplified.
- Pause rendering when the canvas is off-screen (`frameloop="demand"` or visibility checks).
- Lighthouse targets: Performance ≥ 85 desktop, Accessibility ≥ 95, SEO ≥ 95.
- First text visible before 3D finishes loading (hero copy must not wait for WebGL).
- Fallback: if WebGL is unavailable, show a static rendered image of the building and keep the site fully usable.

---

## 8. Accessibility and SEO

- All interactive 3D hotspots also exist as normal HTML buttons (HUD) for keyboard and screen readers.
- Visible focus states, 44px+ touch targets, contrast AA minimum.
- Semantic HTML, one `h1`, proper headings.
- Metadata via Next.js `metadata` API, Open Graph image (rendered still of the building), `sitemap.ts`, `robots.ts`.

---

## 9. Folder structure

```
app/
  layout.tsx            fonts, Lenis provider, persistent Canvas wrapper, nav
  page.tsx              main site sections
  kiosk/page.tsx        exhibition full-screen explorer
components/
  ui/                   Button, MagneticButton, GlassCard, Cursor, Nav, Footer, VideoModal
  sections/             Hero, ScrollStory, PluginChapter, HowItWorks, Why, Exhibition, Contact
  three/
    CanvasRoot.tsx      single Canvas + Views + postprocessing + PerformanceMonitor
    scene/              Building, Floor, Ceiling, Ground, Trees, Lights, Environment
    mep/                Ducts, Sprinkler, Hangers, Electrical, Annotation (each exposes a progress 0..1 build)
    intro/LogoMorph.tsx
    explore/            ExploreController, Hotspots, CameraRig, HUD, SidePanel
lib/
  content.ts            ALL text and plugin data (single source of truth, placeholders marked)
  store.ts              zustand store
  camera.ts             camera presets per state/plugin
  gsap.ts               plugin registration
public/
  brand/                morph-logo.png (later .svg)
  models/               GLB files (if any)
  videos/               plugin demos (later)
reference/
  prototype.html        working single-file prototype; port its scene logic and coordinates
```

---

## 10. Scene reference (from the working prototype)

Units are metres. Use these numbers as the starting point.
- Building: footprint 24 × 16, 4 floors, floor height 4, target floor = Level 1 (index 1).
- Facade: glass panels, vertical mullions every 2 m, white spandrel band at each floor, interior "light box" with an emissive map of 11 random window bays per floor.
- Level 1 local heights: ceiling at 2.9, slab above at 4.0, services between.
- Ducts: main 1000×450 along X at z = −1.5, y = 3.45; three 500×350 branches at x = −7.5, 0, 7.5 towards z = −7 with diffusers at z = −6.8.
- Sprinkler: main Ø (radius 0.07) along X at z = 1.5, y = 3.75; 7 branches at x = −9…9 step 3, z −6…7; heads at z = −5.5, −2.5, 0.5, 3.5, 6.5 (35 heads).
- Electrical: cable tray 450×100 along X at z = 5, y = 3.35; fixtures 0.6×1.2 at x = −10.5, −4.5, 1.5, 7.5 and z = 4.5, 1.5, −4.5; wires run at y = 3.05 under the duct, phases R, Y, B, R per column.
- Hangers: duct trapezes at x = −9, −6.5, −4, −1.5, 1, 3.5, 6, 8.5; pipe clevis at x = ±1.5, ±4.5, ±7.5; tray trapezes at x = −9…9 step 3.
- Camera presets: exterior pos (31, 21, 35) → target (0, 7, 0); floor (18, 23, 22) → (0, 6.9, 0.5); sprinkler (7, 16, 15) → (−1.5, 7.2, 1.5); hangers (−1.2, 9.8, 4.8) → (−5.5, 7.4, −1); electrical (10.5, 14, 15) → (1.5, 7, 3); annotation (2, 22, 17) → (0, 6.8, 0). Multiply the offset by 1.5–2.6 on portrait screens.

The prototype is intentionally simple. The real site must look far more polished: better materials (MeshPhysicalMaterial glass with environment reflections), postprocessing bloom, soft shadows, real lighting design, depth of field in chapters, smoother transitions.

---

## 11. Working rules for Claude Code

- Build in **phases** (see PROMPTS.md). Finish and verify one phase before the next.
- After each phase: run `npm run build` and `npm run lint`, fix all errors, and summarise what changed.
- Keep all copy in `lib/content.ts`. Mark placeholders with `// TODO(client):`.
- Small, focused components. TypeScript strict. No `any` unless unavoidable (comment why).
- Do not add libraries beyond Section 6 without asking.
- Do not invent business claims, numbers, client names or testimonials.
- Test on desktop (1440×900), laptop (1280×720), tablet and phone (390×844) widths.
- Check `prefers-reduced-motion` and WebGL-off fallback before calling a phase done.
- When unsure about a library API, check its current docs for the installed version instead of guessing.
- Next.js 16.5 ships its own docs in `node_modules/next/dist/docs/` (see AGENTS.md). Read them before using a Next.js API.
- `cacheComponents` is intentionally OFF in `next.config.ts`: static export (kiosk) does not support it.

## 12. Definition of done (v1)

- All sections built and responsive, intro + hero + scroll story + 4 plugin chapters working smoothly.
- Explore mode and `/kiosk` with auto tour, idle reset and offline static export.
- Performance budget met; WebGL fallback works; reduced-motion respected.
- All placeholders listed in a `CLIENT-TODO.md` so the client knows what to send.
