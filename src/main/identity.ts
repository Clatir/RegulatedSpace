// adapted from RD src/main/identity.ts @ 36452d6
/** The identity `start.ts` fixed for this run; never computed again here. */
import type { Identity } from '@shared/identity'

const fixed = (globalThis as { __rsIdentity?: Identity }).__rsIdentity
if (!fixed) throw new Error('start.ts nie ustalił tożsamości – index.js uruchomiony bez start.js')

export const identity: Identity = fixed
