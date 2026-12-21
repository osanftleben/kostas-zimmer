# Kostas Zimmer – begehbare 3D-Szene

Nachbildung des Zimmers aus den beiden Fotos im Ordner, WebGL für PC und Handy.

## Anforderungen
1. **Bildzeit:** alle Frames < 17 ms bei Vollbild (Messung 1920x1080, ohne VSync)
2. **Ladezeit:** begehbar in < 5 s

## Stack
Vite + TypeScript + Three.js (WebGL2), kein Framework.

## Struktur
- `src/main.ts` – Renderer, Schleife, indirektes Licht, Messmodus (`?perf`)
- `src/room.ts` – Raum, Möbel, Lichter
- `src/textures.ts` – prozedurale Texturen
- `src/controls.ts` – Maus/WASD und Touch
- `src/perf.ts` – Frame- und Ladezeit-Messung, Budgets

## Projektprüfung (vor „fertig“ ausführen)
1. `npm run check` – Typprüfung und Build, muss fehlerfrei sein.
2. Performance: `npm run build`, dann `npm run preview -- --port 4180` und `http://localhost:4180/?perf` öffnen.
   Ergebnis oben links, in der Konsole und in `window.__perf`; muss `pass: true` liefern.
   Gemessen werden 600 Frames direkt hintereinander (Arbeitszeit inkl. GPU-Sync, ohne VSync/Compositing).

## Veröffentlichung
**Nur pushen (main und gh-pages), wenn der Nutzer es ausdrücklich sagt.**

GitHub Pages aus Branch `gh-pages` (ohne Workflow, Token hat keine `workflow`-Berechtigung):
`npm run build`, Inhalt von `dist/` plus leere `.nojekyll` als einzelnen Commit auf `gh-pages` pushen.
URL: https://osanftleben.github.io/kostas-zimmer/

## Server
- Nur den Preview-Server (Port 4180) verwenden, keinen Dev-Server. Nach jeder Änderung `npm run build` und die Seite neu laden.
- Nach der Arbeit den Preview-Server beenden.
- Nur **ein** Browser-Tab mit der Szene offen.
