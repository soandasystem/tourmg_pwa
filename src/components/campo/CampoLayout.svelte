<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authStore, logout } from '../../stores/auth';
	import { deviceStore } from '../../lib/deviceDetect';
	import BottomNav from './BottomNav.svelte';
	import Sidebar from '../Sidebar.svelte';
	import Header from '../Header.svelte';

	const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutos
	const LAST_ACTIVITY_KEY = 'last_activity';
	const ACTIVITY_EVENTS = ['click', 'touchstart', 'keydown', 'mousemove', 'scroll'] as const;

	let { children }: { children?: Snippet } = $props();

	let device = $derived($deviceStore);
	let currentPath = $derived(page.url.pathname);

	// Usuario autenticado
	let user = $derived($authStore.user);
	let userInitial = $derived((user?.name || user?.username || '?')[0].toUpperCase());

	function handleLogout() {
		logout();
		goto('/login', { replace: true });
	}

	// Protección de ruta y cierre de sesión automático por inactividad (15 min)
	onMount(() => {
		if (!$authStore.isAuthenticated) {
			goto('/login', { replace: true });
			return;
		}

		let timer: ReturnType<typeof setTimeout> | undefined;
		let lastSaved = 0;

		const isExpired = () => {
			const stored = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
			return Number.isFinite(stored) && stored > 0 && Date.now() - stored >= INACTIVITY_TIMEOUT_MS;
		};

		const scheduleLogout = (delay = INACTIVITY_TIMEOUT_MS) => {
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => {
				if (isExpired()) {
					handleLogout();
				} else {
					const stored = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || Date.now();
					scheduleLogout(Math.max(1000, INACTIVITY_TIMEOUT_MS - (Date.now() - stored)));
				}
			}, delay);
		};

		const recordActivity = (force = false) => {
			const now = Date.now();
			if (!force && now - lastSaved < 10_000) return; // throttle cada 10s
			lastSaved = now;
			localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
			scheduleLogout(INACTIVITY_TIMEOUT_MS);
		};

		const checkOnResume = () => {
			if (document.visibilityState === 'hidden') return;
			if (isExpired()) {
				handleLogout();
			} else {
				const stored = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || Date.now();
				scheduleLogout(Math.max(1000, INACTIVITY_TIMEOUT_MS - (Date.now() - stored)));
			}
		};

		// Si ya venció mientras la app estuvo cerrada o en segundo plano, cerrar de inmediato
		if (isExpired()) {
			handleLogout();
			return;
		}

		recordActivity(true);

		const onActivity = () => recordActivity(false);
		for (const evt of ACTIVITY_EVENTS) {
			window.addEventListener(evt, onActivity, { passive: true });
		}
		document.addEventListener('visibilitychange', checkOnResume);
		window.addEventListener('focus', checkOnResume);

		return () => {
			if (timer) clearTimeout(timer);
			for (const evt of ACTIVITY_EVENTS) {
				window.removeEventListener(evt, onActivity);
			}
			document.removeEventListener('visibilitychange', checkOnResume);
			window.removeEventListener('focus', checkOnResume);
		};
	});
</script>

