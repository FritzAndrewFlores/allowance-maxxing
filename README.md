# Allowance Maxxing

An offline-first, installable personal finance PWA built with **React 19, Vite 8, TypeScript, Tailwind CSS v4, and Firebase**. Designed with a minimalist Neobank interface for tracking Philippine Peso (`₱`, `Asia/Manila`) cash, e-wallets, bills/dues, lent money receivables, and AI-assisted budgeting across desktop and mobile.

**Live App:** [allowancemaxxing.web.app](https://allowancemaxxing.web.app)

---

## Key Features

### Core Money Management
- **Dual-Wallet Tracking (Cash & E-Wallet):** Separate real-time balances for physical Peso cash and digital wallets (GCash, Maya, Bank) with 1-tap transfers and silent balance adjustments.
- **Standalone Lent Money (Receivables) Hub:** Dedicated page featuring a Hero Receivables card (*Total Unpaid*, *Expected Balance If Collected*, recovery progress bar), smart grouping **By Person** (with Flat toggle), partial repayment progress bars & timelines, and **1-tap Copy Reminder** messages for Messenger/SMS.
- **Subscriptions & Dues:** Track recurring bills, one-time dated fees, and flexible no-due-date payables across *This Month*, *Next Month*, and *All Dues*, with swipe-to-pay, partial installments, and browser/FCM reminders.
- **Transactions Ledger:** Full-text search, category/wallet/type/date-range filters, swipe-to-edit/delete on mobile, and instant undo toasts.
- **Interactive Charts & Analytics:** Segmented category donut charts (*Expenses*, *Income*), weekly cashflow comparisons, and actual-vs-projected balance timelines powered by Recharts.

### AI & Smart Tools
- **FritzGPT AI Financial Assistant:** Draggable 3D floating orb with maximize/minimize morph animation, voice-to-text input, live financial context, and action proposals (add/edit/delete transactions, adjust balances, manage dues/loans, switch themes) backed by cloud models (OpenRouter / Gemini) and on-device offline models (`@huggingface/transformers`).
- **Smart Receipt & Cash Scanner:**
  - *Receipt / Screenshot AI OCR:* Extract amounts, merchants, categories, and wallets from GCash, Maya, bank screenshots, and paper receipts — with **live foreign-currency auto-conversion to PHP (`₱`)**.
  - *100% Offline Cash Detector:* On-device YOLO ONNX (`onnxruntime-web`) Philippine Peso bill & coin scanner.
- **Smart Voice & Text Quick Log:** Natural-language English/Taglish expense & income parser with offline Whisper speech recognition.
- **Finance-Aware Calculator:** Color-coded keypad with inline *Money*, *Lent*, and *Dues* reference drawers (including previous/next month dues) and 1-tap hand-off to *Log Expense* / *Log Income*.

### Design, Themes & Performance
- **Curated 6-Theme Neobank Suite (+ Auto):** *Neobank Obsidian* (default), *Midnight Cobalt*, *Obsidian Gold*, *Neobank Mint*, *Nordic Slate*, and *Warm Sand* — all with WCAG AA+ contrast, GPU-composited flowing ambient gradients, and a 1-tap Dark/Light toggle.
- **Offline-First PWA:** Multi-tab Firestore offline persistence, Workbox runtime caching with instant single-refresh deploy updates, privacy mode balance masking, and full JSON Backup/Restore + CSV export.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19 (React Compiler), TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts |
| **Backend & Hosting** | Firebase Auth (Google Sign-In), Cloud Firestore (per-user security rules), Firebase Hosting, FCM |
| **On-Device AI / ML** | `onnxruntime-web` (YOLO Peso Detector), `@huggingface/transformers` (Offline LLM & Whisper STT) |
| **PWA & Quality** | `vite-plugin-pwa` (Workbox), Vitest (`68` unit tests), Oxlint (`0` warnings/errors) |

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Firebase web app config:
```bash
cp .env.example .env.local
```

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_VAPID_KEY=... # optional, for background FCM push notifications
```

### 3. Firebase Configuration
1. Enable **Google Sign-In** under *Firebase Console → Authentication → Sign-in method*.
2. Create a **Cloud Firestore** database and deploy [`firestore.rules`](./firestore.rules) so each user can only read/write their own `users/{uid}/**` documents.

### 4. Run Locally
```bash
npm run dev
```

---

## Scripts

```bash
npm run dev       # Start Vite dev server
npm test          # Run Vitest unit test suite
npm run lint      # Run Oxlint static analysis
npm run build     # Type-check (tsc -b) and build production PWA bundle
npm run preview   # Preview production build locally
```
