<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { tenantStore } from '../stores/tenant';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	if (typeof window !== 'undefined') {
		const hostParts = window.location.hostname.split('.');
		if (
			hostParts.length >= 2 &&
			hostParts[0] !== 'localhost' &&
			hostParts[0] !== 'www' &&
			hostParts[0] !== '127'
		) {
			tenantStore.set(hostParts[0]);
		}
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
