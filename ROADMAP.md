# Roadmap

🇩🇪 [Deutsche Version](docs/de/Roadmap.md) · [Back to the README](README.md)

This roadmap describes the direction of NAS Sensors for Homebridge. Priorities may change as feedback comes in.

## Current focus

- [x] **UGREEN NAS with UGOS Pro:** temperatures, drives, used space, fan, and a sensor that reports problems.
- [x] **Settings page** in English and German, made for the phone, with a button to search for NAS in your network.
- [x] **Synology (DSM 7) and QNAP (QTS):** the same values as for UGREEN. In this beta, they have only been tested with sample data. Testers wanted.
- [ ] **Tests with real NAS** and the Home app, above all with Synology and QNAP. The [testing status](README.md#testing-status) says what is still missing.
- [ ] **UPS over the network:** report a power failure, for all three brands.
- [ ] **Stable version 1.0.0.**

## Not planned

- **Turning the NAS off or restarting it.** The plugin only reads, on purpose.

Do you miss something? [Tell us your wish](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml).

## Release policy

- Beta releases are for gathering feedback and for tests with real devices.
- Every version has to pass the automatic tests on Node.js 22, 24 and 26, and with a real Homebridge.
- The GitHub release workflow only stages the npm package. A maintainer must review and approve the staged package with two-factor authentication before it becomes publicly installable.
- The [testing status](README.md#testing-status) in the README says what has really been tested. Automatic tests alone do not count as a test with a real NAS.
