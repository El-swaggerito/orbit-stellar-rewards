# Orbit home page design notes

The web app uses Tailwind 4 through `@tailwindcss/postcss`. The design tokens and component styles live in [globals.css](../web/app/globals.css), with no separate Tailwind theme file.

- Keep the [layout](../web/app/layout.tsx) main landmark, 91% shell (1170px maximum), hosted notice and mode footer. Reuse the [header](../web/app/header.tsx), its Lucide Orbit mark, wordmark, current-page underline and network badge.
- Use Arial, Helvetica and the system sans-serif fallback. Keep the tight heading tracking, uppercase `.eyebrow`, `.muted` captions and `.external` links.
- Keep the off-white page (#f6f8f5), ink (#152f2c), green (#086652), grey (#536a64) and dividers (#dbe4df). Use the merchant dashboard’s white `.panel` cards with 20px corners and the existing primary and outline controls with 12px corners.
- Reuse the [claim card](../web/app/claim/page.tsx) forest gradient (#0d4038 to #09604c), `.orbits` and lime gift (#d5fca1). Treat decorative icons as hidden from assistive technology. Keep motion optional and content visible without animation.
- Preserve visible keyboard focus. Check the shared header at the 780px and 520px breakpoints and allow a second navigation row on narrow phones.
