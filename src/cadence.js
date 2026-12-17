// Age in seconds of the next contact for a continuing channel. Ignore the
// fractional delay of the tick, but never bank damage while out of reach.
export function nextContact(due, before, now) {
 return (due < before ? now : due) + .292
}
