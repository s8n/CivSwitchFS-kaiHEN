// CivSwitchFS + kaiHEN combined payload — promotion, then the kaiHEN
// chain, in one eval. Step 1 of the persistent chain: with this entry no
// PC orchestration sits between the two halves, so the same sequence can
// later run from the persisted save image.
//
// tools/kaihen.mjs normally sets __KH_MODE / __KH_SKIP / __KH_MANIFEST
// through prelude evals before sending src/kaihen.js. This entry sets
// them itself: default skips (dx, probes — their doomed sends close the
// loader session copy per the SessionClosed verdict), and the
// version-pinned SD manifest from kaihen/state.mjs. The ship files must
// already be staged on the card (run the kaiHEN launcher once, or copy
// /kaihen/bin, /hbmenu.nro and /switch/ounceshell.nro manually).

import coreRuntime from "./core/runtime.mjs";
import {run as runPromotion} from "./core.js";
import {run as runKaihen} from "./kaihen.js";
import {SD_MANIFEST} from "./kaihen/state.mjs";

const {log} = coreRuntime;

export async function run() {
    // Race first. The game process cannot open ns:am2 on Switch 2 (0x1015),
    // so the SD wait runs inside kaihen.js after the promotion, through the
    // elevated fsp-srv session — an untethered boot can insert the card
    // after the race and before the chain needs it.
    await runPromotion();

    // Gate on the retained-boot snapshot from Nerisma's promotion step.
    // Nerisma stores the elevated session in globalThis.fspSrv + globalThis.fsMemory.
    const fspSrv = globalThis.fspSrv;
    if (!fspSrv || !fspSrv.handle) {
        await log("CHAIN: promotion did not retain a session — " +
            "kaiHEN not started; hard power-off (hold Power for " +
            "15 seconds), then boot again to retry");
        return;
    }

    await log("CHAIN: promotion retained a session — starting kaiHEN");
    globalThis.__KH_MODE = "run";
    globalThis.__KH_SKIP = ["dx", "probes"];
    globalThis.__KH_MANIFEST = SD_MANIFEST;
    // Let kaihen.js wait for the card on its own context (no second arena).
    globalThis.__KH_WAIT_SD = true;
    await runKaihen();
}
