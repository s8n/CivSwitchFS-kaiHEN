#!/usr/bin/env node
/**
 * Build XSTRIG.Civ7Save offline on the PC — no console connection needed.
 *
 * Usage:
 *   node tools/make-save.mjs [--split] [--output <path>]
 *
 *   --split          Use the SD-wait + kaiHEN chain entry (chain-sd.mjs)
 *   --output <path>  Write save file to <path>
 *                    Default: dist/persist/XSTRIG.Civ7Save
 *
 * Copy the output file over the XSTRIG.Civ7Save in a Checkpoint backup,
 * then restore from Checkpoint on the console.
 */

import {readFile, writeFile, mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {ROOT, SRC_DIR} from "./bundle.mjs";
import {buildPersistentImage} from "./persist-build.mjs";

const PERSIST_DIR = path.join(ROOT, "persist");

// --- parse args ---
let split = false;
let outputPath = null;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
    if (args[i] === "--split") { split = true; continue; }
    if (args[i] === "--output") {
        outputPath = args[++i];
        if (!outputPath) throw new Error("--output requires a path");
        continue;
    }
    throw new Error("Unknown argument: " + args[i]);
}
if (!outputPath) outputPath = path.join(ROOT, "dist/persist/XSTRIG.Civ7Save");

// --- load save-codec.js into Node context ---
// The codec uses window.* assignments; shimming with globalThis is safe because
// the codec is a pure-JS IIFE with no actual browser APIs.
const codecSrc = await readFile(path.join(PERSIST_DIR, "save-codec.js"), "utf8");
eval(codecSrc.replaceAll("window.", "globalThis."));
const codec = globalThis.__cfsSaveCodec;
if (!codec || typeof codec.replace !== "function")
    throw new Error("Save codec failed to initialise");

// --- build the stage ---
const {image} = await buildPersistentImage(
    split ? {entry: path.join(SRC_DIR, "chain-sd.mjs")} : {}
);

// --- load template and apply codec ---
const templateBuf = await readFile(path.join(PERSIST_DIR, "save_template.bin"));
const template = new Uint8Array(
    templateBuf.buffer, templateBuf.byteOffset, templateBuf.byteLength);

const result = codec.replace(
    template, image.stage, image.triggerTiming, image.hideTriggerText);

// --- write ---
await mkdir(path.dirname(outputPath), {recursive: true});
await writeFile(
    outputPath,
    Buffer.from(result.buffer, result.byteOffset, result.byteLength));
console.log(`Save written: ${result.length} bytes → ${outputPath}`);
