# ShiftPulse — Autonomous Maintenance & Incident Log-Triage Agent

ShiftPulse turns messy WhatsApp-style shift handover notes, plain-text logs, and `.csv` equipment exports into prioritized incident triage so critical hazards and impending equipment failures never stay buried inside routine updates.

## Key Features
- **3-Way Log Ingestion:** Drag-and-drop or upload `.csv` / `.txt` files (`FileReader` API), paste raw WhatsApp/shift logs, or click **Load Messy Shift Log Sample** to load 9 realistic mixed plant notes.
- **Autonomous Triage & Filtering:** Extracts distinct incidents, classifies **Critical**, **Warning**, and **Routine** severity, tags affected root components/departments, and supports severity filtering & sorting.
- **Severity Breakdown Chart:** Dynamic Chart.js bar chart updating live as logs are triaged.
- **Interactive Shift Action Checklist:** Prioritized action items with persistent checkboxes, completion styling, and 1-click reset.
- **Supervisor Handover Summary & Export:** Structured handover brief grouped by urgency with **1-Click Copy** and **Download `.txt`**.

## Dual-Mode AI Engine
- **Instant Demo Mode (Zero-Key Default):** Works immediately out of the box using an in-browser deterministic rule/keyword + pattern extractor.
- **Live Gemini 2.5 Flash Mode:** Click **API Key** in the header to save a Google Gemini API key in `localStorage`. ShiftPulse calls `gemini-2.5-flash` for structured JSON incident extraction and automatically falls back to Instant Demo Mode if a request fails or no key is set.

## Strict File & Size Guardrail
- Contains **only** 3 files: `index.html`, `app.js`, and `README.md` (no `package.json`, `node_modules`, or local assets).
- Total repository size is well under 150 KB; Tailwind CSS, Lucide Icons, and Chart.js load via CDN.

## GitHub Pages Deployment
1. Push `index.html`, `app.js`, and `README.md` to the `main` branch.
2. In repository **Settings → Pages**, set Source to **Deploy from a branch** (`main` / `/ (root)`).