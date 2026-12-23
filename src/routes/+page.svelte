<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '../stores/auth';

	onMount(() => {
		goto($authStore.isAuthenticated ? '/campo' : '/login', { replace: true });
	});
</script>
