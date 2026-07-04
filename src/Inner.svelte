<script>
	// Minimal model of a real app:
	//  - `Session` is a store-ish class whose $derived chain rebuilds an index
	//    (a fresh Map every execution, so `equals` is always false when re-run).
	//  - The template has many cells, each reading through the chain — i.e.
	//    many effects depending on the same deriveds.
	//  - `slow()` models a server query: an async derived that takes a while.
	//
	// EXPECTED: invalidating `session.data` re-executes the chain ONCE per
	// flush, no matter how many effects read it.
	//
	// ACTUAL (svelte 5.56.4, experimental async): while ANY async derived is
	// pending (so more than one Batch is alive), a validated derived is never
	// marked CLEAN again during the flush — every effect that reads the chain
	// re-executes it from scratch. Executions scale with the number of reading
	// effects instead of being ~1.
	const ROWS = 300;

	let executions = 0; // plain counter — read back after the flush settles

	class Session {
		data = $state({ version: 0 });

		index = $derived.by(() => {
			executions += 1;
			// fresh object every run => never `equals` the previous value
			return new Map([['v', this.data.version]]);
		});

		list = $derived.by(() => [...this.index.values()]);

		read(i) {
			return this.list[0] + i;
		}
	}

	const session = new Session();

	let asyncTrigger = $state(0);
	let report = $state('—');

	async function slow(t) {
		// t=0 resolves instantly so the boundary settles on mount;
		// afterwards each bump keeps a batch pending for 3s.
		if (t > 0) await new Promise((r) => setTimeout(r, 3000));
		return t;
	}

	function measure(label) {
		executions = 0;
		session.data = { version: session.data.version + 1 };
		setTimeout(() => {
			report = `${label}: chain executed ${executions}x`;
		}, 200);
	}

	function invalidateBaseline() {
		measure('baseline (no pending async)');
	}

	function invalidateWhilePending() {
		asyncTrigger += 1; // async derived goes pending → batch stays alive ~3s
		setTimeout(() => measure('while async pending'), 100);
	}
</script>

<p id="report">{report}</p>
<p id="async">async value: {await slow(asyncTrigger)}</p>
<button id="baseline" onclick={invalidateBaseline}>invalidate (baseline)</button>
<button id="pending" onclick={invalidateWhilePending}>invalidate while async pending</button>

<div>
	{#each Array.from({ length: ROWS }) as _, i (i)}
		<span>{session.read(i)}&nbsp;</span>
	{/each}
</div>
