# Changelog

All notable changes to this project are documented in this file.

## 1.0.0-beta.1

First beta, for UGREEN NAS with UGOS Pro. It has been tested with a real Homebridge and a simulated NAS, but not yet with a real NAS and the Home app.

- Temperatures of the NAS and of every drive in the Home app.
- Used space of every volume in percent.
- One sensor that reports problems: a drive or a volume with a warning, a problem with the fan or the temperature, and a volume that is almost full. Normal (contact sensor) or critical (leak sensor).
- The charge of a UPS that is connected to the NAS.
- The speed of the fan for other plugins such as Smart Sensors.
- Settings page in English and German, made for the phone: test the connection, see all values and choose what appears in the Home app.
- A report without personal data, if a value is missing or wrong.
- Only reads, and does not wake up sleeping drives with SMART queries.
