# Hospital model pipeline (APS)

Turns the company's Navisworks model (`S24094-...-CM-0001.nwd`, project root, gitignored)
into glTF for `/hospital`, without Revit or Navisworks on this machine. The conversion runs
on Autodesk Platform Services (APS) Model Derivative. Only the file's owner company can approve
the upload, and it has (2026-12-10).

## One-time setup

1. Sign in at <https://aps.autodesk.com> with an Autodesk account.
2. Open **Applications** (<https://aps.autodesk.com/myapps>). If the portal asks for a hub
   or team first, create one (free).
3. **Create application**: type **Server-to-Server** (2-legged). Turn on the
   **Model Derivative API** and the **Data Management API**.
4. Copy the **Client ID** and **Client Secret** into `.env.local` at the project root:

   ```
   APS_CLIENT_ID=...
   APS_CLIENT_SECRET=...
   ```

   `.env*` is gitignored. Never commit these keys or paste them anywhere public.

Free tier: 20 complex translation jobs a month. One NWD translation is one job.

## Run

```
node tools/aps/hospital.mjs upload     # ~870 MB upload to a transient bucket, starts translation
node tools/aps/hospital.mjs status     # repeat until "success"
node tools/aps/hospital.mjs download   # SVF to tools/aps/out/svf (kept locally, re-usable)
node tools/aps/hospital.mjs inspect    # levels / categories / source files → tools/aps/out/inspect.json
node tools/aps/hospital.mjs convert    # glTF to tools/aps/out/gltf
node tools/aps/hospital.mjs cleanup    # delete everything at Autodesk (the bucket also expires after 24 h)
```

`tools/aps/out/` is gitignored (large files, project data). Only the trimmed and compressed
models that the site needs are copied to `public/models/hospital/`.
