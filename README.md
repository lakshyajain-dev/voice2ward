# Voice2Ward — Voice-First Civic Grievance Assistant for India

> **Scaler x Wispr Flow Hackathon (Round 2)**  
> Turn natural Hindi, Hinglish, or English speech into formal, routed Indian municipal complaints—backed by a real relational SQL database (PostgreSQL 16 + Embedded SQLite fallback), live interactive place-search mapping, Sign in with Google (OAuth + Keyless Demo fallback), bilingual letters, mandatory spoken permission, direct authority dispatch logs, official PDF receipts, and live voice-read status tracking.

---

## 1. Problem Statement & Solution

Filing a municipal complaint in India today requires navigating fragmented department portals (Jal Board, DISCOM, Municipal Corporation, PWD), choosing complex dropdown categories, typing formal English letters, and tracking cryptic docket numbers. For senior citizens, non-English speakers, and busy everyday residents, this friction means broken transformers, contaminated water pipelines, overflowing garbage, and dark streets go unreported.

**Voice2Ward** eliminates the portal barrier:
- **Speak naturally** in Hindi, Hinglish, or English—complete with fillers (*"Arre bhaiya..."*) and mid-sentence self-corrections (*"Sector 4... nahi nahi, Sector 5"*).
- **Automatic cleanup & structuring**: Strips conversational fillers, resolves self-corrections, reframes frustrated speech into polite civic phrasing, extracts citizen/location metadata, and routes directly to the right Indian municipal authority.
- **Interactive Indian Map & Place Search**: Search any city, ward, or locality (e.g., *"Jodhpur"*, *"Sardarpura"*, *"Indiranagar"*) with live autocomplete, smooth `flyTo` pan/zoom, draggable pins, map style toggle, and live reverse geocoding.
- **Zero accidental submissions**: Always reads back the structured complaint and asks for explicit spoken (`"Haan / Bhej do"`) or tactile permission before dispatching.
- **Persistent Relational SQL Storage**: Stores accounts, complaints, chronological status timelines, and raw authority dispatch logs in normalized SQL tables (`PostgreSQL 16` in Docker Compose, automatic embedded `SQLite` fallback when running standalone).

---

## 2. Scaler Round 2 Compliance Checklist

