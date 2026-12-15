#!/usr/bin/env node
// Prepare SD card files from a kaiHEN release.
//
// Usage:
//   node tools/build-sd.mjs <release-dir> [--output <dir>]
//
// <release-dir> is an extracted kaiHEN release zip. The same release
// shapes as tools/kaihen.mjs are auto-detected.
//
// Output (default: dist/sd/):
//   kaihen/          kaiHEN binaries in the SD card layout
//   kaihen/payload.js              CivSwitchFS chain payload
//   kaihen/kaihen-civswitch.json   support descriptor for this payload
//   hbmenu.nro                     homebrew menu (if present)
//   switch/ounceshell/             OunceShell (if present)
//
// Copy the output directory's contents to the root of the SD card.

import fsp from "node:fs/promises";
import path from "node:path";
import {buildPayload, ROOT} from "./bundle.mjs";
import {PAYLOAD_VERSION} from "../src/version.mjs";

// SD card paths for each manifest file — the same paths state.mjs's
// SD_MANIFEST uses, kept here to avoid pulling in the core runtime.
const SD_PATHS = {
    "bootstrap": "/kaihen/bin/bootstrap.bin",
    "ro": "/kaihen/bin/ro/main",
    "hen": "/kaihen/bin/hen/main",
    "game": "/kaihen/bin/game/main",
    "attach": "/kaihen/bin/attach/subsdk",
    "system": "/kaihen/system.json",
    "lib-ounce": "/kaihen/lib/libounce.so.1",
    "lib-stdcpp": "/kaihen/lib/libstdc++.so.6",
    "lib-ouncevk": "/kaihen/lib/libouncevk.so.1",
    "lib-ouncevk-gl": "/kaihen/lib/libouncevk-gl.so.1",
    "lib-vulkan": "/kaihen/lib/libvulkan.so.1",
    "lib-egl": "/kaihen/lib/libEGL.so.1",
    "lib-glesv2": "/kaihen/lib/libGLESv2.so.2",
    "lib-gl": "/kaihen/lib/libGL.so.1",
    "hbmenu": "/hbmenu.nro",
    "programs": "/switch/ounceshell/ounceshell.nro"
};

// Where each manifest file can sit inside an extracted release, tried in
// order. Same shapes as tools/kaihen.mjs: the 20261201 zip (bootstrap.bin
// at the root, SD tree under sdcard/), the older flat layout, and an
// already-SD-shaped directory.
const LIBRARY_NAMES = {
    "lib-ounce": "libounce.so.1",
    "lib-stdcpp": "libstdc++.so.6",
    "lib-ouncevk": "libouncevk.so.1",
    "lib-ouncevk-gl": "libouncevk-gl.so.1",
    "lib-vulkan": "libvulkan.so.1",
    "lib-egl": "libEGL.so.1",
    "lib-glesv2": "libGLESv2.so.2",
    "lib-gl": "libGL.so.1"
};

const releaseFiles = {
    "bootstrap": ["bootstrap.bin", "kaihen/bin/bootstrap.bin"],
    "ro": ["sdcard/kaihen/bin/ro/main", "kaihen/bin/ro/main", "ro/main"],
    "hen": ["sdcard/kaihen/bin/hen/main", "kaihen/bin/hen/main", "hen/main"],
    "game": ["sdcard/kaihen/bin/game/main", "kaihen/bin/game/main",
        "game/main"],
    "attach": ["sdcard/kaihen/bin/attach/subsdk",
        "kaihen/bin/attach/subsdk", "attach/subsdk"],
    "system": ["sdcard/kaihen/system.json", "kaihen/system.json"],
    "hbmenu": ["sdcard/hbmenu.nro", "hbmenu.nro"],
    "programs": ["sdcard/switch/ounceshell/ounceshell.nro",
        "switch/ounceshell/ounceshell.nro", "programs/ounceshell.nro"],
    ...Object.fromEntries(Object.entries(LIBRARY_NAMES).map(([name, file]) =>
        [name, ["sdcard/kaihen/lib/" + file, "kaihen/lib/" + file]]))
};

