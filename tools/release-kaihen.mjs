// Build the fork's SD-shaped release zip from an unpacked official kaiHEN
// release, using the payload built from this repository's source.
//
// The official zips change shape between eras (flat files up to 20261127,
// a sdcard/ tree from 20261128.1, which also adds kaihen/lib shared
// libraries). This tool reads whichever shape it is given and emits the
// layout tools/kaihen.mjs and the chain expect on the SD card, so users can
// extract the zip straight onto the card root.
//
// Usage:
//   node tools/release-kaihen.mjs <official-release-dir> [--out DIR] [--version V]

import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {buildPayload, ROOT} from "./bundle.mjs";

const sha256 = file => crypto.createHash("sha256")
    .update(fs.readFileSync(file)).digest("hex");

// state.mjs pulls in the core runtime API (only present inside the bundled
// payload), so read the manifest / version literals out of the sources.
const stateSrc = await fsp.readFile(path.join(ROOT, "src/kaihen/state.mjs"), "utf8");
const manifestBlock = stateSrc.match(/export const SD_MANIFEST = (\{[\s\S]*?\n\});/)[1];
const SD_MANIFEST = eval("(" + manifestBlock.replace(/^\s*\/\/.*$/gm, "") + ")");
const versionSrc = await fsp.readFile(path.join(ROOT, "src/version.mjs"), "utf8");
const PAYLOAD_VERSION = "v" + versionSrc.match(/PAYLOAD_VERSION = (\d+)/)[1];

// Official layouts, in detection order: 20261128.1 ships everything but
// bootstrap.bin under sdcard/; older releases are flat.
const SHIP_LAYOUTS = [
    {bootstrap: "bootstrap.bin", ro: "sdcard/kaihen/bin/ro/main",
        hen: "sdcard/kaihen/bin/hen/main", game: "sdcard/kaihen/bin/game/main",
        hbmenu: "sdcard/hbmenu.nro",
        programs: "sdcard/switch/ounceshell/ounceshell.nro",
        lib: "sdcard/kaihen/lib", system: "sdcard/kaihen/system.json"},
    {bootstrap: "bootstrap.bin", ro: "ro/main", hen: "hen/main",
        game: "game/main", hbmenu: "hbmenu.nro",
        programs: "programs/ounceshell.nro", lib: null, system: null}
];

function parse(args) {
    const options = {out: path.join(ROOT, "dist", "release"), version: null};
    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--out") options.out = path.resolve(args[++i]);
        else if (args[i] === "--version") options.version = args[++i];
        else if (!options.ship) options.ship = path.resolve(args[i]);
        else throw Error("unexpected argument: " + args[i]);
    }
    if (!options.ship)
        throw Error("usage: node tools/release-kaihen.mjs <official-release-dir> " +
            "[--out DIR] [--version V]");
    return options;
}

const options = parse(process.argv.slice(2));
const exists = async rel => fsp.access(path.join(options.ship, rel))
    .then(() => true, () => false);
const layout = await exists(SHIP_LAYOUTS[0].ro) ? SHIP_LAYOUTS[0]
    : await exists(SHIP_LAYOUTS[1].ro) ? SHIP_LAYOUTS[1] : null;
if (!layout)
    throw Error("unrecognized kaiHEN release layout in " + options.ship);

if (!options.version) {
    if (!layout.system)
        throw Error("this release ships no kaihen/system.json — pass --version");
    options.version = JSON.parse(await fsp.readFile(
        path.join(options.ship, layout.system), "utf8")).version;
}
const version = options.version;
const stage = path.join(options.out, `kaiHEN-${version}-civswitchfs`);
await fsp.rm(stage, {recursive: true, force: true});
await fsp.mkdir(stage, {recursive: true});

const report = {};
for (const name of ["bootstrap", "ro", "hen", "game", "hbmenu", "programs"]) {
    const to = path.join(stage, SD_MANIFEST[name].path);
    await fsp.mkdir(path.dirname(to), {recursive: true});
    await fsp.copyFile(path.join(options.ship, layout[name]), to);
    const size = (await fsp.stat(to)).size;
    if (size !== SD_MANIFEST[name].size)
        throw Error(`${name}: release has ${size} bytes, SD_MANIFEST pins ` +
            `${SD_MANIFEST[name].size} — retarget src/kaihen/state.mjs first`);
    report[name] = {size, sha256: sha256(to)};
}

// Dynamically linked programs (20261128.1 on) need kaihen/lib + system.json
// on the card, or they fail with 2346-0201/0202.
if (layout.lib && await exists(layout.lib)) {
    await fsp.cp(path.join(options.ship, layout.lib), path.join(stage, "kaihen/lib"),
        {recursive: true});
    await fsp.copyFile(path.join(options.ship, layout.system),
        path.join(stage, "kaihen/system.json"));
}
if (await exists("licenses"))
    await fsp.cp(path.join(options.ship, "licenses"), path.join(stage, "licenses"),
        {recursive: true});

const built = await buildPayload({entry: path.join(ROOT, "src/kaihen.js")});
await fsp.writeFile(path.join(stage, "kaihen/payload.js"), built.payload);
report.payload = {size: built.bytes,
    sha256: sha256(path.join(stage, "kaihen/payload.js"))};

// Self-describing support descriptor: the chain reads
// /kaihen/kaihen-civswitch.json and treats the listed files as authoritative.
const files = {};
for (const item of Object.values(SD_MANIFEST)) files[item.path] = item.size;
await fsp.writeFile(path.join(stage, "kaihen/kaihen-civswitch.json"),
    JSON.stringify({latest_version: PAYLOAD_VERSION,
        support: {[PAYLOAD_VERSION]: files}, skip_version_check: false},
        null, 2) + "\n");

// Contents at the zip root (no wrapper folder): extract onto the card root.
const zipPath = path.join(options.out, `kaiHEN-${version}-civswitchfs.zip`);
await fsp.rm(zipPath, {force: true});
execFileSync("zip", ["-r", "-X", "-q", zipPath, "."], {cwd: stage});

console.log(`release: kaiHEN ${version} -> ${zipPath} ` +
    `(${(fs.statSync(zipPath).size / 1048576).toFixed(1)} MiB)`);
for (const [name, item] of Object.entries(report))
    console.log(`  ${name.padEnd(10)} ${String(item.size).padStart(9)}  ${item.sha256.slice(0, 16)}`);
