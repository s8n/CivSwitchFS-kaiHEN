// Split persistent chain — part 1 (save-resident). Runs the CivSwitchFS
// promotion; on success reads part 2 — the kaiHEN bundle — from
// /kaihen/payload.js on the SD card through the promoted session and
// evals it in one piece. Part 2 is staged by tools/kaihen.mjs like the
// other ship files, so kaiHEN-side updates are an SD file copy and the
// save image stays roughly CivSwitchFS-sized no matter how the kaiHEN
// half grows.
//
// Presence-only gate on part 2 (user decision 2026-11-16): no digest
// check — a torn copy almost always fails to parse inside its own
// try/catch, and the one-launch guard (inside part 2) keeps a parse
// failure from consuming the boot.

import coreRuntime from "./core/runtime.mjs";
import {run as runPromotion} from "./core.js";
import {SD_MANIFEST, ensureArena, arenaSlots} from "./kaihen/state.mjs";
import {openSdCard, sdGetEntryType, sdReadFile} from "./kaihen/sdcard.mjs";
import {waitForSdCard} from "./kaihen/sd-wait.mjs";

const {log} = coreRuntime;

const PART2_PATH = "/kaihen/payload.js";
const PART2_MAX = 512 * 1024;
// The wait does not just probe "/": it holds until every required ship file
// plus payload.js is visible. Inserting the card mid-boot can expose the root
// before the FAT directory cache shows /kaihen/bin/attach.
const SD_PROBE_PATHS = Object.entries(SD_MANIFEST)
    .filter(([, item]) => !item.optional)
    .map(([, item]) => item.path)
    .concat([PART2_PATH]);

function bytesToSource(bytes) {
    // Chunked conversion: String.fromCharCode.apply has an argument
    // limit far below payload sizes.
    let out = "";
    for (let at = 0; at < bytes.length; at += 8192)
        out += String.fromCharCode.apply(null,
            bytes.slice(at, Math.min(at + 8192, bytes.length)));
    return out;
}

export async function run() {
    // Race first. ns:am2 is denied to the game process on Switch 2 (0x1015),
    // so the "insert the card after boot" wait cannot run before promotion;
    // it runs below through the elevated fsp-srv session instead.
    await runPromotion();

    // Gate on the retained-boot snapshot from Nerisma's promotion step.
    // Nerisma stores the elevated session in globalThis.fspSrv + globalThis.fsMemory.
    const fspSrv = globalThis.fspSrv;
    const fsMemory = globalThis.fsMemory;
    if (!fspSrv || !fspSrv.handle) {
        await log("CHAIN: promotion did not retain a session — " +
            "kaiHEN not started; hard power-off (hold Power for " +
            "15 seconds), then boot again to retry");
        return;
    }

    // Build the minimal context the SD card helpers need: elevated session
    // handle + rootObj, plus the candidate IStorage handle for the arena.
    const state = {domainSession: fspSrv, candidateHandle: fsMemory.candidateHandle};
    const context = {state,
        fspSrv: fspSrv,
        candidateHandle: fsMemory.candidateHandle, handles: []};
    ensureArena(context);
    arenaSlots(context);

    await log("CHAIN: promotion retained a session — waiting for the SD card");
    await waitForSdCard(context, {probePaths: SD_PROBE_PATHS,
        fileTimeoutMs: 30000});
    await log("CHAIN: SD card ready — loading kaiHEN from " + PART2_PATH);
    const sd = openSdCard(context);
    const entry = sdGetEntryType(context, sd, PART2_PATH);
    if (!(entry.transport === 0 && entry.result === 0))
        throw Error(PART2_PATH + " is missing — run the kaiHEN launcher " +
            "once to stage it, then restart the game");
    const payload = sdReadFile(context, sd, PART2_PATH, PART2_MAX);
    await log("CHAIN: part 2 loaded (" + payload.size + " bytes) — eval");

    // Same prelude the launcher sends before src/kaihen.js: run mode,
    // the safe default skips (dx/probes close the loader session copy),
    // and the version-pinned SD manifest.
    globalThis.__KH_MODE = "run";
    globalThis.__KH_SKIP = ["dx", "probes"];
    globalThis.__KH_MANIFEST = SD_MANIFEST;
    // DIRECT eval on purpose: the save stage evaluates part 1 itself in
    // a direct eval, and environment names (log, read64, malloc, …) live
    // in that closure — an indirect eval would drop them. Part 2 gets
    // this scope chain; the bundle is self-contained and strict-mode
    // clean, so the extra scope is inert.
    const result = eval(bytesToSource(payload.bytes));
    if (result && typeof result.then === "function") await result;
}
