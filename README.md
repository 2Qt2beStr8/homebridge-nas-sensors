# NAS Sensors for Homebridge

### 🇩🇪 [Deutsche Anleitung: hier klicken](https://github.com/2Qt2beStr8/homebridge-nas-sensors/blob/main/docs/README.de.md)

<br>

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/logo.png" alt="Logo: a NAS with two drives under a yellow roof" width="160">
</p>

<p align="center">
  <strong>Your NAS in Apple Home: temperatures, drives and used space, and a notification when something is wrong.</strong><br>
  For UGREEN NAS with UGOS Pro, Synology NAS with DSM 6 or 7 and QNAP NAS with QTS. It also works with older DiskStations with DSM 6. DSM 7 and QNAP have only been tested with sample data so far.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/npm/v/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="npm"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/npm/dt/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="npm downloads"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/2Qt2beStr8/homebridge-nas-sensors/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors"><img src="https://img.shields.io/github/last-commit/2Qt2beStr8/homebridge-nas-sensors.svg?style=flat-square" alt="GitHub last commit"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-nas-sensors"><img src="https://img.shields.io/node/v/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="node"></a>
    <a href="https://github.com/homebridge/homebridge"><img src="https://img.shields.io/badge/homebridge-1.8%20%7C%202.x-0E94D2?style=flat-square" alt="Homebridge 1.8 and 2.x"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-nas-sensors/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@2qt2bestr8/homebridge-nas-sensors.svg?style=flat-square" alt="license"></a>
</p>

