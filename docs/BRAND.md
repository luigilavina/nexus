# Unfoldd visual identity

Use **Unfoldd** in product copy and accessible names. Use the lowercase **unfoldd.** wordmark as supplied in the visual identity guide. The shared wordmark uses the original lettering from page 7 and takes the foreground color of its placement. The browser icon uses the same wordmark on a cream tile.

| Role | Color |
| --- | --- |
| Primary brand color | `#308589` |
| Feature background | `#174C4E` |
| Light canvas | `#FFFAF4` |
| Dark canvas | `#2A2727` |
| Dark accent and action | `#45B7BC` |
| Light theme solid action | `#246E71` |
| Brand text on light surfaces | `#205B5D` |
| Brand text on dark surfaces | `#A9E1DC` |

The palette on page 5 of the updated visual identity guide lives in [the web stylesheet](../apps/web/app/globals.css). Use the exact primary teal in light theme artwork and feature borders, and the exact dark accent in dark theme artwork, the wordmark, focus indicators, and primary actions. Pair dark accent buttons with charcoal text. Use cream text on deep teal feature panels. The primary teal on cream has approximately 4.18:1 contrast, so small text uses a higher-contrast pairing. Status colors keep their text labels.

Place the owner-provided `Garet-Book.otf` and `Garet-Heavy.otf` in `apps/web/public/fonts/garet/` before starting local development. When both files are present, the web app serves them as weights 400 and 800. Without the files, the type stack uses installed Garet or falls back to Century Gothic, Aptos, or the system sans serif. The font binaries are ignored by Git. Provision web-authorized files separately before building a public deployment. Verify accents and monetary numerals when changing the fonts.

The landing tagline is “Produtividade sem pressa.” in Portuguese and “No rush to be productive.” in English. The guide and its presentation photography are source references. The application uses the wordmark without a separate symbol.

Existing storage keys and internal Nexus identifiers remain stable so users keep their workspace, language, and theme preferences.
