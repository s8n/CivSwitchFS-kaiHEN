// Post-promotion SD card wait.
//
// This is a required part of the exploit path, not a "forgot the card"
// fallback. Some Switch 2 hardware configurations cannot acquire FS while a
// microSD Express card is inserted: the card changes the fsp-srv heap layout
// and the race misses. On those units the chain must run the promotion with
// no card, then mount the card and continue to the kaiHEN stages.
//
// The old pre-promotion wait used ns:am2 CheckSdCardMountStatus. That cannot
// run here: the game process is not allowed to open ns:am2 (Service Manager
// returns 0x1015 — module 8 / description 21, "not allowed"), and it also
// blocks the race until a card is inserted, defeating the no-SD path. After
// the CivSwitchFS promotion we hold an elevated fsp-srv session, which can
// open the SD filesystem directly; this waiter polls
// OpenSdCardFileSystem + GetEntryType through it until the card is mounted.
//
// Called from chain.mjs and chain-sd.mjs AFTER runPromotion(). It needs the
// same context the SD helpers use: fspSrv {handle, rootObj}, the candidate
// IStorage handle, and arena slots (ensureArena + arenaSlots first).

import coreRuntime from "../core/runtime.mjs";
import {openSdCard, sdGetEntryType} from "./sdcard.mjs";

const {log, waitMs, closeHandle} = coreRuntime;

const POLL_MS = 500;
const ANNOUNCE_EVERY_MS = 20000;
const FILE_NOTICE_EVERY_MS = 2000;

// Drop the cached SD filesystem AND the plain root clone. The clone matters:
// a root cloned while the card was still settling can keep returning a
// filesystem view that does not see files which appear later (the split
// chain missed /kaihen/bin/attach while a fresh payload, which re-cloned the
// root, saw it immediately).
function dropCachedSd(context) {
    const ledger = globalThis.__KH;
    if (ledger && ledger.sd) {
        try { closeHandle(ledger.sd); } catch (error) { /* already dead */ }
        ledger.sd = null;
    }
    if (context && context.fsRootPlain) {
        try { closeHandle(context.fsRootPlain); } catch (error) { /* already dead */ }
        context.fsRootPlain = 0;
    }
}

function pathPresent(context, path) {
    try {
        const sd = openSdCard(context);
        const entry = sdGetEntryType(context, sd, path);
        return entry.transport === 0 && entry.result === 0;
    } catch (error) {
        return false;
    }
}

// Wait until the SD card is mounted and readable, then return its handle.
// options.markerPath probes a path that only exists on a mounted card
//   (default "/" — the root always exists once the card is mounted).
// options.probePaths waits until every listed path is also visible before
//   returning. The split chain passes its required manifest paths, so it
//   never reads /kaihen/payload.js before the FAT directory cache exposes
//   /kaihen/bin/attach.
// options.settleMs delays the final probe when the card was inserted while
//   the console was running (default 2500 ms; 0 disables it).
// options.fileTimeoutMs bounds the probePaths wait (default 30000 ms; 0 =
//   unbounded). On timeout the waiter returns anyway so the caller reports
//   the missing files.
// options.timeoutMs = 0 (default) waits indefinitely for the card itself.
export async function waitForSdCard(context, options = {}) {
    const markerPath = options.markerPath || "/";
    const probePaths = Array.isArray(options.probePaths) ? options.probePaths : [];
    const settleMs = Number.isFinite(options.settleMs) ? options.settleMs : 2500;
    const fileTimeoutMs = Number.isFinite(options.fileTimeoutMs) ?
        options.fileTimeoutMs : 30000;
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 0;
    const startedAt = Date.now();
    let announced = false;
    let lastNotice = 0;
    let neededWait = false;
    let settled = false;
    let filesDeadline = 0;
    let lastFileNotice = 0;

    for (;;) {
        let ready = false;
        let problem = "";
        try {
            const sd = openSdCard(context);
            const entry = sdGetEntryType(context, sd, markerPath);
            if (entry.transport === 0 && entry.result === 0) {
                ready = true;
            } else {
                problem = "transport=" + (entry.transport || 0) +
                    " result=" + (entry.result || 0);
            }
        } catch (error) {
            problem = error && error.message ? error.message : String(error);
        }

        // A probe that ran before the card was mounted may have cached a
        // filesystem handle that never becomes usable. Reopen next pass.
        if (!ready) {
            dropCachedSd(context);
            neededWait = true;
        }

        if (ready) {
            if (neededWait && !settled && settleMs > 0) {
                // Inserted mid-boot (after the "reboot to use the SD card"
                // prompt): the root is visible before the directory cache
                // settles. Drop the early session, wait, and probe again so
                // the caller gets a filesystem opened after the settle.
                settled = true;
                dropCachedSd(context);
                await log("CHAIN: SD card mounted — waiting " +
                    (settleMs / 1000) + "s for the filesystem to settle");
                await waitMs(settleMs);
                continue;
            }

            const missing = probePaths.filter(path => !pathPresent(context, path));
            if (missing.length) {
                const now = Date.now();
                if (!filesDeadline) filesDeadline = now + fileTimeoutMs;
                if (fileTimeoutMs > 0 && now >= filesDeadline) {
                    await log("CHAIN: SD card mounted but " +
                        missing.join(", ") + " still not visible — continuing " +
                        "so the chain can report it");
                    return globalThis.__KH.sd;
                }
                if (!lastFileNotice ||
                    now - lastFileNotice >= FILE_NOTICE_EVERY_MS) {
                    await log("CHAIN: SD files not visible yet: " +
                        missing.join(", ") + " — letting the mount settle");
                    lastFileNotice = now;
                }
                dropCachedSd(context);
                await waitMs(POLL_MS);
                continue;
            }

            if (announced) await log("CHAIN: SD card ready — continuing");
            return globalThis.__KH.sd;
        }

        const now = Date.now();
        if (!announced || now - lastNotice >= ANNOUNCE_EVERY_MS) {
            await log(announced
                ? "CHAIN: still waiting for the SD card (" + problem + ")"
                : "CHAIN: waiting for the SD card — insert it now to continue");
            announced = true;
            lastNotice = now;
        }

        if (timeoutMs > 0 && now - startedAt >= timeoutMs)
            throw new Error("waitForSdCard: no usable SD card after " +
                timeoutMs + " ms (" + problem + ")");
        await waitMs(POLL_MS);
    }
}
