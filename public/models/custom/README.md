# Custom 3D Meshes (`/public/models/custom/` or External GitHub Asset Repo)

To keep this app lightweight and publishable, **do not commit large `.glb` / `.gltf` / `.obj` files into this app repository**.

Instead, host your 3D meshes in a **separate GitHub repository** (or Cloudflare R2 / CDN) and stream them on demand with **0 MB** added to the app:

### Option A: Separate GitHub Asset Repo (Recommended)
1. Create a public (or token-backed) GitHub repository (e.g. `your-user/brakeless-assets`) with folders like `framesets/`, `wheelsets/`, `stems/`, `handlebars/`, `forks/`, `custom/`.
2. Upload your `.glb`, `.gltf`, or `.obj` files there.
3. In **Developer Studio -> Bad -> External GitHub Asset Repo**, enter `your-user/brakeless-assets` and click **Save & Sync GitHub Meshes**.
4. Your meshes automatically appear in Developer Studio and load via `/models/...` without consuming app publish space.

### Option B: Direct GitHub / CDN URL in Importer
1. In **Developer Studio -> + Import GLB / OBJ**, paste a GitHub file URL (`https://github.com/.../blob/.../part.glb`), `raw.githubusercontent.com` URL, or CDN URL directly.
2. Only the URL is saved—zero binary megabytes are stored in the app.
