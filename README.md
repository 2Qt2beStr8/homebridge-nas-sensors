# NAS Sensors for Homebridge

### 🇩🇪 [Deutsche Anleitung: hier klicken](https://github.com/2Qt2beStr8/homebridge-nas-sensors/blob/main/docs/README.de.md)

<br>

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/logo.png" alt="Logo: a NAS with two drives under a yellow roof" width="160">
</p>

<p align="center">
  <strong>Your NAS in Apple Home: temperatures, drives and used space, and a notification when something is wrong.</strong><br>
  For UGREEN NAS with UGOS Pro, Synology NAS with DSM and QNAP NAS with QTS. QNAP drive SMART data is deliberately not queried, to avoid waking sleeping drives.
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
> This is a beta. See [Testing status](#testing-status) for what has been tested so far. Your feedback is very welcome.

## Screenshots

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/en/found.png" alt="Settings page with a sample NAS: the connection test shows all temperatures, drives and volumes" width="300">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/images/en/list.png" alt="Settings page with a sample NAS: list of the NAS" width="300">
</p>

## Why

A NAS usually stands in a corner and beeps when a drive fails. If nobody is there, nobody hears it. This plugin brings the NAS into the Home app: a sensor reports problems with a normal notification, without another app and without a cloud. Temperatures and used space are there as well, for automations and for a quick look.

## At a glance

| Value | In the Home app |
| --- | --- |
| **Problem** | One sensor that turns on when the NAS reports a problem with a drive, a volume, the fan or its temperature, or when a volume is almost full |
| **Temperature** of the NAS and of every drive, also M.2 | Temperature sensors |
| **Used space** of every volume | Humidity sensors that show the used space in percent |
| **UPS** at the NAS | A battery with its charge |
| **Speed of the fan** | Not visible, but plugins such as [Smart Sensors](https://github.com/2Qt2beStr8/homebridge-smart-sensors) can use it |

- **Only reads:** the plugin never changes anything on your NAS.
- **Lets drives sleep:** it leaves out the SMART queries, because they wake up sleeping drives.
- **No false alarms:** a problem has to be there in two readings, and a restart of Homebridge does not report it twice.
- **No cloud:** everything stays in your network.

## Coming soon

These ideas are planned. There is no date, and plans can change.

| Idea | What you get |
| --- | --- |
| **More QNAP drive information without SMART polling** | Drive health and temperature without waking sleeping disks, if a safe interface can be verified. |
| **UPS over the network** | A sensor that reports a power failure. |

**What do you miss?** [Tell us your wish](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=feature-request.yml). The form takes a minute, and you are welcome to write in English or German. If your wish is [already there](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues?q=is%3Aissue+label%3Aenhancement), give it a 👍 so we can see what matters most.

## In 3 steps

| Step | What you do |
| :---: | --- |
| **1** | Create an account for the plugin on the NAS, and install `@2qt2bestr8/homebridge-nas-sensors` in Homebridge. |
| **2** | Open the plugin settings, tap **Add a NAS**, enter the address and the account, and tap **Test connection**. |
| **3** | Tap **Apply** and **Save**, restart Homebridge, and turn on the notifications of the sensor "Problem" in the Home app. |

## How it works

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-nas-sensors/main/docs/how-it-works.svg" alt="The plugin runs in Homebridge, reads your NAS once a minute and shows its values in the Home app." width="640">
</p>

## Contents

- [Requirements](#requirements)
- [Setup](#setup)
- [What appears in the Home app](#what-appears-in-the-home-app)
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
| NAS | UGREEN with UGOS Pro, Synology with DSM, or QNAP with QTS |
| Account on the NAS | Local, administrator, without two-factor authentication |

## Setup

1. Open the web interface of your NAS and create an account just for the plugin: a local user, for example `homebridge`, with a long password that you use nowhere else. Grant the permissions required to read system and storage information. Leave two-factor authentication off for this account.
2. In the Homebridge UI, go to **Plugins**, search for `@2qt2bestr8/homebridge-nas-sensors` and install it.
3. Open the plugin settings and tap **Add a NAS**. Select the manufacturer (UGREEN, Synology or QNAP), then enter the address, for example `192.168.1.20`, and the new account.
4. Tap **Test connection**. The plugin shows all values it has found. Untick what you do not want to see in the Home app.
5. Tap **Apply**, then **Save** at the bottom, and restart Homebridge.
6. In the Home app, open the settings of the sensor **Problem** and turn on **Notifications**.

The settings page is in German if Homebridge is shown in German, and in English for every other language. The sensors get names in the same language.

It is a good idea to run the plugin as a [child bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges). A restart then only affects this plugin. A child bridge has to be added to the Home app once.

**Does Homebridge run on the NAS itself, in Docker?** Use the address of the NAS in your network here, too, not `localhost`.

## What appears in the Home app

Every NAS is one accessory with several sensors. In the settings of the accessory, the Home app can show them as separate tiles.

**Problem** turns on when

- the NAS reports a warning or a failure of a drive,
- a volume or its storage pool has a problem or is being rebuilt,
- the NAS reports a problem with the fan or the temperature,
- a volume is almost full. The limit is 90 % and can be changed or turned off,
- the NAS has not answered for 10 minutes, if you have turned that on.

The Homebridge log says what it is. If another problem appears while the sensor is on, it turns off for five seconds, so that you get a new notification.

**Used space** appears as a humidity sensor, because HomeKit has no type for it. The number is the used space in percent. If that bothers you, untick the volumes. The problem sensor still watches them.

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

- **Readings:** the plugin reads the NAS once a minute.
- **Short breaks:** if the NAS does not answer, the last values stay for five minutes. After that, the Home app shows "No Response".
- **Sleeping drives:** SMART queries are deliberately avoided. QNAP drive details are therefore not currently shown; DSM and UGOS storage information is read using their non-SMART interfaces.
- **A new drive in the same slot** takes over the sensor of the old one, with its room and automations.
- **A drive or volume that is gone** disappears with the next restart of Homebridge.
- **Several fans:** the speed is the one of the slowest fan.
- **External USB drives** are left out, because they come and go.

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
      "offline": false,
      "hide": ["volume:volume2"]
    }
  ]
}
```

| Setting | Meaning |
| --- | --- |
| `brand` | `ugreen`, `synology` or `qnap` (old configurations default to `ugreen`) |
| `address` | IP address or name of the NAS. Without a port, `9999` is used. With `https://` in front, it is `9443` |
| `show` | `contact` (normal) or `leak` (critical) |
| `full` | A volume is reported from this percentage. `0` turns it off |
| `offline` | Also report when the NAS does not answer for 10 minutes |
| `hide` | Values that do not appear in the Home app |
| `language` | `en` or `de`, for the names of the sensors |
| `debug` | Write more to the log |

## Security

- The plugin only talks to your NAS, in your own network. It only reads values. It sends nothing to the internet and collects no data.
- **The account is an administrator**, because UGOS does not show the values to others. Its password is stored in the `config.json` of Homebridge, in plain text. So create an account just for the plugin, use a password that you use nowhere else, and do not share your backups.
- **The connection:** UGOS encrypts the password for the login, also without HTTPS. If you use `https://`, the plugin accepts the certificate of the NAS without checking it, because a NAS makes its certificate itself.
- **Not a replacement for backups:** a message can fail to arrive, for example without power or internet.

## Troubleshooting

| Log | What to do |
| --- | --- |
| `The NAS does not answer` | Is the NAS on, and is the address right? The normal port is 9999. |
| `there is no UGREEN NAS with UGOS Pro` | Something else answers at this address. Check the address and the port. |
| `The NAS refused the user name or password` | Correct it in the plugin settings. After several wrong attempts, the NAS locks you out for a while. |
| `This account uses two-factor authentication` | Create an account without it for the plugin. |
| `This account may not read the values` | The account has to be an administrator. |

**Is a value missing or wrong?** Open your NAS on the settings page, then **Is a value missing or wrong?** and **Create report**. The report has the answers of your NAS without serial numbers, addresses and names of people. [Send it with this form](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-report.yml).

Still stuck? Turn on **Write more to the log** under **More settings** and [report a bug](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=bug-report.yml).

## Known limitations

- UGREEN has no official interface for other programs. The plugin uses the one of the web interface, which can change with an update of UGOS.
- Accounts with two-factor authentication do not work.
- If Homebridge runs on the NAS itself, it cannot report that the NAS is off.
- The words of a notification come from Apple Home.

## Testing status

| | Status |
| --- | --- |
| Automatic tests on Node.js 22, 24 and 26 | Yes |
| Real Homebridge 2 with a simulated NAS: values, problems, restart | Yes, automatically with every change |
| Values in Smart Sensors | Yes, automatically with every change |
| Settings page in the real Homebridge UI: add, test, change and delete a NAS | Yes, automatically with every change |
| Real UGREEN, Synology and QNAP NAS and the Home app | Not yet |
| UPS | Not yet |

Does it work for you? [Tell us what works](https://github.com/2Qt2beStr8/homebridge-nas-sensors/issues/new?template=nas-works.yml).

## Support the project

The plugin is free and stays free. If you like it, you can [buy me a coffee with PayPal](https://www.paypal.me/2Qt2beStr8). It is voluntary, and it does not unlock anything.

## Disclaimer and license

- This is an independent hobby project. It is **not an official product of UGREEN, Synology, QNAP, Apple or Homebridge**. None of them is involved in it or is responsible for it.
- UGREEN, NASync, UGOS, Synology, QNAP, Apple, Apple Home, HomeKit, iPhone, Homebridge and all other product and company names belong to their respective owners. They are only used to describe what the plugin works with.
- The software is provided "as is", without warranty of any kind, and you use it at your own risk. See the [license](./LICENSE).

**License:** [MIT](./LICENSE). Release history: [CHANGELOG](./CHANGELOG.md).
