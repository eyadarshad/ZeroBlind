---
version: "1.0"
name: Hardened-Server-Platform-Design-System
synthesizedFrom:
  - awesome-design-md/linear.app
  - awesome-design-md/palantir
  - awesome-design-md/apple
  - awesome-design-md/vercel
  - taste-skill-2.5.1
  - vercel-web-design-guidelines
description: "Industrial systems-engineering and forensic control-plane design language for Hardened Server Platform (HSP). Built on a near-black carbon surface ladder (#08090a → #0f1114 → #15181d → #1b1f26) with 1px structural hairlines (#22262e), decimal-indexed editorial sections (/0.1 – /0.5), sentence-case negative-tracked typography, tabular monospace telemetry, and a single functional Action Blue (#0071e3) interactive accent. Zero decorative gradients, zero violet/lavender AI glows, zero cursor-spotlight cards, zero scroll-jacking."

colors:
  canvas: "#08090a"
  canvas-alt: "#0c0e11"
  surface-1: "#101317"
  surface-2: "#161a20"
  surface-3: "#1d222a"
  hairline: "#232830"
  hairline-strong: "#323944"
  ink: "#f3f4f6"
  ink-muted: "#c2c8d1"
  ink-subtle: "#858e9c"
  ink-tertiary: "#586170"
  action: "#0071e3"
  action-hover: "#147ce5"
  link-on-dark: "#2997ff"
  on-action: "#ffffff"
  status-ok: "#2ea043"
  status-warn: "#d29922"
  status-err: "#f85149"

typography:
  display-hero:
    fontFamily: "'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "clamp(34px, 4.2vw, 54px)"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.035em"
  section-title:
    fontFamily: "'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "clamp(24px, 2.4vw, 32px)"
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: "-0.024em"
  panel-title:
    fontFamily: "'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: "-0.014em"
  body:
    fontFamily: "'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "-0.008em"
  body-sm:
    fontFamily: "'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0"
  index-mono:
    fontFamily: "'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.02em"
  telemetry-mono:
    fontFamily: "'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, Menlo, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0"

rounded:
  xs: "4px"
  sm: "6px"
  md: "10px"
  pill: "9999px"

spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"
  section: "88px"
---

# HSP Design System (`DESIGN.md`)

## 1. Visual Thesis & Anti-Slop Mandate

Hardened Server Platform (HSP) is security and forensic infrastructure for Rocky Linux 9 clusters. The UI is a **read-only engineering console and audit workbench** served over an authenticated SSH bastion tunnel (`127.0.0.1:9443`), never a SaaS hype brochure.

### Strictly Banned ("AI Slop" Tells)
1. **No violet, purple, magenta, or neon cyan atmospheric glows** (`taste-skill` §6: OKLCH 270–330° banned).
2. **No cursor-tracking radial spotlight cards** (`linear.app`: hierarchy comes exclusively from the 4-step carbon surface ladder + 1px hairlines).
3. **No `<Sparkles />` icons, rainbow gradient headline text, or bouncing "Scroll down" arrows.**
4. **No `rounded-3xl` consumer bubble cards** — structural frames use `10px` (`--r-md`), controls/inputs/buttons use `6px` (`--r-sm`), inline data chips use `4px` (`--r-xs`).
5. **No scroll-triggered card fade-ins, parallax columns, or `transition: all`.** Motion is restricted to crisp state transitions (`transform`, `opacity`, explicit color properties) and pauseable schematic flow indicators that honor `prefers-reduced-motion: reduce`.
6. **No vague marketing copy** ("seamless", "next-generation", "supercharge", "Learn more"). Every heading names a concrete system noun; every button is a verb + object (`Inspect Flight Recorder`, `Run Anomaly Scan`, `Copy Drill Command`).

## 2. Surface & Elevation Ladder

| Level | Background | Border | Purpose |
| :--- | :--- | :--- | :--- |
| **0 — Canvas** | `#08090a` / `#0c0e11` | `1px solid #232830` band rules | Page floor; full-bleed alternating section bands |
| **1 — Panel** | `#101317` | `1px solid #232830` | Primary `app-frame` workbenches, tables, terminal ledgers |
| **2 — Raised** | `#161a20` | `1px solid #323944` | Selected role nodes, active segmented tabs, command bars |
| **3 — Control** | `#1d222a` | `1px solid #323944` | Hovered secondary buttons, active filter controls |
| **Focus Ring** | — | `2px solid #0071e3` (`offset: 2px`) | Immediate `:focus-visible` keyboard ring (never animated) |

## 3. Editorial Indexing & Typography
- **Decimal Section Indices (`/0.1` – `/0.5`):** Inherited from Palantir's technical dossier grammar; announces structured engineering sections aligned to a strict `1280px` max-width container with equal horizontal gutters (`24px` mobile, `40px` desktop).
- **Two-Tone Declarative Headings:** Sentence-case primary statement in `--ink` (`#f3f4f6`), optionally paired with a full-stop-separated secondary factual sentence in `--ink-subtle` (`#858e9c`).
- **Tabular Monospace Data:** Every IP address, port, SHA-256 digest, XCCDF rule ID, entropy bit score, Z-score, and UTC timestamp uses `--telemetry-mono` with `font-variant-numeric: tabular-nums` and `translate="no"`.

## 4. Accessibility & Web Interface Guidelines (`vercel/web-design-guidelines`)
- First child of `<body>` is `<a class="skip-link" href="#main-content">Skip to main content</a>`.
- Fixed `56px` opaque header (`#08090a` + `1px` bottom hairline); every anchored `<section>` carries `scroll-margin-top: 72px`.
- Minimum `40px`–`44px` interactive hit targets (`touch-action: manipulation`).
- Semantic `<table>` with `<th scope="col">` for OpenSCAP XCCDF evidence comparisons; `<label htmlFor>` on all form inputs; `aria-live="polite"` on dynamic status/chat regions; explicit pause toggle on continuous schematic pulses.