> [!NOTE]
> This is a beta. See [Testing status](#testing-status) for what has been tested so far. On a Synology DS213+ with DSM 6, signing in and the values in the Home app work. DSM 7 and QNAP have only been tested with sample data, and testers are wanted. Your feedback is very welcome.

## Screenshots

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/en/found.png" alt="Settings page with a sample NAS: the connection test shows all temperatures, drives and volumes" width="300">
</p>

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/en/list.png" alt="Settings page with a sample NAS: list of the NAS" width="300">
</p>

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/home/temperatures.png" alt="Apple Home showing the NAS temperature sensors" width="300">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/home/used-space.png" alt="Apple Home showing the used space of NAS volumes" width="300">
</p>

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/home/problem-contact.png" alt="Apple Home: the problem sensor of a Synology as a contact sensor, closed" width="300">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/home/problem-leak.png" alt="Apple Home: the problem sensor of a UGREEN NAS as a leak sensor, no leak" width="300">
</p>

## Why

A NAS usually stands in a corner and beeps when a drive fails. If nobody is there, nobody hears it. This plugin brings the NAS into the Home app: a sensor reports problems with a normal notification, without another app and without a cloud. Temperatures and used space are there as well, for automations and for a quick look.

## At a glance

| Value | In the Home app |
| --- | --- |
| **Problem** | One sensor that turns on when the NAS reports a problem with a drive, a volume, the fan or its temperature, when a temperature stays too high (if you set a limit), or when a volume is almost full |
| **Temperature** of the NAS and of every drive, also M.2 | Temperature sensors |
| **Used space** of every volume | Humidity sensors that show the used space in percent |
| **UPS** at the NAS | A battery with its charge |
| **Speed of the fan** | Not visible, but plugins such as [Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) can use it |

- **Only reads:** the plugin never changes anything on your NAS.
- **Drive standby:** on UGREEN, storage pools are read rarely because reading them wakes sleeping drives. A login wakes them once, so the plugin keeps it across restarts. QNAP drives and volumes are read every 6 hours.
- **No false alarms:** a problem has to be there in two readings, a too high temperature for 10 minutes, and a restart of Homebridge does not report it twice.
- **No cloud:** everything stays in your network.

## Coming soon

These ideas are planned. There is no date, and plans can change.

| Idea | What you get |
| --- | --- |
| **UPS over the network** | A sensor that reports a power failure. |

**What do you miss?** [Tell us your wish](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml). The form takes a minute, and you are welcome to write in English or German. If your wish is [already there](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues?q=is%3Aissue+label%3Aenhancement), give it a 👍 so we can see what matters most.

## In 3 steps

| Step | What you do |
| :---: | --- |
| **1** | Create an account for the plugin on the NAS, and install `@2qt2bestr8/homebridge-nas-sensors` in Homebridge. |
| **2** | Open the plugin settings, tap **Add a NAS**, tap **Search for NAS** or choose the brand and enter the address, enter the account, and tap **Test connection**. |
| **3** | Tap **Apply** and **Save**, restart Homebridge, and turn on the notifications of the sensor "Problem" in the Home app. |

## How it works

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/how-it-works.svg" alt="The plugin runs in Homebridge, reads your NAS once a minute and shows its values in the Home app." width="640">
</p>

## Contents

- [Requirements](#requirements)
- [Setup](#setup)
- [Search for NAS](#search-for-nas)
- [What appears in the Home app](#what-appears-in-the-home-app)
- [Too hot](#too-hot)
- [Normal or critical](#normal-or-critical)
- [With Smart Sensors](#with-smart-sensors)
- [Good to know](#good-to-know)
- [Configuration](#configuration)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)
- [Testing status](#testing-status)
- [Project roadmap](ROADMAP.md)
- [Support the project](#support-the-project)
- [Disclaimer and license](#disclaimer-and-license)

## Requirements

| Component | Requirement |
| --- | --- |
| Homebridge | 1.8.x or 2.x |
| Node.js | 22 (22.12 or later), 24 or 26 |
| NAS | UGREEN with UGOS Pro, for example of the DXP series, Synology with DSM 6 or 7, or QNAP with QTS |
| Account on the NAS | UGREEN and Synology: local administrator. QNAP: a normal local account with the role "System Monitoring", not an administrator. Always without two-factor authentication |

## Setup

1. Open the web interface of your NAS and create an account just for the plugin, with a long password that you use nowhere else. Leave two-factor authentication off for this account.
   - **UGREEN:** under **Control Panel > User Management**, a local user, for example `homebridge`. Make it an administrator, because UGOS only shows the values to administrators.
   - **Synology:** under **Control Panel > User & Group**, a user, for example `homebridge`. Make it a member of the group `administrators`.
   - **QNAP:** under **Control Panel > Privilege > Users**, a normal user, for example `homebridge`. Give it the role **System Monitoring**, and do not make it an administrator.
2. In the Homebridge UI, go to **Plugins**, search for `@2qt2bestr8/homebridge-nas-sensors` and install it.
3. Open the plugin settings and tap **Add a NAS**. Tap **Search for NAS**, or choose the **Brand** and enter the address, for example `192.168.1.20`. Then enter the new account.
4. Tap **Test connection**. The plugin shows all values it has found. Untick what you do not want to see in the Home app.
5. Tap **Apply**, then **Save** at the bottom, and restart Homebridge.
6. In the Home app, open the settings of the sensor **Problem** and turn on **Notifications**.

The settings page is in German if Homebridge is shown in German, and in English for every other language. The sensors get names in the same language.

It is a good idea to run the plugin as a [child bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges). A restart then only affects this plugin. A child bridge has to be added to the Home app once.

**Does Homebridge run on the NAS itself, in Docker?** Use the address of the NAS in your network here, too, not `localhost`.

## Search for NAS

The button **Search for NAS** on the settings page looks for UGREEN, Synology and QNAP NAS in your network. A hit shows the brand and the address. Tap it, and both are filled in.

- **Only when you tap the button.** The plugin never searches by itself.
- **Only your own network:** the private IPv4 networks of the computer that Homebridge runs on, at most 254 addresses per network, without Docker networks. At most 64 requests run at the same time, and each one gives up after one second.
- **No login:** the search only asks the usual port of each brand (UGREEN 9999, Synology 5000, QNAP 8080) with a simple request, and sends no user name and no password. The computer that Homebridge runs on is asked too, because Homebridge often runs on the NAS itself. If you have changed the port of your NAS, enter the address with the port and test the connection.
- **Nothing found?** Enter the address by hand. If Homebridge runs in Docker, the container needs the network mode `host`, or it only sees the network of Docker.

## What appears in the Home app

Every NAS is one accessory with several sensors. In the settings of the accessory, the Home app can show them as separate tiles.

**Problem** turns on when

- the NAS reports a warning or a failure of a drive,
- a volume or its storage pool has a problem or is being rebuilt,
- the NAS reports a problem with the fan or the temperature,
- a temperature has been too high for 10 minutes without a break, if you have set a limit (see [Too hot](#too-hot)),
- a volume is almost full. The limit is 90 % and can be changed or turned off,
- the NAS has not answered for 10 minutes, if you have turned that on.

The Homebridge log says what it is. If another problem appears while the sensor is on, it turns off for five seconds, so that you get a new notification.

**Used space** appears as a humidity sensor, because HomeKit has no type for it. The number is the used space in percent. If that bothers you, untick the volumes. The problem sensor still watches them.

**With more than one NAS,** the names of the sensors start with the name of the NAS, for example "DS213 Drive 1".

## Too hot

Under **Report as too hot from**, you set a limit in °C for three groups of values. The sensor "Problem" turns on when a temperature stays at or above its limit.

| Setting | Which temperatures | New NAS starts with |
| --- | --- | --- |
| `hotCpu` | CPU and system, which means all temperatures of the NAS itself | 90 °C |
| `hotDrive` | Hard drives and SATA SSDs | 55 °C |
| `hotM2` | M.2 drives, whose key starts with `m2-` | 75 °C |

- **Allowed:** 30 to 110. Empty or 0 turns a limit off. A NAS from before these settings has no limits, so nothing changes for it until you set them.
- **10 minutes without a break:** a short peak does not trigger anything. Because a problem also has to be there in two readings, the message comes about 11 minutes after the temperature first went too high. If the NAS does not answer in between, the 10 minutes start again.
- **It ends 3 °C below the limit:** with a limit of 55 °C, the problem ends at 52 °C or less.
- **Hidden values count:** a value that you hid in the Home app is still watched.
- **Missing values change nothing:** if a temperature could not be read, for example because a drive sleeps, the state stays as it was. A restart of Homebridge during a warning does not send it again.
- **Log:** for example `Drive 1: 57 °C, too hot`. On a German setup, `Festplatte 1: 57 °C, zu heiß`.

## Normal or critical

| Kind of message | In the Home app |
| --- | --- |
| Normal (contact sensor) | "Problem" was opened. |
| Critical (leak sensor) | A critical alert, also when the iPhone is silent. Apple Home words it like a water leak and only names the room, not the sensor. |

So if you choose critical, put the NAS into a room of its own in the Home app, for example "NAS". Otherwise you cannot tell what it is about.

If you change the kind later, notifications and automations of this sensor have to be set up again.

## With Smart Sensors

[Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) creates your own sensors from the values of all your Homebridge plugins, for example "drive 1 has been above 50 °C for 15 minutes" or "the fan is slower than 300 rpm". It finds all values of NAS Sensors by itself, also the speed of the fan, which the Home app cannot show.

## Good to know

- **Readings:** the plugin reads the NAS once a minute. Exceptions: UGREEN used space and pool state at the start and then at most every 6 hours while the drives are awake; QNAP drives and volumes every 6 hours.
- **Short breaks:** if the NAS does not answer, the last values stay for five minutes. After that, the Home app shows "No Response".
- **Sleeping drives:** the NAS may not report a temperature while a drive sleeps. The last one stays then.
- **A new drive in the same slot** takes over the sensor of the old one, with its room and automations.
- **A drive or volume that is gone** disappears with the next restart of Homebridge.
- **Several fans:** the speed is the one of the slowest fan.
- **External USB drives** are left out, because they come and go.
- **Drives in an expansion unit** (Synology) get the number of the unit in their name, for example "Drive 1-2".
- **Your existing NAS:** a NAS without the setting `brand` is a UGREEN NAS. Its ID and its sensors stay as they were, so rooms and automations are kept.

## Configuration

The settings page writes this for you. Example for `config.json`:

```json
{
  "platform": "NasSensors",
  "name": "NAS Sensors",
  "language": "en",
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

| Setting | Meaning |
| --- | --- |
| `readSystemTemperature` | Synology only. `true` reads the temperature and the overheating warning of the NAS itself, which accesses the drives every minute. Default: `false` |
| `brand` | `ugreen`, `synology` or `qnap`. Without it, the NAS is a UGREEN NAS |
| `address` | IP address or name of the NAS. Without a port, the usual one of the brand is used (see below). A port that you enter wins |
| `show` | `contact` (normal) or `leak` (critical) |
| `full` | A volume is reported from this percentage. `0` turns it off |
| `hotCpu` | A temperature of the NAS itself (CPU, system) is reported as too hot from this value, in °C. 30 to 110. Missing or `0` turns it off |
| `hotDrive` | The same for hard drives and SATA SSDs |
| `hotM2` | The same for M.2 drives |
| `offline` | Also report when the NAS does not answer for 10 minutes |
| `hide` | Values that do not appear in the Home app |
| `language` | `en` or `de`, for the names of the sensors |
| `debug` | Write more to the log |

The usual ports of the web interface:

| Brand | `http://` | `https://` |
| --- | :---: | :---: |
| UGREEN | 9999 | 9443 |
| Synology | 5000 | 5001 |
| QNAP | 8080 | 443 |

## Security

- The plugin only talks to your NAS, in your own network. It only reads values. It sends nothing to the internet and collects no data.
- **The account:** on UGREEN and Synology it is an administrator, because the values are only shown to administrators. On QNAP, a normal account with the role "System Monitoring" is enough. The password is stored in the `config.json` of Homebridge, in plain text. On UGREEN and Synology, the plugin also keeps its current login (not the password, only a scrambled check value that shows whether it has changed) in the folder `nas-sensors` next to it, readable only by the user of Homebridge. So create an account just for the plugin, use a password that you use nowhere else, and do not share your backups.
- **The connection:** UGOS encrypts the password for the login, also without HTTPS. Synology gets the password in the body of the request, and QNAP wants it in base64, which is no protection. So use `https://` for these two if you can. By default, the plugin accepts a NAS HTTPS certificate without checking it, to keep working with self-signed certificates. In each NAS settings page you can turn on **Verify the HTTPS certificate**. Do this only when the certificate is trusted by Node.js; for a self-signed certificate, add its issuing CA to Node.js' trust store first. When verification is off, a device on the network could impersonate your NAS.
- **The search for NAS** sends no login, and only runs when you tap the button.
- **Not a replacement for backups:** a message can fail to arrive, for example without power or internet.

## Troubleshooting

| Log | What to do |
| --- | --- |
| `The NAS does not answer` | Is the NAS on, and is the address right? The normal port is 9999 (UGREEN), 5000 (Synology) or 8080 (QNAP). |
| `there is no UGREEN NAS with UGOS Pro` | Something else answers at this address, or the brand is wrong. Check the address, the port and the brand. |
| `there is no Synology NAS with DSM` | The same for Synology. |
| `there is no QNAP NAS with QTS` | The same for QNAP. |
| `The NAS refused the user name or password` | Correct it in the plugin settings. After several wrong attempts, the NAS locks you out for a while. |
| `This account uses two-factor authentication` | Create an account without it for the plugin. |
| `This account may not read the values` | UGREEN and Synology: the account has to be an administrator. QNAP: it needs the role "System Monitoring". |
| `hotCpu has to be between 30 and 110` | The limit is outside the allowed range. The warning is off until you correct it in the plugin settings. The same for `hotDrive` and `hotM2`. |

**Is a value missing or wrong?** Open your NAS on the settings page, then **Is a value missing or wrong?** and **Create report**. The report keeps useful hardware values and standard drive labels, while anonymizing free-form notes, custom labels, serial numbers, addresses and names. Please check it before posting. [Send it with this form](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-report.yml).

Still stuck? Turn on **Write more to the log** under **More settings** and [report a bug](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=bug-report.yml).

## Known limitations

- UGREEN, Synology and QNAP have no official interface for other programs. The plugin uses the ones of the web interfaces, which can change with an update of the NAS.
- **Login and sleeping drives (UGREEN):** every new login wakes sleeping drives once. The plugin keeps its login across restarts, but signs in anew when UGOS no longer accepts it, and **Test the connection** in the settings always signs in. On a DXP2800, the drives fell asleep while the plugin was reading every minute. After an update and a restart of the child bridge, the drives of the DXP2800 stayed asleep.
- **Synology drive standby:** on a DS213+ with DSM 6, a login and the question about the device access the drives, the storage list does not. So the plugin asks about the device only once for each login. Whether the storage list wakes sleeping drives is not yet known, because the drives of the test device never went to standby.
- **Synology system temperature:** off by default. With **Read the system temperature**, the drives are accessed every minute. Without it, there is no temperature of the NAS itself, no overheating warning from DSM, and the limit for CPU and system has nothing to check.
- **QNAP drive standby:** not yet tested on a real device; please report what you observe.
- Accounts with two-factor authentication do not work.
- If Homebridge runs on the NAS itself, it cannot report that the NAS is off.
- The words of a notification come from Apple Home.
- The limit for M.2 drives only applies to drives whose key starts with `m2-`. A drive with another key is judged by the limit for hard drives.

## Testing status

| | Status |
| --- | --- |
| Automatic tests on Node.js 22, 24 and 26 | Yes |
| Real Homebridge 2 with a simulated NAS: values, problems, restart | Yes, automatically with every change |
| Values in Smart Sensors | Yes, automatically with every change |
| Settings page in the real Homebridge UI: add, test, change and delete a NAS | Yes, automatically with every change |
| Real UGREEN NAS and the Home app | Yes: DXP2800 with UGOS Pro 1.22.1, values and Home app |
| Synology with DSM 6 | Yes: DS213+ with DSM 6.2.4, sign-in, values and Home app |
| Synology with DSM 7 and QNAP (QTS) | Only tested with sample data, testers wanted |
| Search for NAS | Yes: finds a real UGREEN DXP2800 and a real Synology DS213+ in the network |
| Warning for too high temperatures | Yes: on a real UGREEN DXP2800 |
| UPS | Not yet |

Does it work for you? [Tell us what works](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-works.yml). Especially with a Synology with DSM 7 or a QNAP NAS.

## Support the project

The plugin is free and stays free. If you like it, you can [buy me a coffee with PayPal](https://www.paypal.me/2Qt2beStr8). It is voluntary, and it does not unlock anything.

## Disclaimer and license

- This is an independent hobby project. It is **not an official product of UGREEN, Synology, QNAP, Apple or Homebridge**. None of them is involved in it or is responsible for it.
- UGREEN, NASync, UGOS, Synology, QNAP, Apple, Apple Home, HomeKit, iPhone, Homebridge and all other product and company names belong to their respective owners. They are only used to describe what the plugin works with.
- The software is provided "as is", without warranty of any kind, and you use it at your own risk. See the [license](./LICENSE).

**License:** [MIT](./LICENSE). Release history: [CHANGELOG](./CHANGELOG.md).
