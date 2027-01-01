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

Mit diesem Plugin für [Homebridge](https://homebridge.io) kommt **dein NAS in Apple Home**: Temperaturen, Festplatten und belegter Speicher, dazu eine Mitteilung, wenn etwas nicht stimmt. Es ist für NAS von UGREEN mit UGOS Pro, von Synology mit DSM 6 oder 7 und von QNAP mit QTS. Es läuft auch mit älteren DiskStations mit DSM 6. DSM 7 und QNAP sind bisher nur mit Beispieldaten getestet. Es ist kostenlos und Open Source.

> [!NOTE]
> Das ist eine Beta. Unter [Teststand](#teststand) steht, was bisher getestet ist. An einer Synology DS213+ mit DSM 6 klappen die Anmeldung und die Werte in der Home-App. DSM 7 und QNAP sind nur mit Beispieldaten getestet, Tester werden gesucht. Rückmeldungen sind sehr willkommen.

<p align="center">
  <img src="how-it-works.de.svg" alt="Das Plugin läuft in Homebridge, liest dein NAS einmal pro Minute und zeigt die Werte in der Home-App." width="640">
</p>

**Inhalt:** [Wozu?](#wozu) · [Funktionen](#das-kann-das-plugin) · [Bald verfügbar](#bald-verfügbar) · [Voraussetzungen](#das-brauchst-du) · [Installation](#installation-schritt-für-schritt) · [NAS suchen](#nas-suchen) · [In der Home-App](#das-erscheint-in-der-home-app) · [Zu heiß](#zu-heiß) · [Normal oder kritisch](#normal-oder-kritisch) · [Mit Smart Sensors](#zusammen-mit-smart-sensors) · [Gut zu wissen](#gut-zu-wissen) · [Einstellungen](#einstellungen) · [Sicherheit](#sicherheit) · [Hilfe](#hilfe-bei-problemen) · [Teststand](#teststand) · [Roadmap](de/Roadmap.md)

## So sieht es aus

<p>
  <img src="images/de/found.png" alt="Einstellungsseite mit einem Beispiel-NAS: Der Verbindungstest zeigt alle Temperaturen, Festplatten und Volumes" width="300">
</p>

<p>
  <img src="images/de/list.png" alt="Einstellungsseite mit einem UGREEN und einer Synology" width="300">
  <img src="images/de/search.png" alt="Einstellungsseite: NAS suchen, Marke und Adresse einer Synology" width="300">
</p>

<p>
  <img src="images/home/temperatures.png" alt="Apple Home mit den Temperatursensoren des NAS" width="300">
  <img src="images/home/used-space.png" alt="Apple Home mit dem belegten Speicher der NAS-Volumes" width="300">
</p>

<p>
  <img src="images/home/problem-contact.png" alt="Apple Home: der Problemsensor einer Synology als Kontaktsensor, geschlossen" width="300">
  <img src="images/home/problem-leak.png" alt="Apple Home: der Problemsensor eines UGREEN NAS als Wassersensor, kein Leck" width="300">
</p>

## Wozu?

Ein NAS steht meistens in einer Ecke und piept, wenn eine Festplatte ausfällt. Ist niemand da, hört es niemand. Dieses Plugin holt das NAS in die Home-App: Ein Sensor meldet Probleme mit einer normalen Mitteilung, ohne eine weitere App und ohne Cloud. Temperaturen und belegter Speicher sind auch dabei, für Automationen und für den schnellen Blick.

## Das kann das Plugin

| Wert | In der Home-App |
| --- | --- |
| **Problem** | Ein Sensor, der sich meldet, wenn das NAS ein Problem mit einer Festplatte, einem Volume, dem Lüfter oder der Temperatur hat, eine Temperatur zu hoch bleibt (wenn du einen Grenzwert eingestellt hast) oder ein Volume fast voll ist |
| **Temperatur** des NAS und jeder Festplatte, auch M.2 | Temperatursensoren |
| **Belegter Speicher** jedes Volumes | Feuchtigkeitssensoren, die den belegten Speicher in Prozent zeigen |
| **USV** am NAS | Eine Batterie mit ihrem Ladestand |
| **Drehzahl des Lüfters** | Nicht sichtbar, aber Plugins wie [Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) können sie nutzen |

- **Liest nur:** Das Plugin ändert nie etwas auf deinem NAS.
- **Festplatten-Ruhezustand:** Bei UGREEN werden die Speicherpools nur selten gelesen, weil das schlafende Festplatten weckt. Eine Anmeldung weckt sie einmal, deshalb behält das Plugin sie über Neustarts. Bei QNAP werden Laufwerke und Volumes alle 6 Stunden gelesen.
- **Kein Fehlalarm:** Ein Problem muss bei zwei Abfragen da sein, eine zu hohe Temperatur 10 Minuten lang, und ein Neustart von Homebridge meldet es nicht doppelt.
- **Keine Cloud:** Alles bleibt in deinem Netzwerk.

## Bald verfügbar

Diese Ideen sind geplant. Einen Termin gibt es nicht, und Pläne können sich ändern.

| Idee | Was du davon hast |
| --- | --- |
| **USV über das Netzwerk** | Ein Sensor, der einen Stromausfall meldet. |

**Was fehlt dir?** [Schreib uns deinen Wunsch](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml), gerne auf Deutsch. Das Formular dauert eine Minute. Gibt es deinen Wunsch [schon](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues?q=is%3Aissue+label%3Aenhancement)? Dann gib ihm einen 👍, damit wir sehen, was am wichtigsten ist.

## Das brauchst du

- ein laufendes **Homebridge**, Version 1.8 oder 2
- **Node.js** 22 (ab 22.12), 24 oder 26
- ein **NAS von UGREEN** mit UGOS Pro (zum Beispiel aus der DXP-Reihe), von **Synology** mit DSM 6 oder 7 oder von **QNAP** mit QTS
- darauf ein **lokales Konto** ohne Zwei-Faktor-Anmeldung: bei UGREEN und Synology mit Administratorrechten, bei QNAP ein normales Konto mit der Rolle „System Monitoring“, kein Administrator

## Installation Schritt für Schritt

1. Öffne die Weboberfläche deines NAS und lege ein eigenes Konto nur für das Plugin an, mit einem langen Passwort, das du sonst nirgends benutzt. Lass die Zwei-Faktor-Anmeldung für dieses Konto aus.
   - **UGREEN:** unter **Systemsteuerung > Benutzerverwaltung** ein lokaler Benutzer, zum Beispiel `homebridge`. Mach ihn zum Administrator, denn UGOS zeigt die Werte nur Administratoren.
   - **Synology:** unter **Systemsteuerung > Benutzer & Gruppe** ein Benutzer, zum Beispiel `homebridge`. Nimm ihn in die Gruppe `administrators` auf.
   - **QNAP:** unter **Systemsteuerung > Berechtigungen > Benutzer** ein normaler Benutzer, zum Beispiel `homebridge`. Gib ihm die Rolle **System Monitoring** und mach ihn nicht zum Administrator.
2. Öffne die Homebridge-Oberfläche, gehe zu **Plugins**, suche nach `@2qt2bestr8/homebridge-nas-sensors` und installiere das Plugin.
3. Öffne die Einstellungen des Plugins und tippe auf **NAS hinzufügen**. Tippe auf **NAS suchen**, oder wähle die **Marke** und trage die Adresse ein, zum Beispiel `192.168.1.20`. Trage dann das neue Konto ein.
4. Tippe auf **Verbindung testen**. Das Plugin zeigt alle Werte, die es gefunden hat. Nimm den Haken weg bei allem, was du nicht in der Home-App sehen willst.
5. Tippe auf **Übernehmen**, dann unten auf **Speichern**, und starte Homebridge neu.
6. Öffne in der Home-App die Einstellungen des Sensors **Problem** und schalte die **Mitteilungen** ein.

Die Einstellungsseite ist deutsch, wenn Homebridge auf Deutsch ist, sonst englisch. Die Sensoren bekommen Namen in derselben Sprache.

Empfohlen ist, das Plugin in einer eigenen [Child Bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges) laufen zu lassen, also in einem getrennten Prozess. Dann betrifft ein Neustart nur dieses Plugin. Eine Child Bridge musst du einmal in der Home-App hinzufügen.

**Homebridge läuft auf dem NAS selbst, in Docker?** Nimm auch dann die Adresse des NAS in deinem Netzwerk, nicht `localhost`.

## NAS suchen

Der Knopf **NAS suchen** auf der Einstellungsseite sucht in deinem Netzwerk nach NAS von UGREEN, Synology und QNAP. Ein Treffer zeigt Marke und Adresse. Tippst du darauf, werden beide eingetragen.

- **Nur auf Knopfdruck.** Das Plugin sucht nie von selbst.
- **Nur in deinem eigenen Netzwerk:** in den privaten IPv4-Netzen des Rechners, auf dem Homebridge läuft, höchstens 254 Adressen pro Netz, ohne Docker-Netze. Es laufen höchstens 64 Anfragen gleichzeitig, und jede gibt nach einer Sekunde auf.
- **Ohne Anmeldung:** Die Suche fragt nur den üblichen Port jeder Marke ab (UGREEN 9999, Synology 5000, QNAP 8080), mit einer einfachen Anfrage. Sie schickt keinen Benutzernamen und kein Passwort. Auch der Rechner, auf dem Homebridge läuft, wird gefragt, weil Homebridge oft auf dem NAS selbst liegt. Hast du den Port deines NAS geändert, trag die Adresse mit Port ein und teste die Verbindung.
- **Nichts gefunden?** Trag die Adresse von Hand ein. Läuft Homebridge in Docker, braucht der Container den Netzwerkmodus `host`, sonst sieht er nur das Netz von Docker.

## Das erscheint in der Home-App

Jedes NAS ist ein Gerät mit mehreren Sensoren. In den Einstellungen des Geräts kann die Home-App sie als einzelne Kacheln zeigen.

**Problem** meldet sich, wenn

- das NAS eine Warnung oder einen Ausfall einer Festplatte meldet,
- ein Volume oder sein Speicherpool ein Problem hat oder gerade wiederhergestellt wird,
- das NAS ein Problem mit dem Lüfter oder der Temperatur meldet,
- eine Temperatur 10 Minuten lang ohne Unterbrechung zu hoch war, wenn du einen Grenzwert eingestellt hast (siehe [Zu heiß](#zu-heiß)),
- ein Volume fast voll ist. Der Grenzwert ist 90 %, du kannst ihn ändern oder abschalten,
- das NAS 10 Minuten lang nicht antwortet, falls du das eingeschaltet hast.

Was es ist, steht im Homebridge-Log. Kommt ein weiteres Problem dazu, während der Sensor schon an ist, geht er für fünf Sekunden aus. So bekommst du eine neue Mitteilung.

**Belegter Speicher** erscheint als Feuchtigkeitssensor, weil HomeKit dafür nichts Passendes hat. Die Zahl ist der belegte Speicher in Prozent. Stört dich das, nimm bei den Volumes den Haken weg. Der Sensor „Problem“ überwacht sie trotzdem.

**Bei mehr als einem NAS** beginnen die Namen der Sensoren mit dem Namen des NAS, zum Beispiel „DS213 Festplatte 1“.

## Zu heiß

Unter **Zu heiß melden ab** stellst du für drei Gruppen von Werten einen Grenzwert in °C ein. Der Sensor „Problem“ meldet sich, wenn eine Temperatur auf oder über ihrem Grenzwert bleibt.

| Einstellung | Welche Temperaturen | Ein neues NAS startet mit |
| --- | --- | --- |
| `hotCpu` | CPU und System, also alle Temperaturen des NAS selbst | 90 °C |
| `hotDrive` | Festplatten und SATA-SSDs | 55 °C |
| `hotM2` | M.2-Laufwerke, deren Schlüssel mit `m2-` beginnt | 75 °C |

- **Erlaubt:** 30 bis 110. Leer oder 0 schaltet einen Grenzwert ab. Ein NAS aus der Zeit vor diesen Einstellungen hat keine Grenzwerte, für es ändert sich also nichts, bis du sie einstellst.
- **10 Minuten ohne Unterbrechung:** Eine kurze Spitze löst nichts aus. Weil ein Problem außerdem bei zwei Abfragen da sein muss, kommt die Meldung etwa 11 Minuten, nachdem die Temperatur zum ersten Mal zu hoch war. Antwortet das NAS zwischendurch nicht, beginnen die 10 Minuten von vorn.
- **Sie endet 3 °C unter dem Grenzwert:** Bei einem Grenzwert von 55 °C endet das Problem bei 52 °C oder weniger.
- **Ausgeblendete Werte zählen:** Ein Wert, den du in der Home-App ausgeblendet hast, wird trotzdem überwacht.
- **Fehlende Werte ändern nichts:** Konnte eine Temperatur nicht gelesen werden, zum Beispiel weil eine Festplatte schläft, bleibt der Zustand, wie er war. Ein Neustart von Homebridge während einer Warnung schickt sie nicht noch einmal.
- **Log:** zum Beispiel „Festplatte 1: 57 °C, zu heiß“. Bei englischen Einstellungen „Drive 1: 57 °C, too hot“.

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

- **Abfragen:** Das Plugin liest das NAS einmal pro Minute. Ausnahmen: bei UGREEN Speicherplatz und Pool-Zustand beim Start und dann höchstens alle 6 Stunden, solange die Festplatten wach sind; bei QNAP Laufwerke und Volumes alle 6 Stunden.
- **Kurze Pausen:** Antwortet das NAS nicht, bleiben die letzten Werte fünf Minuten lang stehen. Danach zeigt die Home-App „Keine Antwort“.
- **Schlafende Festplatten:** Das NAS nennt eventuell keine Temperatur, solange eine Festplatte schläft. Dann bleibt die letzte stehen.
- **Eine neue Festplatte im selben Schacht** übernimmt den Sensor der alten, mit Raum und Automationen.
- **Eine Festplatte oder ein Volume, das es nicht mehr gibt**, verschwindet beim nächsten Neustart von Homebridge.
- **Mehrere Lüfter:** Die Drehzahl ist die des langsamsten Lüfters.
- **Externe USB-Festplatten** bleiben außen vor, weil sie kommen und gehen.
- **Festplatten in einer Erweiterungseinheit** (Synology) bekommen die Nummer der Einheit in den Namen, zum Beispiel „Festplatte 1-2“.
- **Dein bisheriges NAS:** Ein NAS ohne die Einstellung `brand` ist ein UGREEN NAS. Seine ID und seine Sensoren bleiben, wie sie waren. Räume und Automationen bleiben also erhalten.
- **Anmeldung und schlafende Festplatten (UGREEN):** Jede neue Anmeldung weckt schlafende Festplatten einmal. Das Plugin behält seine Anmeldung über Neustarts, meldet sich aber neu an, wenn UGOS sie nicht mehr annimmt, und **Verbindung testen** in den Einstellungen meldet sich immer neu an. An einem DXP2800 sind die Platten eingeschlafen, während das Plugin jede Minute gelesen hat. Nach einem Update und einem Neustart der Child Bridge haben die Platten des DXP2800 weitergeschlafen.
- **Synology und Festplatten-Ruhezustand:** An einer DS213+ mit DSM 6 greifen die Anmeldung und die Abfrage der Geräteinfo auf die Platten zu, die Speicherliste nicht. Deshalb fragt das Plugin die Geräteinfo nur einmal je Anmeldung ab. Ob die Speicherliste schlafende Platten weckt, ist noch offen, weil die Platten des Testgeräts nie in den Ruhezustand gegangen sind.
- **Synology-Systemtemperatur:** Standardmäßig aus. Mit **Systemtemperatur lesen** wird jede Minute auf die Platten zugegriffen. Ohne den Schalter gibt es keine Temperatur des NAS selbst, keine Überhitzungswarnung von DSM, und der Grenzwert für CPU und System hat nichts zu prüfen.
- **QNAP und Festplatten-Ruhezustand:** Noch nicht an einem echten Gerät getestet. Rückmeldungen sind willkommen.
- **Updates des NAS:** UGREEN, Synology und QNAP haben keine offizielle Schnittstelle für andere Programme. Das Plugin nutzt die der Weboberflächen, und die können sich mit einem Update ändern.
- **Homebridge auf dem NAS:** Dann kann das Plugin nicht melden, dass das NAS aus ist.
- **M.2-Grenzwert:** Er gilt nur für Laufwerke, deren Schlüssel mit `m2-` beginnt. Ein Laufwerk mit einem anderen Schlüssel wird nach dem Grenzwert für Festplatten beurteilt.

## Einstellungen

Die Einstellungsseite schreibt das für dich. Beispiel für die `config.json`:

```json
{
  "platform": "NasSensors",
  "name": "NAS Sensors",
  "language": "de",
  "devices": [
    {
      "id": "8cf55a16bc86",
      "name": "DXP2800",
      "brand": "ugreen",
      "address": "192.168.1.20",
      "username": "homebridge",
      "password": "…",
      "show": "contact",
      "full": 90,
      "hotCpu": 90,
      "hotDrive": 55,
      "hotM2": 75,
      "offline": false,
      "hide": ["volume:volume2"]
    }
  ]
}
```

| Einstellung | Bedeutung |
| --- | --- |
| `readSystemTemperature` | Nur Synology. `true` liest die Temperatur und die Überhitzungswarnung des NAS selbst, dabei wird jede Minute auf die Platten zugegriffen. Standard: `false` |
| `brand` | `ugreen`, `synology` oder `qnap`. Fehlt sie, ist das NAS ein UGREEN NAS |
| `address` | IP-Adresse oder Name des NAS. Ohne Port gilt der übliche Port der Marke (siehe unten). Ein Port, den du einträgst, hat Vorrang |
| `show` | `contact` (normal) oder `leak` (kritisch) |
| `full` | Ab diesem Prozentwert wird ein Volume gemeldet. `0` schaltet es ab |
| `hotCpu` | Eine Temperatur des NAS selbst (CPU, System) wird ab diesem Wert in °C als zu heiß gemeldet. 30 bis 110. Fehlt sie oder ist sie `0`, ist die Warnung aus |
| `hotDrive` | Dasselbe für Festplatten und SATA-SSDs |
| `hotM2` | Dasselbe für M.2-Laufwerke |
| `offline` | Auch melden, wenn das NAS 10 Minuten nicht antwortet |
| `hide` | Werte, die nicht in der Home-App erscheinen |
| `language` | `en` oder `de`, für die Namen der Sensoren |
| `debug` | Mehr ins Log schreiben |

Die üblichen Ports der Weboberfläche:

| Marke | `http://` | `https://` |
| --- | :---: | :---: |
| UGREEN | 9999 | 9443 |
| Synology | 5000 | 5001 |
| QNAP | 8080 | 443 |

## Sicherheit

- Das Plugin spricht nur mit deinem NAS, in deinem eigenen Netzwerk. Es liest nur Werte. Es schickt nichts ins Internet und sammelt keine Daten.
- **Das Konto:** Bei UGREEN und Synology ist es ein Administrator, weil die Werte nur Administratoren gezeigt werden. Bei QNAP reicht ein normales Konto mit der Rolle „System Monitoring“. Das Passwort steht im Klartext in der `config.json` von Homebridge. Bei UGREEN und Synology behält das Plugin außerdem seine laufende Anmeldung (nicht das Passwort, nur einen verschlüsselten Prüfwert, an dem es eine Änderung erkennt) im Ordner `nas-sensors` daneben, lesbar nur für den Benutzer von Homebridge. Lege deshalb ein eigenes Konto nur für das Plugin an, nimm ein Passwort, das du sonst nirgends benutzt, und gib deine Sicherungen nicht weiter.
- **Die Verbindung:** UGOS verschlüsselt das Passwort bei der Anmeldung, auch ohne HTTPS. Synology bekommt das Passwort im Rumpf der Anfrage, und QNAP will es in base64, das ist kein Schutz. Nimm bei diesen beiden deshalb `https://`, wenn es geht. Standardmäßig nimmt das Plugin ein HTTPS-Zertifikat des NAS ungeprüft an, damit selbstsignierte Zertifikate weiter funktionieren. In den Einstellungen jedes NAS kannst du **HTTPS-Zertifikat prüfen** einschalten. Das solltest du nur tun, wenn Node.js dem Zertifikat vertraut; bei einem selbstsignierten Zertifikat musst du zuerst dessen ausstellende CA zum Zertifikatsspeicher von Node.js hinzufügen. Ist die Prüfung ausgeschaltet, könnte ein Gerät im Netzwerk dein NAS vortäuschen.
- **Die Suche nach NAS** schickt keine Anmeldung und läuft nur, wenn du auf den Knopf tippst.
- **Kein Ersatz für Sicherungen:** Eine Meldung kann ausbleiben, zum Beispiel ohne Strom oder Internet.

## Hilfe bei Problemen

| Log | Was tun |
| --- | --- |
| `The NAS does not answer` | Ist das NAS an, und stimmt die Adresse? Der übliche Port ist 9999 (UGREEN), 5000 (Synology) oder 8080 (QNAP). |
| `there is no UGREEN NAS with UGOS Pro` | Unter dieser Adresse antwortet etwas anderes, oder die Marke stimmt nicht. Adresse, Port und Marke prüfen. |
| `there is no Synology NAS with DSM` | Dasselbe für Synology. |
| `there is no QNAP NAS with QTS` | Dasselbe für QNAP. |
| `The NAS refused the user name or password` | In den Einstellungen des Plugins korrigieren. Nach mehreren falschen Versuchen sperrt das NAS dich eine Zeit lang aus. |
| `This account uses two-factor authentication` | Für das Plugin ein Konto ohne Zwei-Faktor-Anmeldung anlegen. |
| `This account may not read the values` | UGREEN und Synology: Das Konto muss ein Administrator sein. QNAP: Es braucht die Rolle „System Monitoring“. |
| `hotCpu has to be between 30 and 110` | Der Grenzwert liegt außerhalb des erlaubten Bereichs. Die Warnung ist aus, bis du ihn in den Einstellungen des Plugins korrigierst. Dasselbe gilt für `hotDrive` und `hotM2`. |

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
| Echtes NAS von UGREEN und die Home-App | Ja: DXP2800 mit UGOS Pro 1.22.1, Werte und Home-App |
| Synology mit DSM 6 | Ja: DS213+ mit DSM 6.2.4, Anmeldung, Werte und Home-App |
| Synology mit DSM 7 und QNAP (QTS) | Nur mit Beispieldaten getestet, Tester gesucht |
| NAS suchen | Ja: findet ein echtes UGREEN DXP2800 und eine echte Synology DS213+ im Netzwerk |
| Warnung bei zu hohen Temperaturen | Ja: an einem echten UGREEN DXP2800 |
| USV | Noch nicht |

Läuft das Plugin bei dir? [Schreib uns, was funktioniert](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-works.yml). Besonders mit einer Synology mit DSM 7 oder einem NAS von QNAP.

## Projekt unterstützen

Das Plugin ist kostenlos und bleibt es auch. Wenn es dir gefällt, kannst du mir [über PayPal einen Kaffee ausgeben](https://www.paypal.me/2Qt2beStr8). Das ist freiwillig und schaltet nichts frei.

## Hinweise und Lizenz

- Dieses Plugin ist ein unabhängiges Hobbyprojekt. Es ist **kein offizielles Produkt von UGREEN, Synology, QNAP, Apple oder Homebridge**. Keiner von ihnen ist daran beteiligt oder dafür verantwortlich.
- UGREEN, NASync, UGOS, Synology, QNAP, Apple, Apple Home, HomeKit, iPhone, Homebridge und alle anderen Produkt- und Firmennamen gehören ihren jeweiligen Inhabern. Sie werden nur genannt, um zu beschreiben, womit das Plugin funktioniert.
- Die Software wird ohne jede Gewährleistung bereitgestellt, die Nutzung erfolgt auf eigene Gefahr.

Lizenz: [MIT](../LICENSE). Änderungen: [CHANGELOG](../CHANGELOG.md).
