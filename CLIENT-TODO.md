# MorphLab website: what we need from you

The website and the exhibition kiosk are built and working. Wherever we did not have real information yet, we used a clearly marked stand-in.
This list covers everything we still need from MorphLab before launch. Each item says what the site shows today, so you can see what will change.

Tick items off as you send them. Items marked **Blocking** must arrive before the public site can go live. The exhibition details (section 6) are needed before the show.

---

## 1. Brand assets

- [ ] **Logo as SVG** (Blocking)
  - Please send a vector file (SVG; AI or EPS also work) of the blue "morph" logo.
  - The site uses it in the header, the footer, the kiosk screen and the opening animation (where the grey squares fly out and become the building). We will also make the browser tab icon from it.
  - _Today:_ a PNG copy of the logo. It looks slightly soft on large screens, and the opening animation's square positions are measured from it.
- [ ] **Brand guidelines**, if you have them (exact colours, fonts, logo spacing rules).
  - _Today:_ Morph Blue `#006898` and logo grey `#484848`, picked from the logo.

## 2. Plugin text

The text for the Sprinkler, Hangers, Electrical and Smart Annotation plugins is our own sample copy, written from the brief. SmartDesign, Isometric and Productivity use the wording of your tool guide. Each plugin panel says so in small print ("Sample copy, to be replaced…").

For each plugin, please send or approve (Blocking):

- [ ] **Sprinkler Designer**: name, a one or two sentence summary, and 3–4 short feature points.
- [ ] **MEP Hangers**: same as above.
- [ ] **Electrical Automation**: same as above.
- [ ] **Smart Annotation**: same as above.
- [ ] **SmartDesign** (new, first chapter: CAD to BIM, then AHU zoning): the text is taken from your tool guide (CAD2BIM, CAD Grid Creator, AHU Zoning). Please approve it.
  - The 3D demo shows a sample CAD plan ("L1-ARCH.dwg", layers A-WALL, A-DOOR, A-GLAZ, S-GRID) turning into 10 walls, 5 doors and 3 windows, then 3 zones named AHU-01 to AHU-03. Send your real layer and AHU naming if you want it to match.
- [ ] **Isometric** (new, chapter 6: Export ISO): the text is taken from your tool guide (MorphLab-Isometric). Please approve it.
  - The 3D demo traces the Level 1 sprinkler main and 2 branches, then draws them on a sample sheet "ISO-L1-SP-001" with a 5-line bill of materials (pipe DN65 21.0 m, pipe DN25 34.5 m, 2 reducing tees, 10 K80 heads, 4 end caps; measured from the demo model). Send a real exported isometric if you want the sheet layout, title block and BOM columns to match.
- [ ] **Productivity** (new, last chapter: Warning Manager, then ProSheets): the text is taken from your tool guide (MorphLab-Productivity). Please approve it.
  - The 3D demo flags 8 sample warnings in 4 sample types and resolves them, then exports 6 sample sheets (A-101, FP-101, M-101, E-101, MEP-101, ISO-001) to PDF and DWG. Send your real warning types and sheet numbering if you want them to match.

Please also confirm these claims, which appear across the site:

- [ ] All plugins support **Revit 2023 to 2026** and install with **one installer**.
- [ ] Smart Annotation follows **ISO 19650** tagging rules.
- [ ] Smart Annotation includes an **AI chat copilot**.
- [ ] Users can load **their own families and naming**, for sprinklers and hangers.

- [ ] **Plugin dialog fields.** In the 3D explorer, each plugin opens a small "Run" window, like the plugin's own window in Revit. A visitor presses Run and the plugin places its elements.
  - Please send a screenshot of each plugin's real dialog, so the fields and wording match.
  - _Today:_ sample fields that describe the demo model only (for example "Head family K80", "Spacing 3.0 × 3.0 m", "Mode Smart Loop").