| Requirement | Status | Implementation Details |
| :--- | :---: | :--- |
| Public repo ready & original codebase | ✅ | Modular full-stack TypeScript/React + Express architecture (~4,000+ lines of original code) |
| Single-command Docker startup | ✅ | Multi-stage `Dockerfile` + `docker-compose.yml` running **PostgreSQL 16** + Voice2Ward on `3000:3000` |
| Zero-key startup (NO `.env` required) | ✅ | Boots cleanly with zero secrets; every external service has a complete working fallback + transparent Engine Status drawer |
| `.env.example` included | ✅ | Root `.env.example` documents all optional keys (`PORT`, `DATABASE_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `WISPR_API_KEY`, `GOOGLE_MAPS_API_KEY`) |
| Real Relational SQL Persistence | ✅ | Dual-mode SQL adapter (`pg` for PostgreSQL 16 + `sql.js` embedded SQLite persisted at `server/data/voice2ward.sqlite`), auto-migrated on boot |
| Health check & SPA serving on `:3000` | ✅ | `GET /api/health` returns `{ status: "ok", database }`, `/` serves compiled Voice2Ward React SPA |

---

## 3. Quick Start

### Option A: One-Command Docker Startup with PostgreSQL 16 (Recommended)

```bash
git clone <your-repo-url>
cd voice2ward
docker compose up --build
```

Docker Compose starts `postgres:16-alpine` (with healthcheck and persistent `voice2ward_pgdata` volume) and the Voice2Ward server on **[http://localhost:3000](http://localhost:3000)** — **no `.env` file or API keys required**.

### Option B: Local Node.js Development (Automatic Embedded SQLite Fallback)

```bash
npm install
npm run dev          # Starts unified Express + Vite dev server on http://localhost:3000 (auto-creates server/data/voice2ward.sqlite)
```

Production build & test:
```bash
npm run build        # Compiles frontend into dist/
npm start            # Serves API + compiled dist/ SPA on http://localhost:3000
npm test             # Runs all 4 unit test suites (Local Civic NLP, SQL DB, Maps Search, VoiceAdapter)
```

---

## 4. Key Features Walkthrough

1. **Authentication: Local Accounts, Sign in with Google & One-Tap Demo Citizen**
   - Full Sign In & Create Account (Phone/Email + `bcryptjs` password hashing + `jsonwebtoken`).
   - **Continue with Google**: Uses official Google Identity Services + server-side `google-auth-library` (`OAuth2Client.verifyIdToken`) when `GOOGLE_CLIENT_ID` is set. When unset, automatically opens the warm **"Sign in with Google — Keyless Demo Mode"** modal (with 2 preset Google accounts + custom Name/Gmail entry) and persists the account into the SQL `users` table (`auth_provider = 'google'`), pre-filling Name & Email in Optional Profile Onboarding.
   - **One-Tap Demo Citizen Login**: Enters immediately with a seeded SQL citizen profile and pre-populated tracked ward complaints.
2. **Real Relational SQL Database Layer (`server/db/`)**
   - **Primary Mode**: Connects to **PostgreSQL 16** via `pg` when `DATABASE_URL` is configured and reachable.
   - **Automatic Zero-Setup Fallback**: Falls back seamlessly to embedded **SQLite** (`sql.js` WASM, zero native C++ build dependencies) persisted atomically to `server/data/voice2ward.sqlite`.
   - **4 Normalized Auto-Migrated Tables**:
     - `users`: accounts, auth providers (`local` | `google` | `demo`), Google ID, avatar, profile & coordinates.
     - `grievances`: complaints, tracking IDs (`V2W-2026-XXXX`), bilingual summaries & letters, ward/GPS, status, officer, escalation date.
     - `grievance_status_events`: full chronological status history (`Submitted` → `Acknowledged` → `Officer Assigned` → `In Progress` → `Resolved`).
     - `dispatch_logs`: exact HTTP request/response JSON payloads & authority reference codes.
3. **Enhanced Interactive Indian Map with City/Place Search & Smooth Controls**
   - Floating **Place & City Search Bar** with debounced live autocomplete (`GET /api/maps/search?q=`) across Google Maps (when keyed), OSM Nominatim/Photon, and a built-in 40+ Indian cities & localities index (including **Jodhpur** + Sardarpura, Shastri Nagar, Paota, Ratanada, Clock Tower, Jaipur, Udaipur, Delhi, Mumbai, Bengaluru, Tumakuru, etc.).
   - Smooth Leaflet interaction: mouse-wheel zoom without parent scroll-jacking, smooth pan/drag, `flyTo` animations, draggable pin, click-to-pin live reverse geocoding (`GET /api/maps/reverse`), floating `+`/`-` zoom controls, GPS recenter, and **3-mode Map Style Toggle** (Standard Streets / Warm Minimal / Satellite).
   - **Status-Colored Ward Pins**: Terracotta (`Submitted`), Warm Ochre (`Acknowledged` / `Officer Assigned` / `In Progress`), and Olive Sage (`Resolved`), with 1-tap jump straight into the complaint's full detail timeline.
4. **3-Tier Modular Voice Engine (`VoiceAdapter`) & Natural Human-to-Human Call Mode (`Voice2Ward Saathi`)**
   - **Natural Hindi TTS (3-Tier Output)**: Pure Devanagari Hindi (`spoken_reply` with `।` pauses and spoken tracking ID formatting like `वी टू डब्ल्यू, दो हज़ार छब्बीस...`) powered by **Tier 1 Zero-Key Neural Hindi TTS** (`msedge-tts` using `hi-IN-SwaraNeural` / `hi-IN-MadhurNeural` & `en-IN-NeerjaNeural` / `en-IN-PrabhatNeural` via `POST /api/tts/speak` with LRU cache & strict 4s fallback timeout), optional **Tier 2 Gemini TTS hook**, and **Tier 3 Upgraded Browser `speechSynthesis`** (`onvoiceschanged` wait, `Google हिन्दी` / `Swara` / `Madhur` voice ranking, and sentence chunking).
   - **Real Phone-Call 2-Way Experience (`humanDialogueEngine.ts`)**: Live call indicator (`Live Saathi Call • MM:SS`), warm empathetic 1–2 sentence spoken turns, strict echo prevention + 400ms cooldown + 2.0s auto-commit, real human barge-in (**Interrupt / Speak**), 2-stage 6s gentle silence check-in, and a **Floating Live Task Card** that updates live with background Jodhpur/India geocoded coordinates as you speak.
   - **Live Conversational Task Execution (`ui_action`)**: Mid-call corrections (*"अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो"*), urgency escalation (*"उसे हाई प्रायोरिटी कर दो"*), conversational GPS (`REQUEST_GPS`), spoken dispatch (`DISPATCH_COMPLAINT`) with automatic voice PDF receipt offer (`DOWNLOAD_PDF`), live app voice commands (*"डार्क मोड लगा दो"* → `CHANGE_THEME`, *"मेरी शिकायतें दिखाओ"* → `SHOW_HISTORY`, SQL status checks), plus a 1-tap **`▶ Try Sample Human Call`** interactive demo for mic-less judges.
5. **Voice Cleanup, Bilingual 3D Letter Flip, Mandatory Permission Gate & PDF Receipts**
   - Collapsible **Before → After Cleanup Diff** showing filler stripping and self-correction resolution (`Sector 4... nahi nahi, Sector 5`).
   - Uses `@google/genai` (`gemini-4-hydrogen` structured JSON) when `GEMINI_API_KEY` is set, and falls back to the deterministic **Local Civic NLP Engine** (`server/services/localCivicNlp.ts`).
   - 3D pointer-tilt review card with Y-axis **3D Letter Flip** (Formal English ↔ Devanagari Hindi), mandatory spoken/tactile confirmation gate, **3D Civic Seal** dispatch animation, downloadable **jsPDF** official receipt, and **"Status Sunein"** voice readout.
6. **Warm Minimal 3D Visual System (Light & Dark Themes)**
   - **Warm Terracotta Ivory** (Light) & **Roasted Espresso** (Dark) themes persisted in `localStorage`.
   - Interactive **Three.js 5-Part Sculptural 3D Acoustic Voice Orb** with `RoomEnvironment`, real-time vertex modulation, and CSS 3D fallback.
   - Desktop frame toggle between **Mobile View** (`430px`) and **Expanded View**.

---

## 5. Tech Stack & Project Structure

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion (`motion/react`), Three.js, Lucide React, Leaflet + OpenStreetMap, jsPDF.
- **Backend**: Node.js 20, Express, TypeScript (`tsx`), `pg` (PostgreSQL 16), `sql.js` (Embedded SQLite), `google-auth-library`, `@google/genai`, `bcryptjs`, `jsonwebtoken`.

```text
voice2ward/
├── Dockerfile                    # Multi-stage node:20-alpine production container
├── docker-compose.yml            # PostgreSQL 16 + Voice2Ward app on port 3000 (no .env required)
├── .dockerignore
├── .env.example                  # All optional environment variables
├── package.json
├── server.ts                     # Unified Express + Vite/dist server on PORT 3000
├── server/
│   ├── types.ts                  # Backend domain types
│   ├── db/
│   │   ├── schema.ts             # Normalized SQL DDL (users, grievances, grievance_status_events, dispatch_logs)
│   │   ├── index.ts              # Dual-mode SQL adapter (PostgreSQL 16 + sql.js SQLite) & seeding
│   │   ├── index.test.ts         # SQL persistence & migration unit tests
│   │   └── repository.ts         # 100% parameterized SQL queries for users & grievances
│   ├── middleware/
│   │   └── auth.ts               # bcryptjs + JWT with secure ephemeral fallback
│   ├── services/
│   │   ├── mapsService.ts        # Google Maps / OSM Nominatim / Photon + 40+ Indian cities index
│   │   ├── mapsService.test.ts   # Place search & reverse geocoding unit tests
│   │   ├── localCivicNlp.ts      # Deterministic Hinglish/Hindi/English cleanup & letter engine
│   │   ├── localCivicNlp.test.ts # NLP unit tests
│   │   ├── geminiCivicAi.ts      # Server-side @google/genai structured JSON + fallback
│   │   ├── wisprProxy.ts         # Wispr Flow REST API proxy + civic dictionary context
│   │   └── authorityGateway.ts   # Municipal gateway simulator, Tracking ID & 5-step timeline
│   └── routes/
│       └── api.ts                # All /api/* REST endpoints
└── src/
    ├── App.tsx                   # Root shell, theme/lang persistence, Mobile/Expanded view toggle
    ├── services/
    │   ├── api.ts                # Typed API client with in-memory Bearer token
    │   ├── voiceAdapter.ts       # 3-Tier VoiceAdapter (16kHz PCM WAV, WS client, Web Speech)
    │   ├── speechTts.ts          # hi-IN / en-IN speech synthesis helper
    │   └── pdfReceipt.ts         # Client-side jsPDF official receipt generator
    └── components/
        ├── VoiceOrb3D.tsx        # Three.js 5-part sculptural 3D acoustic voice orb + CSS fallback
        ├── AuthScreen.tsx        # Sign In / Create Account / Continue with Google / Demo Citizen
        ├── ProfileOnboarding.tsx # Optional Citizen Details + Skip + Enhanced Location Picker
        ├── LocationPickerModal.tsx # Searchable Leaflet/OSM map + smooth zoom/style/GPS controls
        ├── LocationPromptCard.tsx  # Smart On-Demand Location Permission prompt
        ├── SpeakHub.tsx          # Main voice intake hub + Demo Simulator + Noise fallback tiles
        ├── ComplaintReviewCard.tsx # 3D tilt review + Before/After diff + 3D letter flip + Permission Gate
        ├── DispatchSealOverlay.tsx # 3D seal animation + Tracking Receipt + PDF & Share
        ├── HistoryTab.tsx        # Persistent SQL history, timeline, Status Sunein, Dispatch Log drawer
        ├── WardMapTab.tsx        # Searchable Ward Map with status-colored pins & jump-to-details
        ├── ProfileTab.tsx        # Profile editor, theme/language settings, sign out
        └── SystemStatusDrawer.tsx  # Zero-key transparency drawer (SQL engine, Google Auth, AI, Voice, Maps)
```

---

## 6. Environment Variables (`.env.example`)

All variables are **100% optional**—the app starts and runs end-to-end without a `.env` file.

| Variable | Default / When Unset | Active Engine When Set |
| :--- | :--- | :--- |
| `PORT` | `3000` | Custom HTTP server port |
| `DATABASE_URL` | **Embedded SQLite** (`server/data/voice2ward.sqlite`) | **PostgreSQL 16** (pre-wired automatically in `docker-compose.yml`) |
| `JWT_SECRET` | Auto-generated 256-bit in-memory runtime secret | Persistent custom JWT signing secret |
| `GOOGLE_CLIENT_ID` | **Keyless Google Demo Mode** (simulated OAuth modal persisted to SQL) | Real Google Identity Services + `google-auth-library` token verification |
| `GEMINI_API_KEY` | **Local Civic AI Engine** (`localCivicNlp.ts`) | Google Gemini API (`gemini-4-hydrogen` structured JSON) |
| `WISPR_API_KEY` | **Native Flow Dictation + Web Speech + Demo Simulator** | Wispr Flow Voice Interface API (16kHz PCM WAV) |
| `GOOGLE_MAPS_API_KEY` | **Leaflet + OpenStreetMap + Nominatim/Photon + India Index** | Google Maps Places & Geocoding API |

---

## 7. REST API Reference

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Container health check (`{ status: "ok", database }`) |
| `GET` | `/api/system/status` | Public | Live status for SQL DB, AI, Voice, Maps, Google OAuth, and JWT |
| `POST` | `/api/auth/register` | Public | Create citizen account in SQL `users` table (`bcryptjs` + JWT) |
| `POST` | `/api/auth/login` | Public | Authenticate local citizen account with Phone/Email + Password |
| `POST` | `/api/auth/google` | Public | Verify Google Identity Services ID token via `google-auth-library` & upsert SQL user |
| `POST` | `/api/auth/google-demo` | Public | Keyless simulated Google OAuth (active **only** when `GOOGLE_CLIENT_ID` is unset) |
| `POST` | `/api/auth/demo` | Public | Instant 1-tap Demo Citizen session with seeded SQL grievances |
| `GET` / `PUT` | `/api/profile` | Bearer | Fetch or update citizen profile, ward address, coordinates, or skip flag |
| `GET` | `/api/maps/search?q=` | Public | Search Indian cities, wards, and landmarks (Google Maps / Nominatim / Photon / India Index) |
| `GET` | `/api/maps/reverse?lat=&lon=` | Public | Reverse geocode coordinates into Indian locality, ward, city, and pincode |
| `POST` | `/api/voice/wispr-transcribe` | Bearer | Proxy 16kHz 16-bit PCM WAV base64 audio to Wispr Flow REST API |
| `POST` | `/api/tts/speak` | Public | Synthesize natural Neural Hindi/Indian-English `audio/mpeg` (`SwaraNeural` / `MadhurNeural`) with LRU cache & 503 fallback |
| `POST` | `/api/conversation/turn` | Bearer | Stateful 2-way Voice2Ward Saathi dialogue (progressive slot filling, voice edits, SQL status queries, spoken dispatch gate) |
| `POST` | `/api/ai/extract` | Bearer | Clean transcript, extract entities, detect missing location, draft bilingual letters |
| `POST` | `/api/ai/patch` | Bearer | Patch a single field (`location`, `problem`, `name`) without resetting other fields |
| `POST` | `/api/grievance/submit` | Bearer | Requires `permissionConfirmed: true`; dispatches and persists to SQL `grievances`, `grievance_status_events`, and `dispatch_logs` |
| `GET` | `/api/grievances` | Bearer | List all grievances + timelines + dispatch logs for the authenticated citizen |
| `POST` | `/api/grievances/:id/advance-status` | Bearer | Persist next status event (`Acknowledged` → `Officer Assigned` → `In Progress` → `Resolved`) in SQL |

---

## 8. Two-Minute Judge Demo Script

1. **One-Command Docker + PostgreSQL 16 Startup**: Run `docker compose up --build` (with no `.env`) and open `http://localhost:3000`.
2. **Sign in with Google (Keyless Demo) → Optional Onboarding → Engine Status**:
   - Tap **Continue with Google** to open the warm **Keyless Demo Mode** modal, select `Aarav Sharma (aarav.sharma@gmail.com)`, and observe Name & Email pre-filled on Citizen Details (Optional) with **Skip for Now** ready.
   - Tap **Keyless AI** in the top bar to inspect all active engines (`PostgreSQL 16` in Docker or `Embedded SQLite` locally, `Simulated Google OAuth`, `Local Civic AI`, `OpenStreetMap + India Index`).
3. **Interactive Map City Search ("Jodhpur")**:
   - Open the **Ward Map** tab (or **Pick on Map** inside Onboarding / Profile), type **"Jodhpur"** in the floating map search bar, select **Jodhpur, Rajasthan** (or **Sardarpura, Jodhpur**) from live autocomplete, and watch the map smoothly fly to Jodhpur, move the pin, and update the address card. Test `+`/`-` zoom, drag/wheel zoom, and the **Streets / Minimal / Satellite** style toggle.
4. **End-to-End Voice Complaint, SQL Persistence & Live Tracking**:
   - Sign in via **Demo Citizen Login (One-Tap)**, file a complaint using **"Dirty Water (Self-Correction)"**, flip between English and Devanagari letters, confirm dispatch, download the PDF receipt, open **Ward Map** to tap a status-colored pin and jump straight to its **History** timeline, and click **Simulate Next Update** to persist new SQL status events.
