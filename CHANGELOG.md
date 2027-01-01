# Changelog

All notable changes to this project are documented in this file.

## 1.0.0-beta.13

- **Search for NAS**: a tap on a hit now writes the port into the address field too, for example `192.168.1.20:5000`.
- README: screenshots with a UGREEN and a Synology, and the search is tested with both.

## 1.0.0-beta.12

- With more than one NAS, the names of the sensors start with the name of the NAS, for example `DS213 Drive 1`. Names that you have given in the Home app stay. With one NAS, nothing changes.
- README: tested with a Synology DS213+ with DSM 6. On a DXP2800, the drives stayed asleep after an update and a restart, so the kept login works.

## 1.0.0-beta.11

- Synology with DSM 6: the login works now. Before, it failed with `Synology answered with code 102`.
- Synology: asking about the device accesses the drives, reading the storage list does not (measured on a DS213+ with DSM 6). The device is now asked only once for each login, and the login is kept across restarts. Whether reading the storage list wakes sleeping drives is not yet known.
- Synology: the temperature and the overheating warning of the NAS itself are now off by default. The new setting **Read the system temperature** turns them on again. Drive temperatures are not affected.

## 1.0.0-beta.10

- UGREEN: the login is kept in the storage folder of Homebridge and used again after a restart or an update, as long as UGOS accepts it. A new login, which wakes sleeping drives, is then only needed if UGOS has forgotten the old one. Whether UGOS accepts it after a restart is not yet confirmed on a real device.

## 1.0.0-beta.9

- UGREEN: share an in-progress login between concurrent reads, preventing duplicate authentication requests at startup or when a session expires.
- UGREEN: do not discard a newly renewed session when another concurrent request returns an expired-token response for the previous session. This avoids unnecessary repeat logins that can wake sleeping hard drives.
- Add regression tests for concurrent startup authentication and concurrent session renewal.


## 1.0.0-beta.8

- UGREEN: do not query storage pools while any hard drive is asleep, including on the first read after startup. Pool and volume values are refreshed only after all hard drives are awake.
- UGREEN: add independent settings to skip drive-list reads, pool reads and the persistent desktop WebSocket, so users can identify which UGOS request affects HDD standby. Existing configurations keep the previous behavior by default.

## 1.0.0-beta.7

- Sleeping drives: on a real DXP2800, reading the storage pools woke the drives, and the plugin did it every minute. UGREEN pools are now read at the start and then at most every 6 hours, only while all hard drives are awake. Used space and the state of pools and volumes can be that old or older.
- A login to UGOS wakes sleeping drives, too. It cannot be avoided, and every login is now written to the log.
- QNAP: drives and volumes are read at the start and then every 6 hours, as a precaution. Their values and warnings come correspondingly later. Not tested on a real device.
- The sensor for problems is now called after the NAS, for example "DXP2800 Problem". A name given in the Home app stays.
- Settings page: a note for Synology and QNAP that without https:// the password is sent without encryption.
- Search for NAS: only the usual port of each brand and a typed port are asked again.

## 1.0.0-beta.6

- Search for NAS: UGREEN is asked on port 5002, too. A NAS that answers on more than one port is listed once.
- Search for NAS: a clearer message if nothing is found.

## 1.0.0-beta.5

- Search for NAS: a NAS on which Homebridge itself runs is found now. Before, the search left out the address of its own computer.
- Search for NAS: a port that is already in the address field is asked too, for the chosen brand. The message without a hit says how to do that.

## 1.0.0-beta.4

- M.2 drives use the same Home app names on every NAS brand and in both languages: `M.2 SSD 1`, `M.2 SSD 2`, and so on. NAS-provided labels no longer override these names. Existing accessory keys such as `m2-1` remain unchanged, and names assigned by users in the Home app are preserved.
- PR #15: add optional per-NAS HTTPS certificate verification. It remains disabled by default for compatibility with NAS devices using self-signed certificates.