- [ ] **Design rules visitors can change.** In the Run window of Sprinkler Designer, MEP Hangers and Electrical Automation, a visitor can now change a rule and watch the plugin lay the system out again in 3D.
  - Please confirm the rule names and send each plugin's default values and allowed range.
  - _Today (sample values):_
    - Sprinkler: max head spacing 2.4 to 4.2 m (demo 3.0 m), head family K80 / K160 / K240.
    - Hangers: duct hanger spacing 1.2 to 2.5 m (demo 2.5 m), cable tray 1.5 to 3.0 m (demo 3.0 m). Pipe hangers stay between branch tees.
    - Electrical: max fixtures per circuit 2 to 6 (demo 3).
  - These are illustration rules for the demo model. They are not a code check (for example NFPA 13 coverage limits), and the site does not claim they are.

- [ ] **Element properties (click any element).** Clicking or tapping a duct, pipe, sprinkler head, hanger, cable tray, light fixture or wire on Level 1 opens a Revit-style Properties panel: family, type, size, system, elevations (BOD), circuit and phase.
  - Please send the family and type names your plugins use (for example your hanger and sprinkler family names, and the "Morph" naming), so the panel matches what a user sees in Revit.
  - _Today:_ sample family and type names. Sizes and elevations are measured from the demo model.

- [ ] **Plan view drawing (Electrical and Smart Annotation).** These two plugins are shown on a Level 1 plan, like a Revit plan view: Smart Loop wiring with R / Y / B phases and circuit tags, then Smart Annotation tags on two label rails.
  - Please send a plan of a real project (a PDF or a Revit screenshot is enough) if you want the drawing to match your own work, plus the tag and circuit naming you use.
  - _Today:_ a sample office layout (stair, lift, meeting rooms, pantry), panel "DB-L1" and 8 sample tags (for example "SA duct 1000×450, BOD +3225").
  - The electrical demo also shows a live **DB-L1 panel schedule** with the load per phase. _Today:_ every LED panel counts as 36 W (a sample value). Please send real fixture wattages, or tell us to show fixture counts only.

- [ ] **Tool library (MorphLab Ecosystem Tool Guide).** The site now has a "Tools" section listing all 79 tools from your guide in its four packages (Annotation, Productivity, SmartDesign, Isometric). The text is copied word for word from the guide.
  - Please confirm the guide is final and that every tool in it is available today.
  - Are Sprinkler Designer, MEP Hangers and Electrical Automation separate plugins next to these four packages? _Today:_ the site shows both, and the hero line says "7 plugins in 3D · 79 Revit tools".
  - Is "Smart Annotation" the same product as "MorphLab-Annotation"? If so, we will use one name everywhere.
    - _Today:_ the Smart Annotation panel has a link "All 39 tools in MorphLab-Annotation" (SmartDesign, Isometric and Productivity each link to their own package), on the site, in the 3D explorer and on the kiosk. If they are different products, we will remove that link.
  - Do the four packages also support Revit 2023 to 2026? The site says so for the plugins only.

## 3. Demo videos

- [ ] **One screen recording from Revit per plugin** (7 in total, including SmartDesign, Isometric and Productivity).
  - These play when a visitor clicks "Watch demo".
  - Suggested format: MP4, 1920×1080, 30–90 seconds, no music needed.
  - Please hide any client project names or data in the model.
  - _Today:_ the button opens a "Demo video from Revit coming soon" message.

## 4. Text to confirm

- [ ] **Main headline and intro** on the first screen:
  - Headline: "Sprinklers, hangers, circuits and tags, placed for you in Revit".
  - Intro: "MorphLab builds Revit plugins that take the repetitive MEP work off your team…"
- [ ] **"Why MorphLab" section**: four points (Revit 2023 to 2026 · Standards first · Your families, your naming · AI copilot) and the team description.
- [ ] **MorphVision figures**: "40+ BIM and MEP professionals · 190+ projects delivered · 11 countries".
  - We took these from morphbim.com/about. Please confirm they are current.
- [ ] **Company wording**: the footer says MorphLab is "a MorphVision LLP company". Is that correct?
- [ ] **Social media links**: morphbim.com shows two different LinkedIn and Instagram addresses. Which are current?
  - _Today:_ LinkedIn `/company/morphvision-llp`, YouTube `@morphvision`, Instagram `morphvision_llp`, X `morphvision`.

We have not added testimonials, client logos, awards or performance numbers (such as "saves X% time"). If you would like any of these, please send real, approved ones.

