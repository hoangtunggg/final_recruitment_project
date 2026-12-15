# HireReady design system

The current product direction uses blue #1D4ED8 and Inter, as explicitly approved in the final product request (15 December 2026). Preserve reusable components, pill buttons, light/dark themes, routes and behavior. UI text is Vietnamese first with an English toggle. The historical teal/Overpass palette is superseded for current product UI.

## Tokens

Defined in `tailwind.config.js` (static scales) and `src/index.css` (theme variables, `:root` / `.dark`). Prefer the semantic classes: they flip with the theme, so no `dark:` variant is needed.

| Role | Tailwind class | Light | Dark |
| --- | --- | --- | --- |
| Brand accent | `primary-500` / legacy `brand-teal` | `#3B82F6` | `#3B82F6` |
| Filled button background | `primary-600` (`bg-primary` default) | `#1D4ED8` | `#1D4ED8` |
| Primary action text | `text-primary-text` | `#1D4ED8` | `#93C5FD` |
| Tint | `bg-tint` / `primary-50` | `#EFF6FF` | `#172554` |
| Tint border | `border-tint-line` | `#BFDBFE` | `#1E40AF` |
| Page background | `bg-canvas` | `#F8FAFC` | `#0F172A` |
| Surface | `bg-surface` | `#FFFFFF` | `#1E293B` |
| Primary text | `text-ink` | `#0F172A` | `#F8FAFC` |
| Secondary text | `text-muted` | `#475569` | `#CBD5E1` |
| Border | `border-line` / `border-line-strong` | `#CBD5E1` / `#94A3B8` | `#475569` / `#64748B` |
| Success text | `text-success` | `#15803D` | `#8AC43F` |
| Warning text | `text-warning` | `#B45309` | `#F5901D` |
| Error text | `text-danger` | `#DC2626` | `#FF7A77` |
| Focus ring | `:focus-visible`, `shadow-focus` | `#1D4ED8` | `#60A5FA` |

Top-bar accent colours are decorative, never the only signal: red, orange, green and blue. The legacy `brand-teal` token now maps to blue #3B82F6. Semantic status text uses the palette in the table above.

Legacy `blue-*` utilities alias the primary blue scale. Write new code with `primary-*` and semantic tokens. `bg-primary` is #1D4ED8 (`primary-600`).

Use `primary-600` for filled buttons with white text. Evaluate foreground/background pairs in both themes; body text targets at least 4.5:1 contrast.

## Typography and spacing

Inter (weights 400-800, Vietnamese glyphs loaded in `index.html`), then system sans-serif when offline. Body is 16px / 1.5. Page titles 30-40px weight 800, card titles 20-28px bold, secondary labels 14px. Avoid tiny status labels and truncated titles where wrapping is possible.

4px spacing scale: 4, 8, 12, 16, 24, 32, 40, 48. Page gutters 16px mobile, 24px tablet, 32px desktop; content max width `max-w-7xl` (1280px). Radii: controls `rounded-control` 6px, cards `rounded-card` (12px 12px 6px 12px), buttons and badges `rounded-pill` (70px). Cards retain offset shadows using blue tint tokens in both themes.

## Components (`src/components/ui`)

Import from `src/components/ui`: `Button`, `Card`, `Badge`, `StatusBadge`, `TopBar`, `PageHeader`, `Input`, `Textarea`, `Select`, `Spinner`, `EmptyState`, `Brand`, `cx`. Also `LanguageToggle` and `ThemeToggle` in `src/components/common`.

- Buttons: pill, 44px (`md`), one clear primary action per region; visible hover, pressed, disabled, loading and keyboard focus states. Variants: primary, outline, ghost, danger, link.
- Inputs: persistent visible label, 44px height, error text adjacent to the field (`role="alert"`), hint text, primary border and soft ring on focus.
- Cards: `Card` with tone default / tint / grey; whole-card links use `interactive`.
- Badges: pill, text always accompanies colour; `StatusBadge` translates and colours API enum values without changing them.
- Navigation: sticky header with the 5-colour `TopBar`; the active link has a tint pill plus `aria-current`; mobile controls (language, bell, menu) stay one tap away.
- Tables: readable headers, clear row boundaries, responsive overflow, explicit loading/empty/error states (`Spinner`, `EmptyState`).
- Dashboards: compact KPI cards, status badges, tables, section headings; avoid nested cards and decorative effects.
- Feedback: skeletons while loading, a specific recovery action on errors, an actionable empty state, restrained success confirmation.
- Icons: reuse `react-icons` with consistent size; decorative icons are `aria-hidden`.

## Responsive and accessibility

Review at 390, 768, 1024 and 1440px widths. On mobile, place search and job results early; allow filters to wrap or stack; no horizontal page overflow. Touch targets are at least 44px where practical (40px for compact `sm` controls). Preserve keyboard tab order and visible focus rings; do not depend on colour alone or hover-only interaction. `prefers-reduced-motion` is honored globally in `index.css`.

## Language (i18n)

`react-i18next`, default `vi`, fallback `en`, stored in `localStorage.lang`, mirrored on `<html lang>`. Dictionaries live in `src/i18n/locales/{vi,en}/<namespace>.json`: common, public, auth, candidate, interview, employer, admin. Use `useTranslation("<ns>")`; API enum values are translated for display only (`useEnumLabel`, `StatusBadge`), never changed in requests. Vietnamese copy is natural, with diacritics. Dates and numbers use `useLocale()` (`vi-VN` / `en-US`).

## Theme rules

The light theme is the visual baseline. Class-based dark mode via `ThemeContext` stays. Every semantic token has a dark value; do not invert images, reuse light shadows blindly, or assume light-mode contrast holds in dark mode.
