<script>
	import Inner from './Inner.svelte';
</script>

<svelte:boundary>
	<Inner />

	{#snippet pending()}
		<p>initial load…</p>
	{/snippet}
</svelte:boundary>
