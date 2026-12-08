# Stunden – Zeiterfassung für den Nebenjob

Eine kleine Web-App fürs Handy: Schichten eintragen, Lohn und Trinkgeld sehen, die Minijob-Grenze im Blick behalten und einen Stundenzettel exportieren.

## Funktionen

- Schicht mit Datum, Beginn, Ende, Pause, Trinkgeld und Notiz eintragen. Schichten über Mitternacht werden richtig gerechnet.
- Monatsübersicht mit Arbeitszeit, Lohn, Trinkgeld und Gesamtverdienst. Wischen oder Pfeile wechseln den Monat.
- Minijob-Balken: wird ab 90 % orange und über der Grenze rot. Trinkgeld zählt nicht mit, weil es steuer- und abgabenfrei ist.
- Stundenlohn wird pro Schicht gespeichert. Eine Lohnerhöhung ändert alte Schichten also nicht.
- Export des Monats als CSV (für Excel) und als PDF-Stundenzettel mit Unterschriftsfeldern.
- Backup als JSON-Datei speichern und wieder laden.
- Läuft offline und lässt sich wie eine App auf den Startbildschirm legen.

Die Daten liegen nur im Browser des Geräts (localStorage). Deshalb ab und zu ein Backup machen.

## Lokal testen

```powershell
node dev-server.js
```

Dann http://localhost:5173 öffnen.

## Aufs Handy bringen (GitHub Pages, kostenlos)

1. Auf github.com ein neues **öffentliches** Repository anlegen, z. B. `stunden-app`.
2. Alle Dateien dieses Ordners hochladen (außer `.claude` und `dev-server.js`, die stören aber auch nicht).
3. Im Repository unter **Settings → Pages** bei „Branch“ `main` und `/ (root)` wählen und speichern.
4. Nach ca. einer Minute ist die App unter `https://<dein-name>.github.io/stunden-app/` erreichbar.
5. Auf dem Handy öffnen:
   - **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
   - **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.

Der Code ist öffentlich, deine eingetragenen Stunden aber nicht: Die bleiben nur auf deinem Handy.

## Updates

Nach Änderungen an den Dateien in `sw.js` die Zahl in `CACHE = 'stunden-v1'` erhöhen und neu hochladen. Die App holt sich die neue Version beim nächsten Öffnen mit Internet.