const REQUIRED = ["bootstrap", "ro", "hen", "game", "attach"];

async function findFile(releaseDir, name) {
    for (const relative of releaseFiles[name]) {
        const full = path.join(releaseDir, relative);
        if (await fsp.access(full).then(() => true, () => false))
            return full;
    }
    return null;
}

function usage() {
    console.log(`Usage: node tools/build-sd.mjs <release-dir> [--output <dir>]

  <release-dir>  Extracted kaiHEN release directory.
  --output DIR   Output directory (default: dist/sd/).

Copies kaiHEN files, builds payload.js, and generates kaihen-civswitch.json.
Copy the output to the root of the SD card.`);
    process.exit(1);
}

async function main() {
    let releaseDir = null;
    let outputDir = null;
    const args = process.argv.slice(2);
    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--output") {
            outputDir = args[++i];
            if (!outputDir) usage();
        } else if (args[i] === "--help" || args[i] === "-h") {
            usage();
        } else if (args[i] === "--") {
            continue;
        } else if (!releaseDir) {
            releaseDir = path.resolve(args[i]);
        } else {
            usage();
        }
    }
    if (!releaseDir) usage();
    if (!outputDir) outputDir = path.join(ROOT, "dist/sd");

    const stat = await fsp.stat(releaseDir).catch(() => null);
    if (!stat || !stat.isDirectory()) {
        console.error("Not a directory: " + releaseDir);
        process.exit(1);
    }

    // 1. Resolve each manifest file in the release.
    const found = [];
    const skipped = [];
    for (const name of Object.keys(releaseFiles)) {
        const source = await findFile(releaseDir, name);
        if (!source) {
            if (REQUIRED.includes(name)) {
                console.error(`Missing required file: ${name} (tried ` +
                    `${releaseFiles[name].join(", ")} under ${releaseDir})`);
                process.exit(1);
            }
            skipped.push(name);
            continue;
        }
        const sdPath = SD_PATHS[name];
        const bytes = await fsp.readFile(source);
        found.push({name, source, sdPath, size: bytes.length, bytes});
    }
    if (skipped.length)
        console.log("-- not in this release, skipping: " +
            skipped.join(", ") + " --");

    // 2. Build payload.js.
    console.log("-- building payload.js --");
    const built = await buildPayload({
        entry: path.join(ROOT, "src/kaihen.js")
    });
    console.log(`-- payload.js: ${built.bytes} bytes --`);

    // 3. Copy everything to the output directory.
    await fsp.rm(outputDir, {recursive: true, force: true});
    for (const file of found) {
        const dest = path.join(outputDir, file.sdPath.slice(1));
        await fsp.mkdir(path.dirname(dest), {recursive: true});
        await fsp.writeFile(dest, file.bytes);
    }

    // payload.js
    const payloadDest = path.join(outputDir, "kaihen/payload.js");
    await fsp.mkdir(path.dirname(payloadDest), {recursive: true});
    await fsp.writeFile(payloadDest, built.payload, "utf8");

    // 4. Generate kaihen-civswitch.json.
    const versionKey = "v" + PAYLOAD_VERSION;
    const supportFiles = {};
    for (const file of found) {
        supportFiles[file.sdPath] = file.size;
    }
    const descriptor = {
        latest_version: versionKey,
        support: {[versionKey]: supportFiles},
        skip_version_check: false
    };
    const jsonDest = path.join(outputDir, "kaihen/kaihen-civswitch.json");
    await fsp.writeFile(jsonDest, JSON.stringify(descriptor, null, 2) + "\n",
        "utf8");

    console.log(`-- wrote ${found.length} files + payload.js + ` +
        `kaihen-civswitch.json to ${path.relative(process.cwd(), outputDir)}/ --`);
    console.log("Copy the contents to the root of the SD card.");
}

main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
});
