<p align="center">
  <img src="assets/branding/papyrus-hero-banner.jpg" alt="Papyrus — From Ancient Scroll to AI Power" width="100%" />
</p>

<p align="center">
  <a href="https://papyrus-lyart-five.vercel.app">
    <img src="assets/icon.png" width="84" height="84" alt="Papyrus App Icon" />
  </a>
</p>

<h1 align="center">Papyrus v3.2.0</h1>

<p align="center">
  <strong>From Ancient Scroll to AI Power.</strong><br/>
  Cross-platform (iOS · Android · Web) AI Study Studio, 3D Gamified Learning Arena, Live Multiplayer Quiz Platform & Academic Social Network.
</p>

<p align="center">
  <a href="https://papyrus-lyart-five.vercel.app">
    <img alt="Live Web App" src="https://img.shields.io/badge/Live%20Demo-papyrus--lyart--five.vercel.app-1C3F94?style=for-the-badge&logo=vercel&logoColor=white" />
  </a>
  <a href="https://github.com/Minhwritecode/Quiz-Game-MultyPlatform/releases">
    <img alt="Release v3.2.0" src="https://img.shields.io/badge/Release-v3.2.0-9A5804?style=for-the-badge&logo=github&logoColor=white" />
  </a>
  <a href="https://github.com/Minhwritecode/Quiz-Game-MultyPlatform/pkgs/container/papyrus-web">
    <img alt="Docker GHCR" src="https://img.shields.io/badge/GHCR-papyrus--web%3A3.2.0-0F766E?style=for-the-badge&logo=docker&logoColor=white" />
  </a>
</p>

<p align="center">
  <img alt="Expo & React Native" src="https://img.shields.io/badge/Expo%20%2B%20React%20Native-Mobile%20%C2%B7%20Web-4F46E5?style=flat-square&logo=expo&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Three.js & Blender" src="https://img.shields.io/badge/3D%20Engine-Three.js%20%2B%20Blender%204.2-7C3AED?style=flat-square&logo=three.js&logoColor=white" />
  <img alt="Supabase" src="https://img.shields.io/badge/Backend-Supabase%20%2B%20pgvector-15803D?style=flat-square&logo=supabase&logoColor=white" />
  <img alt="Quality Gates" src="https://img.shields.io/badge/Tests-80%20Suites%20%C2%B7%20303%20Passed-16A34A?style=flat-square&logo=jest&logoColor=white" />
</p>

<p align="center">
  <a href="#visual-showcase">Visual Showcase</a> •
  <a href="#key-features">Key Features</a> •
  <a href="#instant-press-study--research-search-engine">Search Engine</a> •
  <a href="#system-architecture">Architecture</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#docker--github-container-registry-papyrus-web">Docker</a> •
  <a href="#quality-gates">Quality Gates</a>
</p>

---

## Samsung Galaxy Store preparation

[Hướng dẫn đăng ký và phát hành trên Galaxy Store](docs/release/GALAXY-STORE.md) · [Privacy draft](public/legal/privacy.html) · [Support](public/legal/support.html)

The Galaxy build has its own Android package and signing workflow. It adds one consumable pack of 100 AI Tokens, server verification and recovery for pending deliveries. Test receipts never credit the live wallet. Sales are disabled by default. The Galaxy test APK is separate from the v3.2.0 demo. The current database adds migration 44 for receipts and server-only AI charges and refunds.

## What's new in v3.2.0