{#if $authStore.isAuthenticated}
	{#if device === 'desktop'}
		<!-- Layout Desktop: sidebar clásico -->
		<div class="campo-desktop">
			<Sidebar activePath={currentPath} />
			<div class="campo-main">
				<Header />
				<main class="campo-content">
					<div class="container-fluid py-3">
						<div class="campo-card shadow-sm">
							{@render children?.()}
						</div>
					</div>
				</main>
			</div>
		</div>
	{:else if device === 'tablet'}
		<!-- Layout Tablet: header compacto, sin sidebar permanente -->
		<div class="campo-tablet">
			<header class="tablet-header">
				<div class="tablet-header-content">
					<button type="button" class="back-btn" onclick={() => history.back()}>←</button>
					<span class="app-logo">🗺️ Campo</span>
					<div class="header-user">
						<span class="user-avatar">{userInitial}</span>
						<button
							type="button"
							class="logout-btn-tablet"
							onclick={handleLogout}
							title="Cerrar sesión"
							aria-label="Cerrar sesión"
						>
							<svg
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.2"
							>
								<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
								<polyline points="16 17 21 12 16 7" />
								<line x1="21" y1="12" x2="9" y2="12" />
							</svg>
							<span>Salir</span>
						</button>
					</div>
				</div>
			</header>
			<main class="tablet-content">
				{@render children?.()}
			</main>
			<BottomNav activePath={currentPath} />
		</div>
	{:else}
		<!-- Layout Móvil: fullscreen PWA con bottom nav -->
		<div class="campo-mobile">
			<header class="mobile-header">
				<button
					type="button"
					class="back-btn-mobile"
					onclick={() => history.back()}
					aria-label="Volver"
				>
					<svg
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
					>
						<path d="M19 12H5M12 19l-7-7 7-7" />
					</svg>
				</button>
				<span class="app-title-mobile">🗺️ Campo</span>
				<div class="mobile-actions">
					<div class="mobile-user-avatar">{userInitial}</div>
					<button
						type="button"
						class="logout-btn-mobile"
						onclick={handleLogout}
						title="Cerrar sesión"
						aria-label="Cerrar sesión"
					>
						<svg
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.2"
						>
							<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
							<polyline points="16 17 21 12 16 7" />
							<line x1="21" y1="12" x2="9" y2="12" />
						</svg>
					</button>
				</div>
			</header>
			<main class="mobile-content">
				{@render children?.()}
			</main>
			<BottomNav activePath={currentPath} />
		</div>
	{/if}
{/if}

<style>
	/* ─── DESKTOP ─── */
	.campo-desktop {
		display: flex;
		min-height: 100vh;
		width: 100%;
		background-color: #f8f9fc;
	}
	.campo-main {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: 100vh;
		overflow-x: hidden;
	}
	.campo-content {
		flex: 1;
		padding: 0 10px;
	}
	.campo-card {
		background: #fff;
		border-radius: 12px;
		border: 1px solid #e3e6f0;
		padding: 24px;
		min-height: calc(100vh - 200px);
	}

	/* ─── TABLET ─── */
	.campo-tablet {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
		background: #f0f4f8;
	}
	.tablet-header {
		background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%);
		padding: 0 16px;
		height: 56px;
		display: flex;
		align-items: center;
		position: sticky;
		top: 0;
		z-index: 100;
		box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2);
	}
	.tablet-header-content {
		display: flex;
		align-items: center;
		width: 100%;
		gap: 12px;
	}
	.app-logo {
		flex: 1;
		color: #e2e8f0;
		font-size: 1.1rem;
		font-weight: 700;
		font-family: 'Inter', system-ui, sans-serif;
		letter-spacing: -0.02em;
	}
	.tablet-content {
		flex: 1;
		padding: 16px;
		padding-bottom: 80px;
		overflow-y: auto;
	}
	.header-user {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.logout-btn-tablet {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 36px;
		padding: 0 12px;
		border: 1px solid rgba(248, 113, 113, 0.35);
		border-radius: 10px;
		background: rgba(239, 68, 68, 0.14);
		color: #fecaca;
		font-size: 0.82rem;
		font-weight: 600;
		font-family: 'Inter', system-ui, sans-serif;
		cursor: pointer;
		transition: background 0.2s;
	}
	.logout-btn-tablet:hover {
		background: rgba(239, 68, 68, 0.26);
	}
	.user-avatar {
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
		font-weight: 700;
		font-size: 0.9rem;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	/* ─── MÓVIL ─── */
	.campo-mobile {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
		min-height: 100dvh;
		background: #0f172a;
	}
	.mobile-header {
		background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
		height: 56px;
		display: flex;
		align-items: center;
		padding: 0 12px;
		gap: 10px;
		position: sticky;
		top: 0;
		z-index: 100;
		border-bottom: 1px solid rgba(255, 255, 255, 0.06);
		padding-top: env(safe-area-inset-top);
	}
	.app-title-mobile {
		flex: 1;
		text-align: center;
		color: #e2e8f0;
		font-size: 1rem;
		font-weight: 700;
		font-family: 'Inter', system-ui, sans-serif;
	}
	.mobile-content {
		flex: 1;
		overflow-y: auto;
		padding-bottom: 80px;
	}
	.back-btn,
	.back-btn-mobile {
		background: rgba(255, 255, 255, 0.08);
		border: none;
		color: #e2e8f0;
		width: 36px;
		height: 36px;
		border-radius: 10px;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1rem;
		transition: background 0.2s;
		flex-shrink: 0;
	}
	.back-btn:hover,
	.back-btn-mobile:hover {
		background: rgba(255, 255, 255, 0.15);
	}
	.mobile-actions {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-shrink: 0;
	}
	.logout-btn-mobile {
		background: rgba(239, 68, 68, 0.16);
		border: 1px solid rgba(248, 113, 113, 0.35);
		color: #fecaca;
		width: 36px;
		height: 36px;
		border-radius: 10px;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: background 0.2s;
		flex-shrink: 0;
	}
	.logout-btn-mobile:hover {
		background: rgba(239, 68, 68, 0.28);
	}
	.mobile-user-avatar {
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
		font-weight: 700;
		font-size: 0.9rem;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}
</style>
