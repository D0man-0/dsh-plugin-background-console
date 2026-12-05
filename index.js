/**
 * Host half of the background-console bundle.
 *
 * The console is entirely a Client feature: it reads the Client jobs service
 * (`ctx.jobs`, installed by `dsh-api-job-controller`) and renders one floating
 * window from `shell.overlay`. The Host row exists so the bundle has an
 * installation entry and the Client half has an owner.
 */
export function apply() {}