[Open Papyrus](https://papyrus-lyart-five.vercel.app) · [Release notes in Vietnamese](docs/release/v3.2.0.md) · [Demo script for lecturers](docs/release/DEMO-SCRIPT.md) · [Production checklist and QR code](docs/release/PRODUCTION.md) · [Direct installation](docs/release/FREE-DISTRIBUTION.md)

This web and source release is for evaluation. Android APKs are distributed separately from Google Play. No App Store or Play Store listing is live. VIP purchases are disabled pending verified billing.

| Area | Changes since v3.1.0 |
| --- | --- |
| Study | Three-step quiz creation, question provenance, OCR validation, partial generation recovery, account-specific drafts and offline progress. |
| Interface | Notebook home, subject covers, more accurate resume counts, reduced motion, responsive navigation, wider leaderboards and on-demand 3D. |
| Games | Runeforge, a personal armory, new alchemy vessels and server-settled survival HP with critical hits. |
| Inbox | Private Instants, 24-hour Notes, GIFs, music and 15–30 second Audius clips on supported tracks. |
| Backend | 43 Supabase migrations in total, including 20 additions. Scoped private chat and media, social interactions, notification retries, Web Push, membership protection and server-controlled settlement. |

## Visual Showcase

<p align="center">
  <img src="assets/branding/papyrus-ecosystem-showcase.jpg" alt="Papyrus Ecosystem Showcase — AI Study Studio, 3D Boss Arena, Multiplayer Podium, and Social Knowledge Feed" width="100%" />
</p>

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/icon.png" width="110" height="110" alt="Papyrus Brand Emblem" /><br/>
      <strong>Papyrus Scroll Emblem</strong><br/>
      <sub>Warm Paper (<code>#F7F3E8</code>), Egyptian Lapis (<code>#1C3F94</code>) &amp; Amber Gold (<code>#9A5804</code>)</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/ai-bot.png" width="110" height="110" alt="Papybot AI Tutor" /><br/>
      <strong>Papybot AI Tutor</strong><br/>
      <sub>Multimodal <code>pgvector</code> RAG tutor with OCR, PDF/DOCX &amp; Voice I/O</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/characters/papyrus/victory.png" width="110" height="110" alt="Papyrus Scholar Mascot" /><br/>
      <strong>Scholar Streak Companion</strong><br/>
      <sub>3D Boss Survival combat, daily streaks & celebration sprites</sub>
    </td>
  </tr>
</table>

---

## Key Features

### 1. Notebook design, Warm Paper and 3D onboarding
- **Warm Paper & Egyptian Ink UI**: Glare-free academic design system (`#F7F3E8` Warm Paper, `#1C3F94` Egyptian Lapis Blue, `#9A5804` Amber Gold) with full **Light / Dark / System** themes, mobile-first responsiveness (`320px–390px` viewports scaling seamlessly to wide desktop layouts), pull-to-refresh, and distinct **Navigation Loaders** vs. **Offline/Slow-Network Skeletons**.
- **3D Morph Splash Screen**: Modeled in **Blender 4.2** with GPU Shape Keys (Draco-compressed `.glb`, `96 KB`, `3,516 tris`) and rendered at 60fps in Three.js (`morphTargetInfluences`) with automatic 2D fallback (`Model3DErrorBoundary`) and **Reduce Motion** support.
- **9.5s Optical-Illusion Onboarding Video (Remotion)**: Plays once per newly signed-in account (`WebM 662 KB`, `MP4 faststart 1.1 MB`, `WebP poster 21 KB`) with instant replay in **Settings**.

### 2. Multimodal Papybot AI Tutor, Document OCR & Streaming Quiz Engine
- **Multi-Source Document Intake & Source Handoff**: Multi-page camera & gallery scan sessions with **on-device ML Kit OCR**, plus **PDF**, **DOCX**, **Markdown**, and **TXT** extraction that hands verified source text directly into the quiz generator queue with per-account background job recovery and a **2-Column Library Shelf** on `/library`.
- **Streaming AI Quiz Generation**: Live question streaming via the `generate-questions` Edge Function with single-question regeneration, fill-missing-questions partial recovery, safe idempotent saving, and a **6-Format Question Editor** (Multiple Choice single/multi-select, True/False, Poll, Word Cloud, 5-star/10-point Rating, and Open Text with monospace Code Snippets and CSV import/export).
- **Multimodal Papybot Tutor (`pgvector` RAG)**: Conversational AI tutor supporting natural dialogue, camera/photo attachments, PDF/DOCX uploads, microphone speech-to-text, lecture text-to-speech playback, source-grounded `pgvector` retrieval, and cross-device chat history sync.

### 3. Gamified 3D Action Modes & Live Multiplayer Arena

| Mode | Route | Core Experience |
| :--- | :--- | :--- |
| **3D Target Archer** | `/games/archer` | Action reflex shooting arrows at moving 3D concept targets matching the prompt |
| **3D Alchemy Cauldron** | `/games/alchemy` | Interactive 3D sorting & synthesis lab for formulas, terms, and reactions |
| **3D Survival Boss Arena** | `/games/survival` | 100 HP with variable damage, critical hits, elemental attacks and synchronized online settlement |
| **Runeforge & Armory** | `/games/forge`, `/games/armory` | Time hammer strikes, collect four weapon tiers and equip personal swords in supported solo modes |
| **Memory Match & Sanctuary** | `/games/match`, `/study/[setId]` | Timed card matching, wrong-answer drill mode, Pomodoro timer & PDF reports |
| **Kahoot Live & 1v1 ELO** | `/battle`, `/multiplayer/*` | Unified **6-character PIN / QR Code** rooms, host migration, 30s grace & ELO ranks |

### 4. Academic Social Network, Stories, Cloud Media & Dedicated Messaging
- **Inbox Moments** support friends and close friends, view-once Instants, a personal archive, private replies and reactions. Notes include backgrounds, GIFs and music. Audius playback depends on track availability. Spotify links require server configuration.
- **Chat** restores message history and preserves access for the remaining participant when the other leaves. Membership and block checks apply to private content.
- **Meta Threads-Style Social Feed (`/community`) & Full Post Editor**:
  - Distraction-free Thread Composer & **Full Post Editor** supporting creation and full-field editing across multi-part threads, long-form articles, multi-image/video carousels, **Video Cover Frame Editor** (`9:16`, `16:9`, `4:5`, `1:1`), **GIPHY Sticker & GIF Picker**, interactive polls, attached playable quizzes, code snippets, 24h Ghost Posts, spoiler gates, anonymous mode, 2-side Debate mode, topics, audience/reply rules, location labels, and scheduled publishing.
  - Feed lenses: *For You*, *Following*, *Friends*, *Trending*, *Academic*, *Debate*, *Nearby Area Clusters*, and user-created *Custom Feeds*, plus natural-language AI feed filtering.
- **24-Hour Grouped Stories, Cloud Media Storage (`papyrus-media`) & Luminous Avatar Rings**:
  - Active stories (`< 24h`) group into **one 9:16 Story Box per author** with segmented progress bars, tap-left/right slide flipping, **viewer & reaction analytics**, and cloud-persisted full-length video playback backed by Supabase **`papyrus-media`** Storage (also powering persistent profile cover banners and avatars on iOS Safari and Web).
  - Avatars across feeds, profiles, stories, and discovery cards render a **thin, silky-smooth glowing luminous ring (`StoryAvatarRing`)** whenever an author has active 24-hour stories, paired with a **Story Manager** on `/profile` for pinning highlights.
- **Study Communities & Dedicated Messaging (`/messages`)**: Public/Private/Hidden communities with RBAC roles (`Owner`, `Admin`, `Moderator`, `Member`), post approval queues, RSVP study events, and split-pane 1-on-1 & Group chat (replies, forwarding, unsend, voice notes, GIPHY, polls, `SharedPostCard`).

### 5. Instant Press, Study & Research Search Engine

Keystroke-instant discovery starting from character 1 (`/api/search`), equipped with 5 category filter pills (*All Sources*, *News & Current Affairs*, *Stack Overflow & Code*, *Science & Research*, *Daily Knowledge*) and one-tap **AI Quiz generation** or **Library saving**:

| Category | Integrated Sources |
| :--- | :--- |
| **Vietnamese Daily Press & Education** | **VNExpress** (Tin mới, Khoa học, Giáo dục, Số hóa + Live Search), **VTV News**, **VietNamNet**, **Tuổi Trẻ**, **Dân Trí**, **Thanh Niên**, **Google News** |
| **Engineering Q&A & Coding** | **Stack Overflow** (Stack Exchange API v2.3), **freeCodeCamp**, **Dev.to**, **Hacker News** |
| **Science & Academic Research** | **ScienceDaily**, **arXiv Research** (`cs.AI`, `cs.SE`), **OpenAlex**, **Wikipedia (VI/EN)** daily featured & most-read feeds |

### 6. Security Center, Smart Reminders & Enterprise Admin Console
- **Passkeys, 2FA & Device Sessions**: Morph-animated Auth portal supporting Email/Password, Magic Link, OAuth, **WebAuthn Biometric Passkeys** (Face ID / Touch ID), **TOTP 2FA**, and remote session revocation.
- **Smart Study Nudges**: Duolingo-style 20-hour inactivity notifications, OS/Web push dispatch, per-user streak isolation, and unread indicators.
- **Enterprise Admin Console (`/admin`)**: KPI metrics, user management, Trust & Safety moderation queue with **Appeals**, targeted broadcasts, and **Admin Document Gift Center** (upload PDF/DOCX/MD to Supabase Storage and gift directly to learners or communities).

---

## System Architecture

Papyrus enforces feature-scoped **Clean Architecture (`Presentation → Domain ← Data`)** verified automatically via an AST dependency graph (`scripts/check-architecture.cjs`):

```mermaid
flowchart LR
  P["Presentation<br/>src/app/* · UI · Three.js"] --> C["Composition Root<br/>src/composition/*"]
  P --> D["Domain<br/>Pure Rules · ELO · Zod"]
  C --> D
  C --> DA["Data<br/>Supabase · SQLite · OCR · APIs"]
  DA --> D
  DA --> SV["Cloud & Serverless<br/>Vercel /api/* · Supabase Edge Functions"]
```

```text
Quiz-Game-MultyPlatform/
├── src/
│   ├── app/                  # Expo Router screens (index, auth, community, messages, profile,
│   │                         # user/[userId], post/[postId], admin, battle, create/*, games/*, study/*)
│   ├── composition/          # Dependency Injection & Composition Root (dependencies, platform, social)
│   ├── core/                 # Warm Paper & Egyptian Ink tokens, i18n (EN/VI), SQLite, Supabase, stores
│   ├── features/             # Modular Clean Architecture domains (assistant, auth, community,
│   │                         # leaderboard, membership, moderation, multiplayer, notifications,
│   │                         # onboarding, profile, question-sets, quiz-generation, release,
│   │                         # reminders, room-battle, scan-ocr, social, streak, study, sync)
│   └── shared/               # Reusable UI primitives, PapyrusLoader, Model3DView & Three.js scenes
├── api/                      # Vercel Serverless APIs (/api/papybot, /api/search, /api/webauthn)
├── supabase/
│   ├── migrations/           # PostgreSQL migrations (RLS, RPCs, pgvector RAG, papyrus-media Storage, social)
│   ├── functions/            # Deno Edge Functions (generate-questions, papybot, rag-ingest, billing, delete-account, send-user-notification-push)
│   └── tests/                # SQL verification suites for RLS policies & battle lifecycle
├── assets/                   # Branding banners, Blender .glb 3D models, Remotion video & sprites
├── scripts/                  # Blender headless scripts, release preflight & AST architecture checker
├── Dockerfile                # Multi-stage production Web build (Node 22 -> Nginx 1.27 Alpine)
└── docker-compose.yml        # One-command Papyrus Web + optional local Ollama AI stack
```

---

## Getting Started

### 1. Prerequisites
- **Node.js** `>= 20` (`22 LTS` recommended) and **npm** `>= 10`
- **Git**
- *(Optional for Native Mobile)*: Xcode + CocoaPods (iOS) or Android Studio + JDK 17 (Android)
- *(Optional for Cloud / Local Supabase)*: Docker Desktop & Supabase CLI (`npx supabase`)

### 2. Clone & Install Dependencies

```bash
git clone https://github.com/Minhwritecode/Quiz-Game-MultyPlatform.git
cd Quiz-Game-MultyPlatform
npm ci
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Configure client environment variables in `.env.local` (leave Supabase keys empty to run in **Offline-First Mode**, or populate them for **Live Cloud Mode**):

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-or-publishable-key>

# Optional: Live GIF & Sticker search via GIPHY v1 API
EXPO_PUBLIC_GIPHY_API_KEY=<your-giphy-api-key>

# Optional: Release & Observability
APP_VARIANT=development
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=
EXPO_PUBLIC_SENTRY_DSN=

# Native clients and static web hosts can use a dedicated HTTPS API origin.
EXPO_PUBLIC_API_ORIGIN=
EXPO_PUBLIC_MUSIC_API_ORIGIN=
EXPO_PUBLIC_ALLOW_AI_ATTACHMENT_FALLBACK=false
```

Web clients use the current origin by default. Set `EXPO_PUBLIC_API_ORIGIN` for the API server when building static Pages or a native client. The production EAS profile specifies the existing API host. Use an HTTPS origin without a path. A separate music proxy can be configured with `EXPO_PUBLIC_MUSIC_API_ORIGIN`. On the music server, list approved web origins in `MUSIC_WEB_ORIGINS`, separated by commas. Keep the attachment fallback disabled unless the alternative provider is approved to receive extracted document text and images.

Run `npm run build:web` for a deployable PWA. For a subpath, set `EXPO_WEB_BASE_URL=/Papyrus` before the build. The finalizer stamps the worker and version file with the commit SHA or a local fingerprint, checks script paths and limits the initial scripts to 1.4 MB after gzip. The 3D runtime is loaded when a scene needs it.

> **Security Note**: Server-side keys (`GEMINI_API_KEY`, `OPENAI_COMPAT_API_KEY`, `STRIPE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) must **never** use the `EXPO_PUBLIC_` prefix. Store them in `supabase/.env.local` or your deployment provider's server environment.

### 4. Set Up Supabase (Cloud or Local)

```bash
# Use a disposable or staging project first. Review the target and pending files before applying.
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase migration list --remote
npx supabase db push --remote --dry-run
npx supabase db push --remote

# Upload Edge Function secrets and deploy functions
npx supabase secrets set --env-file supabase/.env.local
npx supabase functions deploy generate-questions
npx supabase functions deploy papybot
npx supabase functions deploy rag-ingest
npx supabase functions deploy billing-checkout
npx supabase functions deploy delete-account
npx supabase functions deploy send-user-notification-push
```

### 5. Run Locally (Web · iOS · Android)

```bash
npm start          # Interactive Expo launcher
npm run web        # Start Web app
npm run ios        # Run on iOS Simulator
npm run android    # Run on Android Emulator
```

---

## Docker & GitHub Container Registry (`papyrus-web`)

Pull and run the pre-built production container published by GitHub Actions:

```bash
docker pull ghcr.io/minhwritecode/papyrus-web:3.2.0
docker run -d -p 8080:80 --name papyrus-web ghcr.io/minhwritecode/papyrus-web:3.2.0
```

Or build locally with Docker Compose:

```bash
docker compose up -d --build
```

Then open http://localhost:8080.

---

## Quality Gates

Run the complete verification pipeline before committing or cutting a release:

```bash
./scripts/check_architecture.sh            # 1. AST Clean Architecture boundary check
npm run typecheck                          # 2. Strict TypeScript check (0 errors)
npm run lint -- --max-warnings 0           # 3. ESLint check (0 warnings/errors)
node --test scripts/release.test.cjs scripts/test-music-search.mjs scripts/web-release.test.cjs
npm test -- --ci --coverage                # 5. Jest suite with V8 coverage
npm run build:web                          # 6. Production web bundle and PWA checks
```

---

For SQL and local multi-client checks see [CI](.github/workflows/ci.yml). Never run disposable account fixtures against production.

## Project Documentation

- [Papyrus Live Web App (Vercel)](https://papyrus-lyart-five.vercel.app)
- [Papyrus UI/UX Prototype — Figma](https://www.figma.com/design/qdGvcsHXoTJcuq2NqsK9XS/Papyrus-UI-UX-Prototype?t=wiS4ZAcDfeWtDAkV-1)
- [System Architecture Overview](docs/architecture/overview.md)
- [Operations & Release Runbook](docs/release/RUNBOOK.md)
- [Running on Physical Devices (iOS & Android)](docs/release/RUN-ON-PHONE.md)

---

## License

Academic capstone and full-stack EdTech platform project developed for educational and product engineering demonstration purposes.
