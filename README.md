# StayPet MVP

Community-driven pet & plant sitting with:
- **Profiles** (your home, pets, plants, neighborhood radius)
- **Stay requests** (free/paid/barter, notes, dates)
- **Trust network** (vouch your neighbors; simple direct + 2-hop score)
- **In-app messages** (local demo)
- **Simple schedule** (slot generation after applying)

## Run locally

This MVP is plain HTML/CSS/JS (no framework).

1. Open `index.html` directly in your browser, **or** run a local server:

```bash
python3 -m http.server 5173
```

Then open:
- http://localhost:5173

## Data storage

All demo data persists in your browser via `localStorage` under `staypet:v1`.

Use **Load Demo Data** in the header to populate example requests, vouches, and messages.

## Next steps (recommended)
- Replace `localStorage` with a real backend (auth + DB).
- Add geospatial radius matching (real distance).
- Integrate scheduling with conflict checks.
- Add community group “verified vouches” pipeline.

