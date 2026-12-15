# CivSwitchFS-kaiHEN

> [!IMPORTANT]
> Thanks to [**Slapah**](https://github.com/byizmysh/IZCIVSwitch/blob/main/NOTICE.md#upstream) for the ns2jb filesystem port to CivSwitch and [**Kurumuz**](https://gitlab.com/kurumuz/ns2jb) for the improved fork of ns2jb from [**pepsipu**](https://gitlab.com/pepsipu/ns2jb), which laid the groundwork for this research. All kudos goes to them for the Civ FS port :heart: This is a fork of CivSwitchFS which is by **Nerisma**, who did the difficult work of getting FS acquisition work locally!

CivSwitchFS provides **access to FS privileges** through an elevated fsp-srv handle. It runs inside the **CivSwitch Remote JS Loader**. The FS access can be chained into a full **kaiHEN boot** (homebrew enabler), which is what this fork provides, see [Booting kaiHEN](#usage).

## A bit of a preface

Smol demo of CivSwitchFS: https://streamable.com/bhgobg

Smol demo of CivSwitchFS booting KaiHEN: https://youtu.be/2pGN9HiXaZg (skip from 0:40 to 4:00)

CivSwitchFS is **semi-untethered**, RPC was fully removed :tada: ! It should also be more consistent for any hardware.

## Repo state

This is meant to be sharing early code. It's not cleaned properly. The branch is called slop for a reason.

There will be updates, and you'll need to update manually.

Beware that fs vuln can be risky to utilize and may corrupt things like your save file, or more. If you want minimal brick risk, then wait on. Meanwhile, see [BRICK_RISKS](./BRICK_RISKS.md).

### Tested configuration

- Nintendo Switch 2, firmware **23.0.1** (only exFAT fw tested, FAT32 should work too). Do not use on lower firmware!
- **Civilization VII 1.0.0**, physical cartridge
- CivSwitch Remote JS Loader already running (follow [CivSwitch instructions](https://github.com/Gezine/CivSwitch))
- kaiHEN 20261201 (later versions may not work)

### Requirements

- Node.js **20 or later** and npm
- A Switch 2 with the CivSwitch Remote JS Loader already running and reachable on the local network when installing persistence or sending a payload
- A microSD card, formatted fat32 or exfat (can be non-express, press home on micronag)
- A Switch 1 or 2 game, physical or digital, can be a demo.

## Usage

Install dependencies once from this repository:

~~~sh
npm install
~~~

### Persist the whole kaiHEN chain (recommended)

0. Set up your save file with CivSwitch. You may need to go to Data Management
   to delete your save file and reinstall it occasionally. [This esp32 LDN
   approach](https://github.com/SeanHeuc/CivSwitch/tree/main/esp32-ldn-civ7)
   is highly recommended.
1. Download our kaiHEN 20261201 release for SD card use
   (`kaiHEN-20261201-civswitchfs.zip`, e.g. from
   [here](https://github.com/s8n/CivSwitchFS-kaiHEN/releases/)), copy the
   contents of its `sdcard/` folder to the root of your microSD card, also
   copy `bootstrap.bin` to `/kaihen/bin/bootstrap.bin` (our chain reads it
   from the card, unlike upstream's own acquisition tool), and then insert
   the card **before** you start. Alternatively, download and extract an
   upstream [ouncebrew/kaihen](https://github.com/ouncebrew/kaihen)
   release zip and run:

   ```sh
   npm run build:sd -- /path/to/extracted-release
   ```

   Copy the output (`dist/sd/`) to the card root.
2. Set up a network connection that won't get you Nintendo server access.
   Be very careful with this. If you don't know how to do this right,
   DO NOT USE THIS YET. It's not worth the risk of getting the blacklist
   update that'll lock you out of Civ 7 without a reboot. If you will set up
   90DNS, follow the [instructions on Gitlab](https://a.gitlab.io/90dns/)
   precisely, do not skip any steps.
3. Boot into CivSwitch console by going to Civ 7 -> Load Game.
   Wait for `Awaiting payload`.
4. From this repository's folder, run the launcher with your console's IP
   address:

   ```sh
   npm run persist:chain -- <console-ip>
   ```

5. Wait for about a minute while the save file is set up.
6. Close Civilization VII normally. All subsequent starts of Civ 7 will automatically acquire FS then run kaiHEN.
7. After finishing the CivSwitchFS-kaiHEN runs, hold R while opening a switch 2 game.
   The first time, HEN only records the game's signing policy and the game starts
   as usual. The next R-held launch opens hbmenu. If it doesn't work, restart your system and run Civ7 to try again.
8. HEN lasts until the console restarts. To use homebrew again after a restart, go into Civ7 and hit load again.


**Tip:** You can go to Civ 7 settings -> Console to disable opening movies.

#### Split persistent save

The `--split` flag installs a promotion-only save that loads the kaiHEN
chain from the SD card at `/kaihen/payload.js` instead of embedding it.
kaiHEN updates become an SD file copy — replace `payload.js` on the card
without touching the save.

   ```sh
   npm run persist:split -- <console-ip>
   ```

> `npm run persist:chain` installs the full chain in the save.
> `npm run persist:split` installs promotion only; kaiHEN loads from the
> SD card, so updates are just an SD file copy.

The `payload.js` file is included in our release zip
(`kaiHEN-20261201-civswitchfs.zip`) under `sdcard/kaihen/`. If you are
using an upstream release instead, `npm run build:sd` prepares the full
SD card tree including `payload.js` and `kaihen-civswitch.json` (see
step 1 above). To build only `payload.js`:

   ```sh
   npm run build:payload
   ```

This writes `dist/payload.js`. Copy it to `/kaihen/payload.js` on the SD
card alongside the kaiHEN files from the upstream zip.

#### Stream the log to your PC (optional)

The persisted save can include a UDP log streamer: add `--relay` to the
persist install and every subsequent boot from the save streams its log to
your PC.

```sh
npm run persist:chain -- <console-ip> --relay <pc-ip>
```

Open a second terminal on the PC, in this repository, and start the receiver:

```sh
npm run relay
```

Leave it running before the game loads the save: a receiver started later only sees the rest of the run. It prints the address it listens on, the file it writes under `logs/`, and this machine's addresses. It will listen as long as it is open, no need to relaunch it between runs.

Note: To run a different kaiHEN build than the one marked as supported by
the version of CivSwitchFS-kaiHEN you're running, create an empty
file `/kaihen/civswitchfs-skipcheck` on the card. You'll need to copy over the new sdcard/ folder contents over, alongside putting `bootstrap.bin` to `/kaihen/bin/bootstrap.bin`. No support will be provided for users running unsupported versions.

Our releases are cut from the upstream build plus two additions: the
`kaihen-civswitch.json` support descriptor (lets the payload check it is
running against a release it knows) and `payload.js` (the kaiHEN chain,
used by the split persistent install), with upstream's root-level
`bootstrap.bin` also copied to `sdcard/kaihen/bin/bootstrap.bin` because
our chain reads it from the card.

### Launch CivSwitchFS by itself (not for end users)

If you are not going for persistence, just start the CivSwitch Remote JS Loader
using your usual CivSwitch setup. Then send the payload 

~~~sh
npm run send -- <console-ip>
~~~

Wait for **`You just Civ Sevened your machine, congrats`** which obviously means success :tada: !
Then, the loader automatically shows `Awaiting payload at <ip>:9026` and you are free to send payloads.

### Race timing schedule

~~~js
var roleDelays = [0, 300000, 350000, 450000, 550000, 650000, 1000000, 1200000, 1300000, 1700000];
var guardDelays = [150000, 300000];
~~~

These built-in delays are in [`src/core/config.mjs`](src/core/config.mjs). The wave is deterministic: the shot plan comes from a free run below the descriptor array, the guard dose is the lever on the buffer's distance, and the pin cost is learned then locked. The baseline schedule stays fixed for a run; change the source values to retune it.

### Controls

- **B**: stops after the current wave clean up
- **Y**: toggle between normal and verbose summaries

### Status lines

- **`You just Civ Sevened your machine, congrats`**: the exploit succeeded and the elevated session is available as `globalThis.fspSrv` for follow-up payloads.
- **`Pin qualified before the candidate storage.`**: the direct path qualified its cache pin and is moving on to candidate setup and alias installation.
- **`Cache alias readback is original` or `displaced`**: the copy did not confirm an alias at the configured marker. A safe retry keeps the same marker and allocation order. Four consecutive unusable readbacks stop the run.
- **`STATE IS SAFE TO POWER OFF`**: cleanup verified that workers stopped, the candidate cache is safe or retired, `/hole` is gone, tracked allocations were released, all PID writes were restored, and no retained endpoint is active. Hold Power for 15 seconds and boot the console again before the next run.
- **`STATE IS UNSAFE`**: do not close the game or reboot normally. Hard reboot by holding the power button for 15 seconds. See [the hard reboot explanation](BRICK_RISKS.md#why-a-hard-reboot-is-the-safe-option-here).
- **`STATE IS UNKNOWN`**: cleanup could not be verified. Treat it as unsafe and hard reboot as described above.

## Booting kaiHEN manually

`tools/kaihen.mjs` chains the FS access into a full [kaiHEN](https://github.com/ouncebrew/kaihen)
boot. Once kaiHEN runs, holding R while opening a game starts hbmenu
instead of the game. kaiHEN normally starts from SmileBASIC (a Switch
game with a built-in BASIC interpreter); this chain starts it from
Civilization VII. Targets the **20261201** release on firmware 23.0.1.

On top of the usual setup you need:

- the kaiHEN release unpacked on your computer (the 20261201 zip as
  extracted, `sdcard/` and `bootstrap.bin` included)
- an SD card in the console: the first run copies hbmenu, the game loader,
  the HEN programs and the shared libraries to it, later runs can pass
  `--no-stage`

Run the exploit first, wait for the success line, then the launcher:

```sh
npm run send -- <console-ip>      # wait for "You just Civ Sevened"
node tools/kaihen.mjs <console-ip> --dir /path/to/kaiHEN-20261201
```

A successful run ends with:

```
KH: === HEN IS RUNNING ===
-- kaiHEN is running. Close Civilization VII normally; hold R while opening a Switch 1 or 2 game twice. --
```

Then close Civ 7 normally (don't power off), hold R while opening another
game twice. The first R-held launch only records the game's signing policy and
the game starts as usual; the second R-held launch opens hbmenu. kaiHEN
keeps running until the console restarts.

The launcher stages the SD card, then runs the chain: it re-arms the
endpoint (the fs write path), reads the domain layout, copies the game's
loader fs session, builds a donor (a stand-in code filesystem), performs
the launch (the game's code filesystem is exchanged for kaiHEN's), and
finally runs the bootstrap NRO, which talks to that loader session copy
to start the HEN. Everything it prints goes to stdout; tee it if you
want to keep it.

| Option | Effect |
|---|---|
| `--dir DIR` | kaiHEN release folder (default `../kaiHEN-20261201` from the repo root). The 20261201 layout (`sdcard/`), the older flat layout and our SD-shaped layout are auto-detected |
| `--status-only` | report SD state and exit |
| `--force` | restage files even when their size already matches |
| `--no-hbmenu`, `--no-programs` | skip staging those files |
| `--no-stage` | skip the SD probe and staging entirely (files must already be on the card) |
| `--probes`, `--dx` | also run the debug diagnostics (TS/SR/SB probes / DX experiments; default skip list is `dx,probes`). Their sends close the loader session copy the bootstrap needs. |
| `--skip A,B` | explicit skip list, overrides the default `dx,probes` |

### When it fails

- If it fails or freezes, restart your console (only hard-restart by holding
  power for 15 seconds, don't close game normally outside of a success) and retry.
- One kaiHEN launch per console boot. After a run that reached
  `launch complete`, you cannot update or restart kaiHEN without a restart; the launcher
  refuses a second launch on the same boot.

### No-SD-first (microSD Express)

Some Switch 2 hardware configurations cannot acquire FS while a microSD
Express card is inserted: the card changes the fsp-srv heap layout and
every race attempt misses. On those units the chain **must** start
without the card.

1. Boot Civ 7 with the SD card removed.
2. Let the chain acquire FS. The persistent save prints
   `CHAIN: promotion retained a session — waiting for the SD card`;
   the manual flow prints `You just Civ Sevened your machine, congrats`.
3. Insert the card and press **Later** on the reboot prompt.
4. The chain waits for the filesystem to settle, then continues to
   `/kaihen/payload.js`.

## Troubleshooting

If you're having issues with a reduced success rate, etc, you should reset your save fully and reinstall. This is recommended to do when you're updating, especially if you're moving to v2 or onwards (v2 was released 2026-11-18).

- (make sure your kaiHEN files on SD are up to date)
- Delete your Civ7 save in Settings -> Data Management
- Remove your cartridge, press + on Civ 7, delete it too (to wipe your cache we think, as it's a cartridge game you can just plug it back in), plug your cartridge back in
- Boot up civ7, set up civswitch somehow (again, ldn is my favorite), then FIRST make sure you got the most recent copy of this repo locally, then run: `npm run persist:chain -- your.ip.here.blarf`
- Restart your console fully instead of just the game, just for good measure
- Boot up civ7, let it boot up kaiHEN
- Then all subsequent attempts to boot kaiHEN should, hopefully, be less painful.

- **`required SD files missing: attach` / `SD files not visible yet`**: the
  card was detected before its directory cache settled. The chain reopens the
  filesystem and retries. If it still times out, verify the file is at
  `/kaihen/bin/attach/subsdk` and that the card is fully inserted. Press
  **Later** on the reboot prompt; do not remove the card again.
- **`payload.js` size 158,882**: that is the old broken build. Re-run
  `node tools/kaihen.mjs <console-ip> --dir ...` once to restage the fixed
  payload, or replace `/kaihen/payload.js` from a prepared SD tree.
- **`hen(size)` or another `(size)` failure**: create the empty
  `/kaihen/civswitchfs-skipcheck` file on the card to skip file-size checks.

A few more notes when runs keep failing:

- **Every attempt reports `original` while the console is online**: every
  failing log collected so far comes from a console with the network active.
  The same consoles succeeded right after switching to airplane mode. Enable
  airplane mode before launching Civilization VII, then load the save.
- **Saving the log of a network run**: `npm run send -- --save-logs <console-ip>`
  keeps every line in a timestamped file under `logs/` instead of scrolling it
  on screen. It prints the file path when the run ends and turns verbose
  summaries on.
- A persisted save installed with `--relay` streams its logs to the PC
  receiver (`npm run relay`), which is the easiest way to gather them.
- If it doesn't work for you three times, it most likely won't work until you
  change your heap state (airplane mode, less profile / saves etc).

## How it works

Read [HOW_IT_WORKS.md](HOW_IT_WORKS.md) for the exploit walkthrough. The worker configuration and bench mode are in the source.

## Project structure

```text
src/core.js          # payload entry point and flow
src/core/            # steps, memory access, and FS communication
src/core/config.mjs  # the whole exploit conf, tweak it if you want
src/chain.mjs        # follow-up payload entry: the kaiHEN chain, sent after success
src/chain-sd.mjs     # split chain variant: the save carries the promotion, kaiHEN loads from SD
src/kaihen/          # the kaiHEN chain stages
examples/            # small payload usage examples
persist/             # persistence builder inputs, save codec, writer, and installer
tools/               # build, send, persist, kaiHEN launcher, SD card builder, and checks
```

- **`Pin qualified before the candidate storage.`**: the direct path qualified its cache pin and is moving on to candidate setup and alias installation.
- **`Cache alias readback is original` or `displaced`**: the copy did not confirm an alias at the configured marker. A safe retry keeps the same marker and allocation order. Four consecutive unusable readbacks stop the run.
- **Every attempt reports `original` while the console is online**: every failing log collected so far comes from a console with the network active. The same consoles succeeded right after switching to airplane mode. Enable airplane mode before launching Civilization VII, then load the save. 
- **Saving the log of a network run**: `npm run send -- --save-logs <console-ip>` keeps every line in a timestamped file under `logs/` instead of scrolling it on screen. It prints the file path when the run ends and turns verbose summaries on.
- You can use a persisted save with relay also to gather logs
- If it doesn't work for you three time, it most likely won't work until you change your heap state (airplane mode, less profile / saves etc)
- **`STATE IS SAFE TO RESTART`**: cleanup verified that workers stopped, the candidate cache is safe or retired, `/hole` is gone, tracked allocations were released, all PID writes were restored, and no retained endpoint is active. No known hazard forces a hard reboot before shutting down, but the hard reboot stays the lowest-risk exit, and the next run needs it anyway for a fresh heap.
- **`STATE IS UNSAFE`**: do not close the game or reboot normally. Hard reboot by holding the power button for 15 seconds. See [the hard reboot explanation](BRICK_RISKS.md#why-a-hard-reboot-is-the-safe-option-here).
- **`STATE IS UNKNOWN`**: cleanup could not be verified. Treat it as unsafe and hard reboot as described above.

If several runs stop at the same alias readback state or memory discovery cannot find an address, start from a fresh Civ VII save and software data:

1. Delete Civ VII save data in **System Settings > Data Management > Delete Save Data**. This also removes CivSwitchFS persistence stored in the game save.
2. For a physical cartridge, eject it, select Civilization VII on the HOME menu, press **+**, then choose **Data Management > Delete Software**. Reinsert the cartridge afterward.
3. Set up CivSwitch again, run `npm run persist -- <console-ip>` while its loader is reachable, then restart Civilization VII and load the prepared save.


## License

CivSwitchFS is MIT, ns2jb and kaiHEN are GPL v2.0, and so the code
ported from those in this repo are under GPL v2.0.

Per-file copyright and license information follows the
[REUSE specification](https://reuse.software/) in
[`REUSE.toml`](REUSE.toml). Canonical license texts are in
[`LICENSES/`](LICENSES/). See also [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Standing on the shoulders of giants

- [Nerisma's CivSwitchFS](https://github.com/ItsNerisma/CivSwitchFS), which makes all this possible on-device. Amazing stuff.
- [Gezine](https://github.com/Gezine/CivSwitch) for CivSwitch, the Civ7
  entrypoint.
- [civswitch-kit](https://gitee.com/mza1010/civswitch-kit), the original Civ7
  FS kit, based on slapah/Hokage's work, which is itself based on ns2jb.
- [civ7-fs](https://github.com/HerXayah/civ7-fs), the Civ7 FS port this
  repository builds on.
- [kurumuz](https://github.com/kurumuz) for kaiHEN and his ns2jb fork.
- [pepsipu](https://gitlab.com/pepsipu/ns2jb) for discovering nsj2b vuln, and the ns2jb codebase.
- epiccsolar, who got kaihen booting ~13 hours before me, this repo doesn't use her code, but I want to acknowledge her work.
- [LananaHWP](https://github.com/LananaHWP/CivSwitchFS-Kaihen-Split) for the split-chain tooling, SD wait, endpoint buffer fix, and offline save builder.
- LLMs were involved in the development of this. Please don't use it if you don't trust it.

