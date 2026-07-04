# Svelte repro: `$derived` memoization lost while an async batch is pending

Minimal reproduction for a performance pathology in Svelte **5.56.4** with
`compilerOptions.experimental.async` enabled.

## TL;DR

When state is invalidated **while an async derived is still pending** (so more
than one `Batch` is alive), a `$derived` chain is re-executed **once per
reading effect** instead of once per flush. Executions scale linearly with the
number of readers:

| scenario                          | chain executions per invalidation |
| --------------------------------- | --------------------------------- |
| invalidate, no async pending      | **1**                             |
| invalidate while async pending    | **800** (100 reader cells)        |
| invalidate while async pending    | **2400** (300 reader cells)       |

In a real app (a seating tool where ~1000 effects read a derived index chain
that costs ~30 ms to rebuild) this turned a routine background data refresh
into a **30–40 second UI freeze**.

## Run it

```bash
pnpm install
pnpm dev
```

1. Click **“invalidate (baseline)”** → report shows `chain executed 1x`.
2. Click **“invalidate while async pending”** → the same invalidation now
   reports `chain executed 2400x`.

The only difference between the two buttons is that the second one first bumps
a dependency of `{await slow(asyncTrigger)}`, which keeps a batch alive for ~3
seconds, and performs the (identical) invalidation 100 ms later — while that
batch is still pending.

## Mechanism (verified by instrumenting `is_dirty` in 5.56.4)

With a single non-fork batch, `Batch.apply()` sets `batch_values = null` and
derived caching works normally. With **more than one live batch** (or a fork),
`apply()` populates `batch_values` — and in that mode the derived's dirty
status is never cleared:

1. The state write marks the directly-depending derived **DIRTY**
   (`mark_reactions`) — normal so far.
2. The first read runs `update_derived()`, but the status-clearing branch is
   skipped while `batch_values !== null` (`reactivity/deriveds.js`):

   ```js
   if (batch_values !== null) {
       // only cache the value if we're in a tracking context, ...
       if (effect_tracking() || current_batch?.is_fork) {
           batch_values.set(derived, value);
       }
   } else {
       update_derived_status(derived);   // ← never reached: derived stays DIRTY
   }
   ```

   (`is_dirty()` in `runtime.js` has the equivalent guard on its
   `set_signal_status(reaction, CLEAN)` for the MAYBE_DIRTY path.)

3. `batch_values` was presumably meant to act as the cache in this mode, but
   `get()` (`runtime.js`) consults it only **after** the dirty check:

   ```js
   if (is_dirty(derived)) {            // ← DIRTY flag still set → always true
       ...
       update_derived(derived);        // ← re-executes the user code
   }
   ...
   if (batch_values?.has(signal)) return batch_values.get(signal); // ← too late
   ```

Instrumenting `is_dirty` confirms it: during the pathological flush it returns
`true` for the chain's first derived **2400/2400 times via the `(flags & DIRTY) !== 0`
fast path** — zero times via write-version comparison. Every reading effect
therefore re-executes the chain, and since each execution returns a fresh
`Map` (`!equals` → write-version bump), the downstream deriveds re-execute too.

## Files

- `src/App.svelte` — `<svelte:boundary>` host
- `src/Inner.svelte` — the entire repro (a derived chain + N reader cells + one
  async derived + two buttons)
- `check.mjs` — optional headless verification of the numbers above (requires
  `pnpm add -D @playwright/test` + `pnpm exec playwright install chromium`,
  with the dev server running on port 5199)
