# ESP RFID - Access Control with ESP32, RC522 PN532 Wiegand RDM6300

[![Chat at https://gitter.im/esp-rfid/Lobby](https://badges.gitter.im/esp-rfid.svg)](https://gitter.im/esp-rfid/Lobby) [![Backers on Open Collective](https://opencollective.com/esp-rfid/backers/badge.svg)](#backers) [![Sponsors on Open Collective](https://opencollective.com/esp-rfid/sponsors/badge.svg)](#sponsors)

Access Control system using a cheap MFRC522, PN532 RFID, RDM6300 readers or Wiegand RFID readers and Espressif's ESP32 Microcontroller.

> This is an ESP32 port of [esp-rfid](https://github.com/esprfid/esp-rfid), which was written for the ESP8266. See [Porting notes](#porting-notes-esp8266--esp32) for what changed.

![Showcase Gif](https://raw.githubusercontent.com/esprfid/esp-rfid/stable/demo/showcase.gif)[![Board](https://raw.githubusercontent.com/esprfid/esp-rfid/stable/demo/board.jpg)](https://www.tindie.com/products/nardev/esp-rfid-relay-blue-board/)

## Features
### For Users
* Minimal effort for setting up your Access Control system, just flash and everything can be configured via Web UI
* Capable of managing up to 1.000 Users (even more is possible)
* Great for Maker Spaces, Labs, Schools, etc
* Cheap to build and easy to maintain
### For Tinkerers
* Open Source (minimum amount of hardcoded variable, this means more freedom)
* Using WebSocket protocol to exchange data between Hardware and Web Browser
* Data is encoded as JSON object
* Records are Timestamped (Time synced from a NTP Server)
* MQTT enabled
* Bootstrap, jQuery, FooTables for beautiful Web Pages for both Mobile and Desktop Screens
* Thanks to ESPAsyncWebServer Library communication is Asynchronous
### Official Hardware
* Small size form factor, sometimes it is possible to glue it into existing readers.
* Single power source to power 12V/2A powers ESP12 module, RFID Wiegand Reader and magnetic lock for opening doors.
* Exposed programming pins for ESP8266
* Regarding hardware design, you get multiple possible setup options:
* Forward Bell ringing on reader to MCU or pass it out of board
* Track Door Status
* Control reader’s status LED
* Control reader’s status BUZZER sound *
* Power reader, lock and the board through single 12V, 2A PSU
* Optionally power magnetic lock through external AC/DC PSU
* Possible to use any kind and any type of Wiegand readers
* Enables you to make IOT Access System with very little wiring
* Fits in an universal enclosures with DIN mount
* Open Source Hardware

Get more information and see accessory options from [Tindie Store](https://www.tindie.com/products/nardev/esp-rfid-relay-blue-board/)

| What are others saying about esp-rfid? |
| ---- |
| _“Hi, nice project.”_ – [@Rotzbua]() |
| _“Your app works like a charm”_ – [@tueddy ]() |
| _“Just stumbled upon this project while planning to do something similar. Very beautifully done!”_ – [@LifeP]() |
| _“Hello, I've come across your project and first of all… wow - thanks to all contributors for your hard work!”_ – [@byt3w4rri0r]() |
| _“Brilliant work.”_ – [@danbicks]() |
| _“This is an impressive project.”_ – [@appi1]() |
| _“I'd like to thank every single contributor for creating this epic project.”_ – [@TheCellMc]() |
| _“Congratulations for your awesome work! This project is absolutely brilliant.”_ – [@quikote]() |

## Getting Started
This project still in its development phase. New features (and also bugs) are introduced often and some functions may become deprecated. Please feel free to comment or give feedback.

* Get the latest release from [here](https://github.com/esprfid/esp-rfid/releases).
* See [Known Issues](https://github.com/esprfid/esp-rfid#known-issues) before starting right away.
* See [Security](https://github.com/esprfid/esp-rfid#security) for your safety.
* See [ChangeLog](https://github.com/esprfid/esp-rfid/blob/dev/CHANGELOG.md)

### What You Will Need
### Hardware
* [Official ESP-RFID Relay Board](https://www.tindie.com/products/nardev/esp-rfid-relay-blue-board/)
or
* An ESP32 module or development board (ESP32-WROOM-32 based, e.g. **ESP32 DevKitC**, **NodeMCU-32S**, **DOIT ESP32 DEVKIT V1**) with at least **4MBytes Flash**. The original ESP8266 boards (and the official ESP8266 relay board) are not supported by this port.
* A MFRC522 RFID PCD Module or PN532 NFC Reader Module or RDM6300 125KHz RFID Module Wiegand based RFID reader
* A Relay Module (or you can build your own circuit)
* n quantity of Mifare Classic 1KB (recommended due to available code base) PICCs (RFID Tags) equivalent to User Number

### Software

#### Using Compiled Binaries
Download compiled binaries from GitHub Releases page
https://github.com/esprfid/esp-rfid/releases

Each build produces two images in `/bin`:

* `generic-full.bin` – bootloader, partition table and firmware in one file. Use this for the **first flash** of a blank ESP32, written at address `0x0`:
  ```
  esptool.py --chip esp32 --baud 921600 write_flash 0x0 generic-full.bin
  ```
* `generic.bin` – firmware only. Use this for **updates through the web UI** (Settings → Update), or flash it at `0x10000` on a board that already runs esp-rfid.

On Windows you can use **"flash.bat"** (it needs `esptool` installed with `pip install esptool`). It asks which COM port the ESP32 is connected to and then flashes it. Any other ESP32 flashing tool (e.g. Espressif's Flash Download Tool or the web-based ESP Web Flasher) works too.

#### Building With PlatformIO

The build environment is based on [PlatformIO](http://platformio.org). Follow the instructions found here: http://platformio.org/#!/get-started for installing it but skip the ```platform init``` step as this has already been done, modified and it is included in this repository. In summary:

```
sudo pip install -U pip setuptools
sudo pip install -U platformio
git clone https://github.com/gridstorm/esp32-rfid.git
cd esp32-rfid
platformio run
```

When you run ```platformio run``` for the first time, it will download the toolchains and all necessary libraries automatically.

##### Useful commands:

* ```platformio run``` - process/build all targets
* ```platformio run -e generic -t upload``` - process/build and flash the generic ESP32 (esp32dev) target
* ```platformio run -e debug -t upload -t monitor``` - flash the debug build and open the serial monitor (with the ESP32 exception decoder)
* ```platformio run -t clean``` - clean project (remove compiled files)

The resulting (built) image(s) can be found in the directory ```/bin``` created during the build process.

##### How to modify the project

If you want to modify the code, you can read more info in the [CONTRIBUTING](./CONTRIBUTING.md) file.


### Pin Layout

The following table shows the typical pin layout used for connecting readers hardware to ESP:

| ESP32   | Wiegand | PN532 | MFRC522 | RDM6300 | Relay |
|--------:|:-------:|:-----:|:-------:|:-------:|:-----:|
| GPIO-05 |         | SS    | SDA/SS  |         |       |
| GPIO-18 |         | SCK   | SCK     |         |       |
| GPIO-19 |         | MISO  | MISO    |         |       |
| GPIO-23 |         | MOSI  | MOSI    |         |       |
| GPIO-25 | D0      |       |         |         |       |
| GPIO-26 | D1      |       |         |         |       |
| GPIO-16 |         |       |         | TX      |       |
| GPIO-04 |         |       |         |         | IN    |

MFRC522 and PN532 use the ESP32's default VSPI pins (SCK 18, MISO 19, MOSI 23). The SS pin, Wiegand D0/D1, the RDM6300 pin and all other I/O can be changed on the settings page. The RDM6300 is read through hardware UART2, so any input-capable pin can be used.

Things to keep in mind when choosing ESP32 pins:

* **The ESP32 is a 3.3V part and its pins are not 5V tolerant.** Many Wiegand readers output 5V on D0/D1 and the RDM6300 TX line is 5V, so use a level shifter or a voltage divider.
* GPIO 34, 35, 36 and 39 are input only and have no internal pull-ups. They can be used for Wiegand, RDM6300, door status and doorbell, but need external pull-up resistors where the signal is open-collector.
* GPIO 6–11 are connected to the flash chip and must not be used (they are not offered in the UI).
* GPIO 0, 2, 5, 12 and 15 are strapping pins. In particular GPIO 12 must be low at boot or the ESP32 will not start, so avoid putting a pull-up on it.
* On ESP32-WROVER modules GPIO 16 and 17 are used by the PSRAM; pick another RDM6300 pin there.

### Porting notes (ESP8266 → ESP32)

* Built with PlatformIO `espressif32` (Arduino-ESP32 core 2.0.x), board `esp32dev`, default 4MB partition table (two 1.25MB OTA slots + ~1.4MB data).
* **Filesystem:** SPIFFS was replaced by **LittleFS**. Users are stored in the `/P` folder as before. Settings and users from an ESP8266 device cannot be carried over directly, so use *Backup* in the web UI on the old device and *Restore* on the new one.
* **WiFi:** the ESP8266 WiFi event handlers were replaced by ESP32 `WiFi.onEvent()` callbacks, and network scanning uses the ESP32 async scan.
* **RDM6300:** reads through hardware UART2 instead of `SoftwareSerial`.
* **Readers:** the MFRC522 uses the hardware VSPI bus, and the PN532 uses software SPI on the same pins (18/19/23). Default SS is GPIO 5.
* **OTA update:** uses the ESP32 `Update` library and the second OTA partition.
* **Time:** NTP is started with `configTzTime()` using the POSIX timezone string from the settings.
* **Web UI:** the GPIO dropdowns now list ESP32 pins.

### Steps
* First, flash `generic-full.bin` at `0x0` (you can use /bin/flash.bat on Windows), or build and upload with PlatformIO
* (optional) Fire up your serial monitor to get informed
* Search for Wireless Network "esp-rfid-xxxxxx" and connect to it (It should be an open network and does not require password)
* Open your browser and visit either "http://192.168.4.1" or "http://esp-rfid.local" (.local needs Bonjour installed on your computer).
* Log on to ESP, default password is "admin"
* Go to "Settings" page
* Configure your amazing access control device. Push "Scan" button to join your wireless network, configure RFID hardware, Relay Module.
* Save settings, when rebooted your ESP will try to join your wireless network.
* Check your new IP address from serial monitor and connect to your ESP again. (You can also connect to "http://esp-rfid.local")
* Go to "Users" page
* Scan a PICC (RFID Tag) then it should glimpse on your Browser's screen.
* Type "User Name" or "Label" for the PICC you scanned.
* Choose "Allow Access" if you want to
* Click "Add"
* Congratulations, everything went well, if you encounter any issue feel free to ask help on GitHub.

### MQTT
You can integrate ESP-RFID with other systems using MQTT. Read the [additional documentation](./README-MQTT.md) for all the details.

### Known Issues
* You need to connect your MFRC522 reader to your ESP properly or you will end up with a boot loop
* Please also check [GitHub issues](https://github.com/esprfid/esp-rfid/issues).

#### Time
We are syncing time from a NTP Server (in Client -aka infrastructure- Mode). This will require ESP to have an Internet connection. Additionally your ESP can also work without Internet connection (Access Point -aka Ad-Hoc- Mode), without giving up functionality.
This will require you to sync time manually. ESP can store and hold time for you approximately 51 days without major issues, device time can drift from actual time depending on usage, temperature, etc. so you have to login to settings page and sync it in a timely fashion.
Timezones are supported with automatic switch to and from daylight saving time.

## **Security**
We assume **ESP-RFID** project -as a whole- does not offer strong security. There are PICCs available that their UID (Unique Identification Numbers) can be set manually (Currently esp-rfid relies only UID to identify its users). Also there may be a bug in the code that may result free access to your belongings. And also, like every other network connected device esp-rfid is vulnerable to many attacks including Man-in-the-middle, Brute-force, etc.

This is a simple, hobby grade project, do not use it where strong security is needed.

What can be done to increase security? (by you and by us)

* We are working on more secure ways to Authenticate RFID Tags.
* You can disable wireless network to reduce attack surface. (This can be configured in Web UI Settings page)
* Choose a strong password for the Web UI

## Scalability
Since we are limited on both flash and ram size things may get ugly at some point in the future. You can find out some test results below.

### Tests

#### 1) How many RFID Tag can be handled?
Restore some randomly generated user data on File System worth:

* 1000 separate "userfile"
* random 4 Bytes long UID and
* random User Names and
* 4 bytes random Unix Time Stamp
* each have "access type" 1 byte integer "1" or "0".

Total 122,880 Bytes

At least 1000 unique User (RFID Tag) can be handled, the test were performed on WeMos D1 mini.

#### Additional testing is needed:

* Logging needs testing. How long should it need to log access? What if a Boss needs whole year log?
* Reliability on Flash (these NOR Flash have limited write cycle on their cells). It depends on manufacturer choice of Flash Chip and usage.

## Community

[![Chat at https://gitter.im/esp-rfid/Lobby](https://badges.gitter.im/esp-rfid.svg)](https://gitter.im/esp-rfid/Lobby) Join community chat on Gitter

### Projects that are based on esp-rfid

* [ESP-IO](https://github.com/Pako2/EventGhostPlugins/tree/master/ESP-IO) Project to manipulate GPIOs with EventGhost
* [ESP-RCM](https://github.com/Pako2/esp-rcm) Room Climate Monitor with ESP8266, HTU21D, Si7021, AM2320
* [ESP-RFID-PY](https://github.com/esprfid/esp-rfid-py) Micro-Python implementation of esp-rfid is also made available by @iBobik

### Acknowledgements

- @rneurink
- @thunderace
- @zeraien
- @nardev
- @romanzava
- @arduino12
- @Pako2
- @marelab

See [ChangeLog](https://github.com/esprfid/esp-rfid/blob/dev/CHANGELOG.md)

## Donations
[![OC](https://opencollective.com/esp-rfid/tiers/esp-rfid-user.svg?avatarHeight=56)](https://opencollective.com/esp-rfid)

Developing fully open, extensively tested embedded software is hard and time consuming work. Please consider making donations to support developers behind this beautiful software.

Donations **transparently** processed by **[Open Collective](https://opencollective.com/how-it-works)** and expenses are being made public by OC's open ledger.

* 2017-10-03 [steinar-t](https://github.com/steinar-t)
* 2017-12-10 [saschaludwig](https://github.com/saschaludwig)
* 2018-10-02 Dennis Parsch
* 2019-01-12 Chris-topher Slater
* 2019-04-23 Klaus Blum
* 2019-04-25 Andre Dieteich

## Contributors

This project exists thanks to all the people who contribute. 
<a href="https://github.com/esprfid/esp-rfid/graphs/contributors"><img src="https://opencollective.com/esp-rfid/contributors.svg?width=890&button=false" /></a>

## License
The code parts written by ESP-RFID project's authors are licensed under [MIT License](https://github.com/esprfid/esp-rfid/blob/stable/LICENSE), 3rd party libraries that are used by this project are licensed under different license schemes, please check them out as well.