## 5. Contact details

- [ ] (Blocking) Confirm the **email and phone** shown on the site, or send dedicated sales contacts for the plugins.
  - _Today_ (taken from morphbim.com/contact): info@morphbim.com · +91 89998 05769.
- [ ] Confirm the **offices and hours**.
  - _Today:_ Nagpur (HQ) · Nashik · Mumbai, India · 9 AM to 6 PM IST.
- [ ] Should a **street address** be shown? If yes, please send it.

## 6. Exhibition details

- [ ] **Exhibition name and date**
- [ ] **Venue** (hall, city)
- [ ] **Stand number**
  - _Today:_ the site shows "To be announced" for all three.
- [ ] **The screen on the stand**: size, landscape or portrait, touch or not, and the PC it runs on (Windows version, graphics card if known).
  - The kiosk mode supports both landscape TVs and portrait touch screens. We would like to test it on similar hardware before the show.
  - The graphics card matters most for the hospital kiosk: it runs smoothly (60 frames a second) on a laptop with a dedicated graphics card, and noticeably slower on basic built-in graphics.
- [ ] **Which kiosk on the stand**: there are now two, the MorphLab building with the plugins (`/kiosk/`) and the hospital explorer (`/kiosk/hospital/`). One screen each, or one of them?
- [ ] **Booking demo slots**: should "Book a demo slot" go to the same contact form, or to a calendar link (for example Calendly)?

## 7. Demo request form (where enquiries go)

- [ ] **Where should form submissions be sent?** (Blocking) Options:
  - **Email inbox** (simplest): tell us which address receives the enquiries.
  - **Form service** (Formspree or similar): we set it up, and you get emails plus a dashboard.
  - **Your CRM** (HubSpot, Zoho, Salesforce…): send access or the form/API details.
- [ ] **Privacy policy and terms pages**: the form collects names, emails and phone numbers. Do you have a privacy policy we should link, or should we add pages for you to approve?
- _Today:_ the form checks the fields, but submissions are not sent anywhere yet. Visitors see a note that it is not connected.

## 8. Domain and hosting

- [ ] **Domain** (Blocking) for the site (for example a subdomain of morphbim.com, or a new domain). The site uses it for search engines and link previews.
- [ ] **Hosting** (Blocking): we recommend Vercel (free tier is enough to start). We need either an invite to your Vercel account or OK to create one for MorphLab.
- [ ] **DNS access**, or someone on your side who can add the records we send.
- [ ] **Analytics**: do you want visitor statistics (for example Google Analytics or Vercel Analytics)? If yes, which?

## 9. Reference site

- [ ] **Link to the website you saw**, the one where clicking the house moves the camera forward.
  - We built the experience from your description. We would like to compare it with that site and make sure we match it and go further.

## 10. Hospital page (`/hospital`)

- [x] **IFC export of the structural model** (received). Levels, floor plates, cores and the structure on the page now come from it.
- [x] **IFC exports of HVAC, plumbing, kitchen equipment and logistics** (received). Every duct, pipe, fitting, valve and unit on the page now comes from them: the MEP tab, each opened floor and the "Step inside" view.
- [ ] **IFC exports of the architectural, fire protection, medical gas and electrical models.** These exist only as Revit files (AR, MF, MG, EL); the IFC folder has HVAC, plumbing and the two equipment models. Export them from Revit the same way (IFC2x3, shared coordinates):
  - **Architectural (AR):** walls, doors, rooms and ceilings, so the inside view shows real rooms and the facade is the real one.
  - **Fire protection (MF):** sprinklers and fire mains. Until then the page shows them as a preview on P6 / FL10 and says "Model awaited" in the MEP tab.
  - **Medical gas (MG):** same.
  - **Electrical (EL):** cable trays, lights and panels. Same.