## 1.0.0-beta.3

This beta includes security and privacy improvements after beta.2.

- UGREEN: prevent NAS redirects from downgrading an HTTPS connection to unencrypted HTTP. Redirects to another port on the same NAS remain supported.
- Diagnostic reports: anonymize free-form notes, custom labels and short numeric identifiers, reducing the chance of including personal or identifying information.
- GitHub Actions: pin checkout and setup-node actions to commit SHAs.

The UGREEN redirect protection has automated regression coverage. UGREEN remains the primary supported and hardware-tested platform. Synology and QNAP are supported in the code, but still need testing on real devices; do not treat simulated/sample-data tests as hardware validation.

**Release correction:** The GitHub tag `v1.0.0-beta.2` was accidentally created from a pre-integration branch rather than from the merged `main` history. Its source commit does not contain the multi-vendor integration from PR #4, even though the beta.2 release workflow completed and staged a package from that tag. The workflow uses npm staged publishing: this uploads a package to a private approval queue and does not make it publicly installable by itself. A separate maintainer approval with two-factor authentication is required. GitHub does not show whether the beta.2 stage was later approved. Use `v1.0.0-beta.3` or newer for the complete UGREEN, Synology and QNAP integration. Beta.3 is based on the correctly merged code.

## 1.0.0-beta.2

**Known release-tag mistake:** `v1.0.0-beta.2` points to a pre-integration branch and does not contain the merged multi-vendor implementation from PR #4. The release workflow staged a package from that commit. The staging step does not publish it to the public registry; a separate approval with two-factor authentication is required. Whether the beta.2 stage was later approved is not visible from GitHub. For the complete multi-vendor implementation, install `1.0.0-beta.3` or newer.

The plugin had been tested on a real UGREEN DXP2800 with UGOS Pro 1.22.1, with the values and the Home app. Synology and QNAP were added in the merged source history, but have only been tested with sample answers and simulated NAS devices, not yet with real Synology or QNAP hardware and the Home app. Testers are wanted.

- Synology NAS with DSM 7 and QNAP NAS with QTS: temperatures, drives, used space, fan and the problem sensor.
- New setting `brand` for every NAS: `ugreen`, `synology` or `qnap`. Without it, a NAS is a UGREEN NAS, so existing settings, IDs and sensors keep working, with their rooms and automations.
- The usual ports depend on the brand: UGREEN 9999 (https 9443), Synology 5000 (5001) and QNAP 8080 (443). A port that you enter wins.
- The manufacturer in HomeKit follows the brand, and versions such as "DSM 7.2.1-69057" are shown as 7.2.1.
- Warning for temperatures that are too high, through the sensor "Problem": new settings `hotCpu` (CPU and system), `hotDrive` (hard drives and SATA SSDs) and `hotM2` (M.2 drives), in °C from 30 to 110. A temperature has to be too high for 10 minutes without a break, and the problem ends 3 °C below the limit. A new NAS starts with 90, 55 and 75. A NAS without these settings, or with an empty field or 0, gets no warning, so nothing changes for existing settings. Hidden values count, too.
- Settings page: choose the brand, with the right texts, error messages and help for the account on each brand, and three fields "Report as too hot from". The sentence that this beta only supports UGREEN is gone.
- New button "Search for NAS" on the settings page. It only searches when you tap it, in the private networks of the computer that Homebridge runs on, and sends no login. A hit fills in brand and address.
- The report shows the harmless fields of Synology and QNAP (model, version, states, temperatures, sizes, slots, fans). Serial numbers, addresses, names, session IDs and tokens stay hidden.
- Synology: more words for the state of drives, volumes and pools, drives in expansion units, external USB and eSATA drives are left out, an answer of DSM with an HTTP error status is an error, and an unknown login error is no longer tried again every minute.
- QNAP: the state "Abnormal", temperatures that make sense, and a login answer without a result is no longer tried again every minute.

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
