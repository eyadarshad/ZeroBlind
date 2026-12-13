---
version: "2.0"
name: HSP-Light-Clay-Design-System
synthesizedFrom:
  - awesome-design-md/clay
  - awesome-design-md/claude
  - awesome-design-md/palantir
  - taste-skill-2.5.1
  - vercel-web-design-guidelines
description: "Warm stoneware and terracotta-clay light design system for Hardened Server Platform (HSP). Built on a 4-step ceramic surface ladder (Kaolin #FAF8F4 → Bisque #F3EFE7 → Pressed Sandstone #ECE5D8 → Kiln White #FFFFFF cards) with Iron-Oxide ink (#181614),Fired Terracotta primary actions (#B85032), mineral-pigment semantic states, recessed Kiln-Charcoal CLI blocks (#1D1B18), custom geometric CAD vector glyphs, and expository technical prose."

colors:
  canvas: "#FAF8F4"
  canvas-alt: "#F3EFE7"
  surface-card: "#FFFFFF"
  surface-stone: "#ECE5D8"
  surface-kiln: "#1D1B18"
  hairline: "#DDD5C7"
  hairline-strong: "#C2B6A3"
  ink: "#181614"
  body: "#3D3833"
  muted: "#696158"
  subtle: "#8A8075"
  terracotta: "#B85032"
  terracotta-hover: "#9B3F24"
  terracotta-tint: "#F9ECE7"
  on-terracotta: "#FFFFFF"
  mineral-ok: "#236B48"
  mineral-ok-bg: "#E7F3EC"
  mineral-warn: "#945D14"
  mineral-warn-bg: "#FBF2E1"
  mineral-err: "#B33229"
  mineral-err-bg: "#FCEBE9"
---

# HSP Light Clay Design System (`DESIGN.md`)

## 1. Color Theory: Stoneware Neutrals & Mineral Clay Pigments

- **Warm Analogous Base (92% of viewport):** Kaolin (`#FAF8F4`), Bisque (`#F3EFE7`), and Pressed Sandstone (`#ECE5D8`) eliminate the harsh blue-light glare of `#FFFFFF` SaaS dashboards while giving `#FFFFFF` ceramic data cards crisp natural lift via `1px solid #DDD5C7` limestone borders.
- **Single Chromatic Action (`#B85032` Fired Terracotta):** Used strictly for primary buttons, active segment indicators, `:focus-visible` keyboard rings, and selected table rows (`4.92:1` WCAG AA contrast against white text).
- **Split-Complementary Mineral Semantics:** Malachite/Celadon (`#236B48`) for verified cryptographic/SELinux states, Raw Ochre (`#945D14`) for time-bounded waivers, and Red Iron Oxide (`#B33229`) for failed stock controls or dropped lateral probes.
- **High-Contrast Kiln Terminal (`#1D1B18`):** Reserved exclusively for reproducible shell/CLI snippets (`CodeTerminal`), matching editorial warm-light engineering documents (`claude/DESIGN.md`).

## 2. Expository Writing & Iconography Rules

1. **Expository Inverted Pyramid:** Every section states (a) the concrete mechanism, (b) the failure mode it prevents, and (c) how an auditor verifies it. No slogans, no metaphors, no emojis.
2. **Custom Orthogonal CAD Vector Icons (`TechnicalIcons.tsx`):** Generic stock icon packs (`lucide-react`) and emojis are prohibited. All icons are bespoke `20x20` geometric schematic SVGs with explicit `aria-hidden="true"`.
3. **DRY Software Engineering:** Shared hooks (`useCopyToClipboard`) and composable primitives (`SectionHeader`, `CodeTerminal`, `StatusBadge`, `SurfacePanel`) eliminate duplicated state and keep the production JS bundle lean.
