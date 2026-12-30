# BriCode

[English](README.md) | **Deutsch**

BriCode ist eine visuelle Programmierumgebung mit Bildern statt Text. Kinder stellen am
Tablet Programme aus Bildkacheln zusammen und steuern damit echte Motoren, Lichter und Töne
an ESP32, Arduino und M5Stack.

Gedacht ist es für Kinder ab etwa 5 Jahren, die noch nicht lesen können: Mengen statt Zahlen
und eine wählbare Altersstufe, die mit dem Kind mitwächst. ScratchJr bewegt Figuren auf dem
Bildschirm, BriCode steuert ein echtes Gerät. Der Editor ist eine Webseite, die das Gerät
ohne Internet und ohne Konto ausliefern kann.

![Der Editor auf einem Tablet: oben eine Kette aus Bildkacheln, unten die Kacheln zur Auswahl](docs/images/level1/drive.png)

BriCode ist an kein Produkt gebunden. Ein Gerät beschreibt, was es hat (Motoren, Lichter,
Sensoren, Tasten), und der Editor baut die passenden Kacheln. Programme laufen auf dem
Gerät, nicht im Browser.

Die englische Fassung ist die Hauptfassung. Die übrige Dokumentation gibt es nur auf
Englisch.

| Teil | Was es ist |
|---|---|
| `spec/` | Verträge: Programmformat, Gerätemanifest, Laufzeit-API, gemeinsame Testvektoren |
| `src/` | Engine: C++-Interpreter für Mikrocontroller (Arduino und PlatformIO), ohne Abhängigkeit von Hardware |
| `web/` | Editor und Simulator für Tablets, vom Gerät ausgeliefert oder eigenständig betrieben |

Erster Nutzer: [BriNode](https://github.com/britronic-builds/brinode), das LEGO-Züge mit
einem M5Stack steuert.

LEGO® ist eine Marke der LEGO Gruppe, die dieses Projekt weder sponsert noch autorisiert
oder unterstützt.

Stand: Die Verträge in [spec/](spec/README.md) sind festgelegt. Die Engine führt Programme
der Stufen 1 und 2 aus. Der Editor ([web/](web/README.md)) hat Stufe 0 (direkte Steuerung
ohne Programme), Stufe 1 (Bilderkette), Stufe 2 (Wenn-Dann) und den Elternbereich. Stufe 3
und der Simulator fehlen noch. Siehe [docs/roadmap.md](docs/roadmap.md) und
[docs/STATUS.md](docs/STATUS.md).

## Entwicklung

```sh
cd tools/check-spec && npm ci && npm run check   # Schemas, Beispiele, Vektoren
cd web && npm ci && npm run format:check && npm run lint && npm test
cd web && npm run dev                            # Editor im Browser, ohne Gerät
cd web && npm run test:e2e                       # Browser-Tests
pio test -e native                               # Host-Tests
```

## Die Engine verwenden

Die Bibliothek funktioniert mit PlatformIO und der Arduino IDE und braucht
[ArduinoJson](https://arduinojson.org) 7 sowie einen Compiler für C++14 oder neuer.
Implementiere `bricode::Host`, beschreibe dein Gerät in einem Manifest und rufe `tick()`
aus deiner Schleife auf. [examples/BlinkStory](examples/BlinkStory/BlinkStory.ino) zeigt
das alles mit einer LED und einer Taste; die API ist in
[src/bricode/engine.h](src/bricode/engine.h) und [types.h](src/bricode/types.h)
dokumentiert.

Lizenz: [GPL-3.0](LICENSE), mit einer Zusatzerlaubnis für die nur binär verfügbaren
Bibliotheken von Espressif, siehe [NOTICE](NOTICE).