- [ ] **Plumbing on FL19 to FL21.** The plumbing export has almost nothing on these three floors (a few metres each, against about 1,000 m on the floors around them). Is that expected, or is part of the model missing from the export?
- [ ] **Architectural export (IFC or FBX) with the facade.** The structural model has no facade, so the page draws one, labelled "Facade illustrative". Optional: send it if the real facade should show.
- [ ] **Which architectural level is which structural level, at the top of the tower?** The coordination model names floors up to FL26 (wards FL19 to FL25, royal suites FL26). The structural model stops at F23, with F24 as the roof. For now the page shows wards on FL19 to FL22 and the suites on FL23.
- [ ] **Can the project be named publicly?** Until we hear back, the page calls it "Hospital tower".
- [ ] **Is there a helipad?** The structural model has none. The page shows a raised helideck above the roof's plant screen. We will remove it if there isn't one.
- [ ] **MorphLab tool rules for the live demo on P6 / FL10.** Sprinkler spacing, hanger spacing, circuit size and phase rules are sample values. Send the plugins' defaults.
- [ ] **Construction programme (optional).** The Structure tab plays an illustrative bottom-up sequence, level by level, with no dates. Send the contractor's programme if it should follow the real order.
- [ ] **Clinical design rules and room layout.** The air pressure, air change, medical gas outlet and power branch rules are sample values after ASHRAE 170 and NFPA 99. The rooms are illustrative, placed on the real column grid. Send the engineer of record's values and the architectural layout of P6 (theatres) and FL10 (ICU).

---

## For developers: where each placeholder lives

Every placeholder in the code is marked `TODO(client)`. Search for that marker to find them all.

| Item                                                                | File                                                                                   |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Logo SVG, domain, company wording, social links                     | `lib/content.ts` (`site`, `socials`)                                                   |
| Intro animation square positions (re-measure from SVG)              | `lib/logo.ts`, `public/brand/`                                                         |
| Hero text                                                           | `lib/content.ts` (`hero`)                                                              |
| Plugin text, sample-copy note                                       | `lib/content.ts` (`plugins`, `pluginsSection.sampleNote`)                              |
| Tool library (79 tools, 4 packages)                                 | `lib/toolCatalog.ts`; section copy in `lib/content.ts` (`toolLibrary`)                 |
| Plugin "Run" dialog fields                                          | `lib/content.ts` (`runDialog.settings`)                                                |
| Design rules (names; values and ranges)                             | `lib/content.ts` (`runDialog.rules`); `lib/mep.ts` (`DEFAULT_RULES`, `RULE_OPTIONS`)   |
| Properties panel (family and type names)                            | `lib/content.ts` (`properties`); parameters in `lib/properties.ts`                     |
| Plan view text (titles, rooms, legend, tags)                        | `lib/content.ts` (`planView`, `annotationTags`); layout in `lib/plan.ts`               |
| SmartDesign demo (CAD file / layer names, AHU zones)                | `lib/content.ts` (`designView`); layout and zones in `lib/design.ts`                   |
| Isometric demo (sheet number, title block, BOM)                     | `lib/content.ts` (`isoView`); run and BOM quantities in `lib/iso.ts`                   |
| Productivity demo (warning types, sheet list, export formats)       | `lib/content.ts` (`publishView`); warnings and timing in `lib/publish.ts`              |
| Panel schedule (sample fixture wattage)                             | `lib/content.ts` (`panelSchedule.fixtureWatts`)                                        |
| Demo videos (`demoVideo` per plugin; put files in `public/videos/`) | `lib/content.ts`                                                                       |
| Why MorphLab, MorphVision figures                                   | `lib/content.ts` (`why`)                                                               |
| Exhibition date, venue, stand                                       | `lib/content.ts` (`exhibition.facts`)                                                  |
| Contact details                                                     | `lib/content.ts` (`contact.details`)                                                   |
| Form destination                                                    | `lib/contact.ts` (`submitDemoRequest`), `lib/content.ts` (`contact.form.notConnected`) |
| Legal pages                                                         | `lib/content.ts` (`footer`)                                                            |
| Production domain (falls back to the Vercel URL)                    | `lib/content.ts` (`site.url`), `lib/siteUrl.ts`                                        |

After the logo or the building changes, also refresh:

- the no-WebGL stills in `public/stills/`
- the link preview image `app/opengraph-image.jpg`

After changing any copy, rebuild the kiosk export (`npm run build:kiosk`).
