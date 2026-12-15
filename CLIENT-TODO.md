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
- [x] **IFC exports of HVAC, plumbing, kitchen equipment and logistics** (received).
- [x] **IFC exports of the architectural, interiors, fire protection, medical gas, electrical and low-current models** (received). The facade, every floor's walls, doors, rooms, finishes and furniture, and all the services on the page (MEP tab, each opened floor, "Step inside") now come from the Revit models. The "Facade illustrative" and "Model awaited" labels are gone.
- [x] **Level names at the top of the tower** (resolved). The architectural models use the same level names as the structure (FL10 to FL23, no FL13). The page follows them: VIP suites on FL22, plant on FL17 and FL23.
- [ ] **Second electrical model (EL-0002).** It came only as a Revit file. What does it hold? If it should show on the page, export it as IFC like EL-0001.
- [ ] **FL19 to FL21: fit-out and plumbing.** These floors have walls, doors and rooms, but the interiors export has no ceilings, floor finishes or furniture on them, and the plumbing export has only a few metres each (about 1,000 m on the floors around them). The page shows them with a note saying the fit-out is not in the model yet. Is that expected, or is part of the model missing from the export?
- [ ] **Patient bedrooms on the ward floors.** On FL15, FL16 and FL18 to FL22 the bedrooms are not Revit rooms; only their en-suites are. So the page can't point at a bedroom or let you step into one there. If the bedrooms should show, add rooms for them in Revit and export again.
- [ ] **Medical equipment.** The furniture export has 17 beds in the whole building and no other medical equipment (theatre lights, pendants, imaging). So the page now draws an illustrative set by room type: ICU and resuscitation beds with headwalls, monitors, drip stands and ventilators; theatre tables with surgical lights, pendants and anaesthesia machines; CT and X-ray rooms; couches in treatment rooms; incubators in neonatal rooms. It is placed against each room's real walls and always labelled "illustrative, not in the Revit model", and visitors can hide it. If there is a medical equipment model, send it as IFC and it will replace the illustrative set.
- [ ] **Light fittings.** Only some floors' interiors model their light fittings (FL10 has none, P5 and P6 very few), and the electrical model holds power, not lighting. The page lights the rooms without fittings from an even ceiling grid. If there is a lighting model, send it as IFC so the room lighting follows the real fittings.
- [ ] **Door colours.** Every door leaf in the architectural export comes out pure black (no colour on the door material). The page shows those leaves in a neutral light grey. Tell us the real door finish if it should match.
- [ ] **Can the project be named publicly?** Until we hear back, the page calls it "Hospital tower".
- [ ] **Is there a helipad?** Neither the structural nor the architectural models have one. The page shows a raised helideck above the roof's plant screen. We will remove it if there isn't one.
- [ ] **MorphLab tool rules for the live demo on P6 / FL10.** Sprinkler spacing, hanger spacing, circuit size and phase rules are sample values. Send the plugins' defaults.
- [ ] **Photoreal room views (optional).** Visitors can now walk through each floor in first person, on the real model with its own colours and furniture. The reference video's photoreal interiors are AI-generated. To get that look on real rooms, send 360° panoramas rendered from the Revit model (Enscape, Twinmotion or similar) for the rooms to feature. They can open from each room's walk card.
- [ ] **Construction programme (optional).** The Structure tab plays an illustrative bottom-up sequence, level by level, with no dates. Send the contractor's programme if it should follow the real order.
- [ ] **Clinical design rules.** The air pressure, air change, medical gas outlet and power branch rules in the clinical layers are sample values after ASHRAE 170 and NFPA 99, on an illustrative room layout of P6 (theatres) and FL10 (ICU). Send the engineer of record's values. Now that the architectural model is in, the layers can move onto its real rooms.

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
| Hospital page: project name, helideck, tool and clinical rules      | `lib/content.ts` (`hospital`); `lib/hospital*.ts`                                      |

After the logo or the building changes, also refresh:

- the no-WebGL stills in `public/stills/`
- the link preview image `app/opengraph-image.jpg`

After changing any copy, rebuild the kiosk export (`npm run build:kiosk`).
