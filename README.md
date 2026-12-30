# Karteikarten

Web-App, mit der Schüler mit Karteikarten lernen. Die Karten erstellt eine Lehrkraft mit Claude aus einem Hefteintrag.

App öffnen: https://alexr125a.github.io/karteikarten/

**Lehrkraft** (Seite „So erstellst du Karteikarten“): Auftrag kopieren, mit dem Hefteintrag an Claude geben, Karten prüfen und als Link oder Datei an die Klasse weitergeben.

**Schüler:** Link öffnen oder Datei in die App laden und lernen.

Zum Ausprobieren liegt `beispiel.txt` bei.

## Funktionen

- Lernen mit fünf Fächern: umdrehen, tippen oder wischen, letzte Antwort zurücknehmen
- Quiz mit vier Antworten
- Testtermin: jede Karte kommt vorher noch einmal dran
- Tagesübersicht und Lernserie über alle Stapel
- Stapel als Link oder Datei weitergeben (die Karten stecken im Link selbst, es gibt keinen Server)
- Sicherung mit Lernstand speichern und laden

## Dateiformat

```
# Titel
Fach: Biologie

## Unterthema
F: Frage
A: Antwort
```

Auch gewöhnliche Zusammenfassungen mit „Begriff: Erklärung“, Tabellen oder Überschriften werden erkannt, ebenso JSON.

## Technik

HTML, CSS und JavaScript ohne Framework und ohne Bau-Schritt. Karten und Lernstand bleiben im Browser des Geräts (`localStorage`), es gibt keinen Server und keine Konten.
