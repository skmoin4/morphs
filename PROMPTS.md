# PROMPTS.md: step-by-step prompts for Claude Code

How to use:
1. Unzip `morphlab-site-starter.zip`. You get a folder `morphlab-site` that already has `CLAUDE.md`, `PROMPTS.md`, `reference/prototype.html` and `public/brand/morph-logo.png`.
2. Open the folder in a terminal and start Claude Code (`claude`).
3. Paste ONE prompt at a time. Wait until it finishes, check the result in the browser (`npm run dev` → http://localhost:3000), then paste the next one.
4. If something looks wrong, tell Claude Code exactly what you see (screenshot if possible) before moving on.

---

## Phase 0: Setup

```
Read CLAUDE.md completely. Then set up the project in this folder.
The folder already contains CLAUDE.md, PROMPTS.md, reference/ and public/brand/. create-next-app refuses non-empty folders, so scaffold into a temporary subfolder, move everything up into this folder, keep my existing files, and delete the temp folder.
- create-next-app@latest with TypeScript, App Router, Tailwind, ESLint, src dir NO, import alias @/*
- install: three @react-three/fiber @react-three/drei @react-three/postprocessing gsap @gsap/react lenis zustand, and leva + @types/three as dev deps
- set up the colour tokens and fonts (Sora, Inter, JetBrains Mono via next/font) from CLAUDE.md section 4
- create the folder structure from section 9 with empty placeholder components
- create lib/content.ts with all plugin data from section 3 (mark placeholders with TODO(client))
- create lib/gsap.ts that registers ScrollTrigger, SplitText and useGSAP once
Run npm run build and lint, fix errors, and tell me what you created.
```

## Phase 1: Layout, smooth scroll, persistent canvas

```
Build the global layout:
- Lenis smooth scroll provider synced with GSAP ScrollTrigger
- ONE persistent fixed <Canvas> (CanvasRoot) loaded with next/dynamic ssr:false from a client component, using drei <View> so sections can render 3D into it
- PerformanceMonitor + AdaptiveDpr, postprocessing (Bloom, Vignette, subtle Noise) disabled on mobile
- Nav (transparent on hero, glass after scroll), Footer, custom cursor (desktop only), magnetic button component
- Film grain overlay on dark sections
Keep it empty of 3D content for now except a test cube in a View. Verify scrolling is smooth and there is only one WebGL context.
```

## Phase 2: Hero scene (the building)

```
Build the hero 3D scene using the coordinates in CLAUDE.md section 10 and reference/prototype.html:
- night "midnight blueprint" look: blueprint grid ground fading into fog, environment reflections, moon light + blue rim light, one shadow-casting light
- 4-floor building with instanced mullions, MeshPhysicalMaterial glass, white spandrels, interior light boxes with random warm/dim window bays (emissive map), glowing Morph Blue roof band (bloom)
- low-poly trees, slow auto-rotate, mouse parallax
- hero copy on the left (SplitText reveal), CTAs, meta row; building framed to the right on desktop and above the text on mobile
Make it look premium, not blocky. Show me screenshots-worth of detail: materials, lighting, bloom tuned so nothing blows out to white.
```

## Phase 3: Logo morph intro

```
Build the intro (components/three/intro/LogoMorph.tsx):
- show the morph logo, then the grey square grid inside the "o" lifts off and its squares fly out in 3D as instanced cubes and assemble into the building floors, then hand over to the hero
- real loading progress with drei useProgress
- skip button, and skip automatically for returning visitors (sessionStorage) and for prefers-reduced-motion
It must take under 4 seconds total.
```

## Phase 4: MEP systems with progress-driven builds

```
Build the Level 1 services in components/three/mep/ using the exact coordinates from CLAUDE.md section 10:
Ducts (always visible), Sprinkler, Hangers, Electrical, Annotation.
Each system component takes a `progress` prop (0..1) and maps it to its build animation:
- Sprinkler: main grows, branches grow staggered, 35 heads pop in order
- Hangers: rods drop from the slab, bars snap in (only for systems already built)
- Electrical: tray extends, fixtures switch on with bloom, R/Y/B wires draw themselves with emissive glow
- Annotation: tags (drei Html, JetBrains Mono) pop in with leader lines in clean rails
Use instancing for heads, hangers and fixtures. Add a dev-only leva panel to scrub each progress value so I can test.
```

## Phase 5: Scroll story + plugin chapters

```
Build the scroll-driven story on the home page:
- ScrollStory: pinned section where scroll moves the camera from the hero view into the building, separates the floors into an exploded axonometric view, then settles on Level 1 above the ceiling
- four PluginChapter sections (pinned, scrubbed): each moves the camera to that system's preset and drives its progress 0→1 from scroll; side glass panel with name, description, bullets, accent colour, progress dots and a "Watch demo" button (video modal with placeholder)
- smooth hand-off between chapters, no jumps when scrolling back up
- mobile: shorter pins and simpler camera moves; reduced-motion: no scrub, show completed states
```

## Phase 6: Explore mode

```
Port the interactive explorer from reference/prototype.html into components/three/explore/ with zustand state:
- states exterior → floor → system; click building (or CTA "Step inside the building") enters full-screen explore mode
- upper floors fade and lift away, work light fades in, camera flies (GSAP) to presets
- 3D hotspots + matching HTML HUD buttons, glass side panel (bottom sheet on mobile), breadcrumbs, Replay, Next plugin, Esc/back, Exit 3D
- camera view offset so the scene is never hidden behind the panel
- Auto tour (loops, any input stops it) and 60s idle reset
- plugin cards elsewhere on the page have "See it in 3D" that opens explore mode on that plugin
```

## Phase 7: Remaining sections

```
Build HowItWorks (light section), Why MorphLab (dark with brand-blue glow, optional slow wireframe model), Exhibition (placeholders for date/venue/stand), Contact (form with plugin chips, client-side validation, placeholder submit handler with a clear "not connected yet" message), Footer.
All copy from lib/content.ts. Add SplitText reveals and staggered card entrances. Make sure the page rhythm alternates dark and light sections as in CLAUDE.md.
```

## Phase 8: Kiosk mode for the exhibition

```
Create app/kiosk/page.tsx:
- full-screen explore mode only, no site sections, cursor hidden, touch targets min 56px
- attract loop when idle: auto tour plus a "Touch to explore" prompt
- configure a static export build (output: 'export') that runs offline on the stand PC, and document in README.md how to build and run it locally (and how to launch Chrome in kiosk mode)
```

## Phase 9: Performance, accessibility, fallback

```
Audit and fix:
- check the performance budget in CLAUDE.md section 7 (asset size, instancing, DPR, pause off-screen, mobile scene)
- WebGL-off fallback with a static image of the building, site still usable
- prefers-reduced-motion everywhere
- keyboard navigation for all 3D actions, focus states, contrast
- metadata, Open Graph image, sitemap, robots
Run a production build and Lighthouse, report the scores and what you changed.
```

## Phase 10: Client handoff list

```
Create CLIENT-TODO.md listing every placeholder in the project (search TODO(client)), grouped: brand assets, plugin text, demo videos, contact details, exhibition details, form destination, domain/hosting. Then give me a short summary I can send to the client.
```

---

## Useful extra prompts

- "The bloom is too strong / the scene looks washed out. Tune exposure, bloom threshold and light intensities so only the lights, roof band and wires glow."
- "It stutters on my laptop. Profile with r3f-perf (dev only), find the cause and fix it without making it look worse."
- "On mobile the building is cut off. Fix camera framing for portrait screens."
- "Make the [section] more premium: better spacing, stronger type hierarchy, subtle motion. Show me before/after."
