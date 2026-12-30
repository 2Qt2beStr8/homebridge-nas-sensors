<p align="center">
  <img src="../logo.png" alt="Logo: ein NAS mit zwei Festplatten unter einem gelben Dach" width="160">
</p>

# NAS Sensors für Homebridge

🇬🇧 [English version](../README.md)

<p align="center">
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/npm/v/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="npm"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/npm/dt/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="npm downloads"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/2Qt2beStr8/homebridge-nas-sensors/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors"><img src="https://img.shields.io/github/last-commit/2Qt2beStr8/homebridge-nas-sensors.svg?style=flat-square" alt="GitHub last commit"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/node/v/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="node"></a>
    <a href="https://github.com/homebridge/homebridge"><img src="https://img.shields.io/badge/homebridge-1.8%20%7C%202.x-0E94D2?style=flat-square" alt="Homebridge 1.8 and 2.x"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="license"></a>
</p>

Mit diesem Plugin für [Homebridge](https://homebridge.io) kommt **dein NAS in Apple Home**: Temperaturen, Festplatten und belegter Speicher, dazu eine Mitteilung, wenn etwas nicht stimmt. Es unterstützt NAS von UGREEN mit UGOS Pro, Synology mit DSM und QNAP mit QTS. QNAP-SMART-Daten werden bewusst nicht abgefragt, damit schlafende Festplatten nicht geweckt werden. Es ist kostenlos und Open Source.

> [!NOTE]
> Das ist eine Beta. Unter [Teststand](#teststand) steht, was bisher getestet ist. Rückmeldungen sind sehr willkommen.

<p align="center">
  <img src="how-it-works.de.svg" alt="Das Plugin läuft in Homebridge, liest dein NAS einmal pro Minute und zeigt die Werte in der Home-App." width="640">
</p>

**Inhalt:** [Wozu?](#wozu) · [Funktionen](#das-kann-das-plugin) · [Bald verfügbar](#bald-verfügbar) · [Voraussetzungen](#das-brauchst-du) · [Installation](#installation-schritt-für-schritt) · [In der Home-App](#das-erscheint-in-der-home-app) · [Normal oder kritisch](#normal-oder-kritisch) · [Mit Smart Sensors](#zusammen-mit-smart-sensors) · [Gut zu wissen](#gut-zu-wissen) · [Sicherheit](#sicherheit) · [Hilfe](#hilfe-bei-problemen) · [Teststand](#teststand) · [Roadmap](de/Roadmap.md)

## So sieht es aus

<p>
  <img src="images/de/found.png" alt="Einstellungsseite mit einem Beispiel-NAS: Der Verbindungstest zeigt alle Temperaturen, Festplatten und Volumes" width="300">
  <img src="images/de/list.png" alt="Einstellungsseite mit einem Beispiel-NAS: Liste der NAS" width="300">
</p>

## Wozu?

Ein NAS steht meistens in einer Ecke und piept, wenn eine Festplatte ausfällt. Ist niemand da, hört es niemand. Dieses Plugin holt das NAS in die Home-App: Ein Sensor meldet Probleme mit einer normalen Mitteilung, ohne eine weitere App und ohne Cloud. Temperaturen und belegter Speicher sind auch dabei, für Automationen und für den schnellen Blick.

## Das kann das Plugin

| Wert | In der Home-App |
| --- | --- |
| **Problem** | Ein Sensor, der sich meldet, wenn das NAS ein Problem mit einer Festplatte, einem Volume, dem Lüfter oder der Temperatur hat oder ein Volume fast voll ist |
| **Temperatur** des NAS und jeder Festplatte, auch M.2 | Temperatursensoren |
| **Belegter Speicher** jedes Volumes | Feuchtigkeitssensoren, die den belegten Speicher in Prozent zeigen |
| **USV** am NAS | Eine Batterie mit ihrem Ladestand |
| **Drehzahl des Lüfters** | Nicht sichtbar, aber Plugins wie [Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) können sie nutzen |

- **Liest nur:** Das Plugin ändert nie etwas auf deinem NAS.
- **Lässt Festplatten schlafen:** Es verzichtet auf SMART-Abfragen, weil sie schlafende Festplatten wecken.
- **Kein Fehlalarm:** Ein Problem muss bei zwei Abfragen da sein, und ein Neustart von Homebridge meldet es nicht doppelt.
- **Keine Cloud:** Alles bleibt in deinem Netzwerk.

## Bald verfügbar

Diese Ideen sind geplant. Einen Termin gibt es nicht, und Pläne können sich ändern.

| Idee | Was du davon hast |
| --- | --- |
| **Mehr QNAP-Festplattenwerte ohne SMART-Abfrage** | Gesundheitszustand und Temperatur, sofern eine sichere Schnittstelle nachgewiesen werden kann. |
| **USV über das Netzwerk** | Ein Sensor, der einen Stromausfall meldet. |

**Was fehlt dir?** [Schreib uns deinen Wunsch](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml), gerne auf Deutsch. Das Formular dauert eine Minute. Gibt es deinen Wunsch [schon](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues?q=is%3Aissue+label%3Aenhancement)? Dann gib ihm einen 👍, damit wir sehen, was am wichtigsten ist.

## Das brauchst du

- ein laufendes **Homebridge**, Version 1.8 oder 2
- **Node.js** 22 (ab 22.12), 24 oder 26
- ein NAS von **UGREEN** mit UGOS Pro, **Synology** mit DSM oder **QNAP** mit QTS
- darauf ein **lokales Konto** mit Administratorrechten und ohne Zwei-Faktor-Anmeldung

## Installation Schritt für Schritt

1. Öffne die Weboberfläche deines NAS und lege ein eigenes lokales Konto nur für das Plugin an, zum Beispiel `homebridge`, mit einem langen Passwort, das du sonst nirgends benutzt. Gib ihm die nötigen Rechte zum Lesen der System- und Speicherinformationen. Lass die Zwei-Faktor-Anmeldung für dieses Konto aus.
2. Öffne die Homebridge-Oberfläche, gehe zu **Plugins**, suche nach `@2qt2bestr8/homebridge-nas-sensors` und installiere das Plugin.
3. Öffne die Einstellungen des Plugins und tippe auf **NAS hinzufügen**. Wähle den Hersteller (UGREEN, Synology oder QNAP), trage die Adresse ein, zum Beispiel `192.168.1.20`, und das neue Konto.
4. Tippe auf **Verbindung testen**. Das Plugin zeigt alle Werte, die es gefunden hat. Nimm den Haken weg bei allem, was du nicht in der Home-App sehen willst.
5. Tippe auf **Übernehmen**, dann unten auf **Speichern**, und starte Homebridge neu.
6. Öffne in der Home-App die Einstellungen des Sensors **Problem** und schalte die **Mitteilungen** ein.

Die Einstellungsseite ist deutsch, wenn Homebridge auf Deutsch ist, sonst englisch. Die Sensoren bekommen Namen in derselben Sprache.

Empfohlen ist, das Plugin in einer eigenen [Child Bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges) laufen zu lassen, also in einem getrennten Prozess. Dann betrifft ein Neustart nur dieses Plugin. Eine Child Bridge musst du einmal in der Home-App hinzufügen.

**Homebridge läuft auf dem NAS selbst, in Docker?** Nimm auch dann die Adresse des NAS in deinem Netzwerk, nicht `localhost`.

## Das erscheint in der Home-App

Jedes NAS ist ein Gerät mit mehreren Sensoren. In den Einstellungen des Geräts kann die Home-App sie als einzelne Kacheln zeigen.

**Problem** meldet sich, wenn

- das NAS eine Warnung oder einen Ausfall einer Festplatte meldet,
- ein Volume oder sein Speicherpool ein Problem hat oder gerade wiederhergestellt wird,
- das NAS ein Problem mit dem Lüfter oder der Temperatur meldet,
- ein Volume fast voll ist. Der Grenzwert ist 90 %, du kannst ihn ändern oder abschalten,
- das NAS 10 Minuten lang nicht antwortet, falls du das eingeschaltet hast.

Was es ist, steht im Homebridge-Log. Kommt ein weiteres Problem dazu, während der Sensor schon an ist, geht er für fünf Sekunden aus. So bekommst du eine neue Mitteilung.

**Belegter Speicher** erscheint als Feuchtigkeitssensor, weil HomeKit dafür nichts Passendes hat. Die Zahl ist der belegte Speicher in Prozent. Stört dich das, nimm bei den Volumes den Haken weg. Der Sensor „Problem“ überwacht sie trotzdem.

## Normal oder kritisch

| Art der Meldung | In der Home-App |
| --- | --- |
| Normal (Kontaktsensor) | „Problem“ wurde geöffnet. |
| Kritisch (Wassersensor) | Ein kritischer Hinweis, auch wenn das iPhone stumm ist. Apple Home schreibt nur „Leck entdeckt“ und den Raum, nicht den Namen des Sensors. |

Wählst du kritisch, gib dem NAS deshalb in der Home-App einen eigenen Raum, zum Beispiel „NAS“. Sonst weißt du nicht, worum es geht.

Änderst du später die Art, musst du Mitteilungen und Automationen dieses Sensors neu einrichten.

## Zusammen mit Smart Sensors

[Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) baut aus den Werten aller deiner Homebridge-Plugins eigene Sensoren, zum Beispiel „Festplatte 1 ist seit 15 Minuten über 50 °C“ oder „der Lüfter dreht langsamer als 300 U/min“. Es findet alle Werte von NAS Sensors von selbst, auch die Drehzahl des Lüfters, die die Home-App nicht zeigen kann.

## Gut zu wissen

- **Abfragen:** Das Plugin liest das NAS einmal pro Minute.
- **Kurze Pausen:** Antwortet das NAS nicht, bleiben die letzten Werte fünf Minuten lang stehen. Danach zeigt die Home-App „Keine Antwort“.
- **Schlafende Festplatten:** SMART-Abfragen werden bewusst vermieden. Deshalb zeigt QNAP derzeit keine Festplatten-Details; bei DSM und UGOS werden die Speicherinformationen über Nicht-SMART-Schnittstellen gelesen.
- **Eine neue Festplatte im selben Schacht** übernimmt den Sensor der alten, mit Raum und Automationen.
- **Eine Festplatte oder ein Volume, das es nicht mehr gibt**, verschwindet beim nächsten Neustart von Homebridge.
- **Mehrere Lüfter:** Die Drehzahl ist die des langsamsten Lüfters.
- **Externe USB-Festplatten** bleiben außen vor, weil sie kommen und gehen.
- **UGOS-Updates:** UGREEN hat keine offizielle Schnittstelle für andere Programme. Das Plugin nutzt die der Weboberfläche, und die kann sich mit einem Update ändern.
- **Homebridge auf dem NAS:** Dann kann das Plugin nicht melden, dass das NAS aus ist.

## Sicherheit

- Das Plugin spricht nur mit deinem NAS, in deinem eigenen Netzwerk. Es liest nur Werte. Es schickt nichts ins Internet und sammelt keine Daten.
- **Das Konto ist ein Administrator**, weil UGOS anderen die Werte nicht zeigt. Sein Passwort steht im Klartext in der `config.json` von Homebridge. Lege deshalb ein eigenes Konto nur für das Plugin an, nimm ein Passwort, das du sonst nirgends benutzt, und gib deine Sicherungen nicht weiter.
- **Die Verbindung:** UGOS verschlüsselt das Passwort bei der Anmeldung, auch ohne HTTPS. Bei `https://` nimmt das Plugin das Zertifikat des NAS ungeprüft an, weil ein NAS es selbst ausstellt.
- **Kein Ersatz für Sicherungen:** Eine Meldung kann ausbleiben, zum Beispiel ohne Strom oder Internet.

## Hilfe bei Problemen

| Log | Was tun |
| --- | --- |
| `The NAS does not answer` | Ist das NAS an, und stimmt die Adresse? Der übliche Port ist 9999. |
| `there is no UGREEN NAS with UGOS Pro` | Unter dieser Adresse antwortet etwas anderes. Adresse und Port prüfen. |
| `The NAS refused the user name or password` | In den Einstellungen des Plugins korrigieren. Nach mehreren falschen Versuchen sperrt das NAS dich eine Zeit lang aus. |
| `This account uses two-factor authentication` | Für das Plugin ein Konto ohne Zwei-Faktor-Anmeldung anlegen. |
| `This account may not read the values` | Das Konto muss ein Administrator sein. |

**Fehlt ein Wert oder ist er falsch?** Öffne dein NAS auf der Einstellungsseite, dann **Fehlt ein Wert oder ist er falsch?** und **Bericht erstellen**. Der Bericht enthält die Antworten deines NAS ohne Seriennummern, Adressen und Namen von Personen. [Schick ihn mit diesem Formular](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-report.yml).

Hilft das nicht, schalte unter **Weitere Einstellungen** die Option **Mehr ins Log schreiben** ein.

**Fehler melden, Rückmeldung geben oder einen Wunsch äußern**

- [Fehler melden](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=bug-report.yml)
- [Ein Wert fehlt oder ist falsch](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-report.yml)
- [NAS funktioniert](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-works.yml)
- [Wunsch äußern](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml)

Die Formulare sind auf Englisch, du kannst sie aber **gerne auf Deutsch ausfüllen**. Das Plugin ist ein Hobbyprojekt, deshalb gibt es keine feste Antwortzeit.

## Teststand

| | Stand |
| --- | --- |
| Automatische Tests mit Node.js 22, 24 und 26 | Ja |
| Echte Homebridge 2 mit nachgebautem NAS: Werte, Probleme, Neustart | Ja, automatisch bei jeder Änderung |
| Werte in Smart Sensors | Ja, automatisch bei jeder Änderung |
| Einstellungsseite in der echten Homebridge-Oberfläche: NAS anlegen, testen, ändern, löschen | Ja, automatisch bei jeder Änderung |
| Echtes UGREEN-, Synology- oder QNAP-NAS und die Home-App | Noch nicht |
| USV | Noch nicht |

Läuft das Plugin bei dir? [Schreib uns, was funktioniert](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-works.yml).

## Projekt unterstützen

Das Plugin ist kostenlos und bleibt es auch. Wenn es dir gefällt, kannst du mir [über PayPal einen Kaffee ausgeben](https://www.paypal.me/2Qt2beStr8). Das ist freiwillig und schaltet nichts frei.

## Hinweise und Lizenz

- Dieses Plugin ist ein unabhängiges Hobbyprojekt. Es ist **kein offizielles Produkt von UGREEN, Synology, QNAP, Apple oder Homebridge**. Keiner von ihnen ist daran beteiligt oder dafür verantwortlich.
- UGREEN, NASync, UGOS, Synology, QNAP, Apple, Apple Home, HomeKit, iPhone, Homebridge und alle anderen Produkt- und Firmennamen gehören ihren jeweiligen Inhabern. Sie werden nur genannt, um zu beschreiben, womit das Plugin funktioniert.
- Die Software wird ohne jede Gewährleistung bereitgestellt, die Nutzung erfolgt auf eigene Gefahr.

Lizenz: [MIT](../LICENSE). Änderungen: [CHANGELOG](../CHANGELOG.md).
