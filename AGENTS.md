# Project instructions — BOL CHAAL

BOL CHAAL is a Bun HTTP server (`server/index.js`) with a `bun:sqlite` database
(`server/db.js`) and a dependency-free vanilla ES-module frontend in `public/`.
There is no build step and no `node_modules`.

Hard project rules:

- All colours, font families and `--font-scale` live in `public/css/theme.css` only.
  `public/css/app.css` holds shape, shadow and layout with sizes in `rem`.
- Keep the existing design language. Do not redesign or restyle screens that were not asked for.
- Zero cost and zero new dependencies; no paid APIs, no payment provider.
- Human recordings always beat device voice, and device voice is always labelled
  "Device voice · not a human recording".

## Design skills (UI/UX Pro Max)

Design intelligence is installed under `.agents/skills/`. Read the matching `SKILL.md`
in full before starting UI work; each one carries its own references, data and scripts.

| Skill | Path | Use it for |
| --- | --- | --- |
| ui-ux-pro-max | `.agents/skills/ui-ux-pro-max/SKILL.md` | Primary: UI/UX rules, styles, palettes, font pairings, UX guidelines, charts, icons, motion, stack guidance |
| ui-styling | `.agents/skills/ui-styling/SKILL.md` | Component/styling patterns, accessible widgets, theming |
| design-system | `.agents/skills/design-system/SKILL.md` | Token architecture (primitive → semantic → component), component specs |
| design | `.agents/skills/design/SKILL.md` | Logo, icon, corporate identity, banners, social images, mockups |
| brand | `.agents/skills/brand/SKILL.md` | Brand voice, visual identity, brand consistency |
| slides | `.agents/skills/slides/SKILL.md` | HTML presentations |
| banner-design | `.agents/skills/banner-design/SKILL.md` | Banners and hero art for ads/social/web |

How to use it:

1. Any task about how something looks, feels, moves or is interacted with starts by reading
   `.agents/skills/ui-ux-pro-max/SKILL.md`, and follows its priority order (accessibility,
   touch/interaction, performance, style, layout, typography/colour, animation, forms,
   navigation, charts).
2. Route brand/logo/banner/slide/token work to the specific skill above instead of the
   general one.
3. Searchable reference data is plain CSV in `.agents/skills/ui-ux-pro-max/data/`
   (`styles.csv`, `colors.csv`, `typography.csv`, `google-fonts.csv`, `ux-guidelines.csv`,
   `products.csv`, `ui-reasoning.csv`, `landing.csv`, `charts.csv`, `icons.csv`,
   `motion.csv`, `app-interface.csv`, `react-performance.csv`). Filter them with `rg` when
   you need a specific match.
4. The bundled `scripts/search.py` search engine needs Python 3, which is **not installed on
   this machine** (`py -3` is only the Microsoft Store alias). Do not call it; read the CSVs
   in `data/` directly (the other skills also ship `references/` files), or ask before
   installing Python.
5. Treat skill output as recommendations. Where they disagree with the rules above
   (single theme file, current look, no dependencies), the project rules win.
