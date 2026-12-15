// Cache alias retirement — neutralise stale heap pointers left by the
// kaiHEN chain's writeFs calls so they do not persist in the BC save.
//
// Every writeFs call during the chain wrote heap-targeted bytes into the
// dirty buffer via write-through; intermediate commits (donor,
// cleanupDonor) flushed them to NAND.  A plain ipcStorageWrite at
// offset 0 goes through the alias and lands in the heap, not the save.
// Invalidating the I/O cache first drops the dirty buffer entries so the
// subsequent write bypasses the alias and reaches the backing store.
//
// Extracted from ave's CivSwitchFS-kaiHEN (slop branch) so the
// retirement survives both the inline chain (chain.mjs) and the split
// chain (chain-sd.mjs).

import runtime from "../core/runtime.mjs";
import {khLog, hex} from "./state.mjs";
import {cmifSend} from "./wire.mjs";

const {closeHandle, allocPage, write8, ipcStorageWrite,
    ipcStorageInvalidate, openMount} = runtime;

export async function retireCacheAlias(context) {
    if (!context.candidateHandle) return;

    ipcStorageInvalidate(context.candidateHandle, 0, 0x8000);

    const retireBuf = allocPage(0x1000);
    for (let i = 0; i < 16; i++)
        write8(retireBuf + BigInt(i), 0x42n);
    ipcStorageWrite(context.candidateHandle, 0n, retireBuf, 16);

    const saveMount = openMount("save");
    if (saveMount && saveMount.handle) {
        const pkt = allocPage(0x2000);
        const commitReply = cmifSend(saveMount.handle,
            {pkt, cmd: 10, input: [], rawWords: 8});
        closeHandle(saveMount.handle);
        await khLog("RETIRE: cache invalidated + alias neutralised tx=" +
            hex(commitReply.transport || 0) +
            " rc=" + hex(commitReply.result || 0));
    }
}
