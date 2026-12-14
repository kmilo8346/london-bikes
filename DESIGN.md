# DESIGN.md

Visual conventions derived from the Figma mockups. Follow these when
building or modifying any view — don't eyeball weights/colors per file.

## Design reference

Figma mockup exports live in the repo:
`diseno-figma/*.png`

| File | Screen |
|---|---|
| `explorador_estaciones.png` | Map + station list (index) |
| `inicio_session.png` | Login / sign up (`/auth`) |
| `planificar_viaje.png` | Trip planner, origin picker |
| `planificar_viaje_resultados.png` | Trip results |
| `cerca_de_casa.png` | Near-home view |
| `configurar_casa.png` / `editar_casa.png` | Home address settings |

Always open the relevant mockup before building a view.

## Typography

The design runs **one weight heavier** than browser/component defaults —
Nunito reads light. Standardized globally:

- **Base text: 500** — `body { font-weight: 500 }` in `app/assets/css/main.css`.
  Do not use `font-normal` for body copy.
- **Buttons: bold** — `ui.button.slots.base = 'font-bold'` in `app.config.ts`
  (applies to every `UButton`; per-instance classes still override).
- **Form labels: bold** — `ui.formField.slots.label = 'font-bold'`.
- **Tabs: active tab bold** — `ui.tabs.slots.trigger` in `app.config.ts`;
  inactive tab is `font-semibold text-highlighted` (dark navy, not muted gray).

Per-role classes (apply in templates):

| Role | Classes | Examples |
|---|---|---|
| Page/section titles | `font-extrabold text-highlighted` | "Bienvenido", "Estaciones en Londres" |
| Card/item titles | `font-bold text-highlighted` | Station names, "River Street" |
| Interactive text links | `font-semibold text-highlighted` | "Volver al mapa", header "Iniciar sesión" |
| Inline accent links | `font-bold text-primary underline` | "Crear cuenta" in auth footer |
| Secondary/helper text | `text-muted` / `text-dimmed` (weight stays 500) | "Todas las estaciones", "Disponibilidad ilustrativa" (italic) |

## Colors

- Brand/teal = `primary` (`brand` palette in `main.css`, teal-500/600 range).
- Dark navy text = `text-highlighted` (design's near-black navy).
- Primary actions: `UButton color="primary"` solid; secondary: `variant="outline"`;
  tertiary nav links: `variant="link" color="neutral"` + `text-highlighted`.

## Layout patterns observed

- **Mobile-first**: build every screen and component mobile-first (base styles
  for mobile viewports, scaling up with `sm:`/`md:`/`lg:` breakpoints).
- Shared `AppHeader` on every screen; hide auth buttons on `/auth`
  (`<AppHeader hide-auth />`). Logo links to `/`. On mobile (`< sm`), guests
  see a single "Entrar" button and authenticated users see avatar + dropdown
  (email moves inside the dropdown).
- Private layout (`app/layouts/private.vue`): on mobile (`< md`), navigation
  opens in a left `USlideover` triggered from the header `#leading` menu
  button; on `md:` and up, it renders as a fixed `w-56` left sidebar.
- Cards: `rounded-xl border border-default`; selected state
  `border-primary bg-primary/5`.
- Sidebar + map split on map screens; auth/forms centered `max-w-sm`.
- Forms: direct on white background (no card chrome), inputs without
  leading icons, password fields get an eye toggle.
- i18n: all copy in `es.json`/`en.json`; `@` in messages must be escaped
  as `{'@'}` (vue-i18n linked-message syntax).
