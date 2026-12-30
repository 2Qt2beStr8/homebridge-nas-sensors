# Roadmap

🇬🇧 [English version](../../ROADMAP.md) · [Zurück zur deutschen Anleitung](../README.de.md)

Hier steht, wohin sich NAS Sensors für Homebridge entwickeln soll. Die Reihenfolge kann sich ändern, je nachdem, welche Rückmeldungen kommen.

## Woran gearbeitet wird

| Thema | Stand | Worum es geht |
| --- | --- | --- |
| **UGREEN NAS mit UGOS Pro** | Fertig | Temperaturen, Festplatten, belegter Speicher, Lüfter und ein Sensor, der Probleme meldet. |
| **Einstellungsseite** | Fertig | Auf Deutsch und Englisch, für das Handy gemacht, mit einem Knopf, der NAS im Netzwerk sucht. |
| **Synology (DSM 7) und QNAP (QTS)** | In der Beta | Dieselben Werte wie bei UGREEN. Bisher nur mit Beispieldaten getestet, Tester gesucht. |
| **Tests mit echten NAS** | Läuft | Auch in der Home-App, vor allem mit Synology und QNAP. Was noch fehlt, steht im [Teststand](../README.de.md#teststand). |
| **USV über das Netzwerk** | Geplant | Einen Stromausfall melden, für alle drei Marken. |
| **Stabile Version 1.0.0** | Geplant | Die erste Version für alle. |

## Nicht geplant

- **Das NAS ausschalten oder neu starten.** Das Plugin liest mit Absicht nur.

Fehlt dir etwas? [Schreib uns deinen Wunsch](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml), gerne auf Deutsch.

## Wie Versionen erscheinen

- **Betas** sind zum Ausprobieren da und sammeln Rückmeldungen.
- Jede Version muss die **automatischen Tests** mit Node.js 22, 24 und 26 und mit einer echten Homebridge bestehen.
- Der [Teststand](../README.de.md#teststand) zeigt, was wirklich getestet ist. Automatische Tests allein zählen nicht als Test mit einem echten NAS.
