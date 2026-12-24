<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CryptoJS from 'crypto-js';
	import api from '../lib/apis';
	import { secureStorage } from '../lib/secureStore';
	import { authStore, login, type AuthUser } from '../stores/auth';
	import { tenantStore } from '../stores/tenant';
	import { clearOpeningStore } from '../stores/openingStore';
	import type { CompanyRecord, TokenPayload, UserRecord } from '../components/types';

	const IMAGE_BASE = import.meta.env.VITE_FRURL || 'http://localhost:5173';
	const HASH_KEY = import.meta.env.VITE_HASH_KEY || '749d50a656fb9';

	let codeCompany = $state('');
	let schemaName = $state('global');
	let companyImage = $state('');
	let imageLoaded = $state(false);
	let imageError = $state(false);

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let loading = $state(false);
	let errorMessage = $state('');

	async function fetchData() {
		// Reiniciar para que el <img> reintente al cambiar company
		imageLoaded = false;
		imageError = false;

		const queryIdcl =
			page.url.searchParams.get('idcl') || page.url.searchParams.get('empresa') || '';
		const rawValue = queryIdcl || $tenantStore || '';

		if (rawValue) {
			try {
				const respComp = await api.getData(
					'company',
					'',
					`subdominio=${encodeURIComponent(rawValue)}`,
					0,
					'global'
				);

				if (
					respComp.status === 'success' &&
					Array.isArray(respComp.data) &&
					respComp.data.length > 0
				) {
					const company = respComp.data[0] as CompanyRecord;
					codeCompany = company.identificador || '';
					schemaName = company.schema_name || 'global';
					if (company.identificador) {
						secureStorage.setItem('codecompany', company.identificador);
					}
				}
			} catch (err) {
				console.warn('[Login] No se pudo obtener la información de la compañía:', err);
			}
		}

		if (codeCompany) {
			companyImage = `${IMAGE_BASE}/login_logo_${codeCompany}.png`;
		}
	}

	function handleImageError() {
		console.warn('Logotipo no encontrado, se utilizará una alternativa');
		imageError = true;
		companyImage = '';
	}

	onMount(() => {
		// Limpiar sesión previa
		secureStorage.removeItem('_tk_');
		secureStorage.removeItem('_us_');
		authStore.set({
			isAuthenticated: false,
			token: null,
			user: null
		});
		clearOpeningStore();
		fetchData();
	});

	function extractToken(response: { status: string; data: unknown }): string {
		if (response.status !== 'success' || !response.data || typeof response.data !== 'object') {
			return '';
		}
		const payload = response.data as TokenPayload;
		return payload.token || payload.data?.token || '';
	}

	function parsePermissions(raw: string | Record<string, string[]> | undefined) {
		if (!raw) return {};
		if (typeof raw !== 'string') return raw;
		try {
			return JSON.parse(raw) as Record<string, string[]>;
		} catch {
			return {};
		}
	}

	async function handleLogin(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';

		const trimmedUser = username.trim();
		const trimmedPass = password;
		const trimmedCode = codeCompany.trim();

		if (!trimmedUser || !trimmedPass) {
			errorMessage = 'Ingresa tu usuario y contraseña para continuar.';
			return;
		}

		loading = true;

		try {
			// 1. Buscar parámetros de la compañía
			let activeSchema = schemaName || 'global';
			let plan: number | string = 0;

			if (trimmedCode && trimmedCode !== 'GRL_999') {
				const companyParams = `identificador=${encodeURIComponent(trimmedCode)}`;
				const companyResp = await api.getData('company', '', companyParams, 0, 'global');

				if (
					companyResp.status === 'success' &&
					Array.isArray(companyResp.data) &&
					companyResp.data.length > 0
				) {
					const company = companyResp.data[0] as CompanyRecord;
					activeSchema = company.schema_name || activeSchema;
					plan = company.plancode_id ?? 0;
				}
			}

			// 2. Login con Usuario y Clave
			const hashedPassword = CryptoJS.HmacMD5(trimmedPass, HASH_KEY).toString();
			const userPayload = {
				login_type: 'user',
				username: trimmedUser,
				password: hashedPassword
			};

			const tokenResponse = await api.setData('login', userPayload, '', 0, activeSchema);
			const authToken = extractToken(tokenResponse);

			if (authToken) {
				secureStorage.setItem('_tk_', authToken);
			} else {
				secureStorage.removeItem('_tk_');
				errorMessage = 'No se ha logrado encontrar el usuario en el sistema.';
				return;
			}

			const queryParams = `active=1&username=${encodeURIComponent(trimmedUser)}&password=${encodeURIComponent(hashedPassword)}`;
			const resp = await api.getData('users', '', queryParams, 0, activeSchema);

			if (resp.status === 'success' && Array.isArray(resp.data) && resp.data.length > 0) {
				const user = resp.data[0] as UserRecord;
				const userData: AuthUser = {
					id: user.id,
					name: user.name,
					username: user.username,
					position: user.rol?.description || 'Otro',
					company: user.company_id,
					schema: activeSchema,
					plancode: plan,
					rol_id: user.roles_id,
					codecompany: trimmedCode,
					permissions: parsePermissions(user.rol?.permissions)
				};

				schemaName = activeSchema;
				if (trimmedCode) {
					tenantStore.set(trimmedCode);
					secureStorage.setItem('codecompany', trimmedCode);
				}

				login(authToken, userData);
				await goto('/campo', { replace: true });
			} else {
				secureStorage.removeItem('_tk_');
				errorMessage = 'No se ha logrado encontrar el usuario en el sistema.';
			}
		} catch (err) {
			console.error('[Login] Error al iniciar sesión:', err);
			secureStorage.removeItem('_tk_');
			errorMessage = 'Ocurrió un error al conectar con el servidor. Intenta nuevamente.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="login-page">
	<div class="login-shell">
		<!-- Panel visual visible en desktop / tablet landscape -->
		<section class="brand-panel" aria-hidden="true">
			<div class="brand-badge">TourManager PWA</div>
			<div class="brand-content">
				{#if companyImage && !imageError}
					<img
						src={companyImage}
						alt="Logo de la empresa"
						class={['company-logo', imageLoaded && 'loaded']}
						onload={() => (imageLoaded = true)}
						onerror={handleImageError}
					/>
				{:else}
					<div class="brand-icon">
						<svg
							width="40"
							height="40"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
						>
							<circle cx="12" cy="12" r="10" />
							<polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
						</svg>
					</div>
				{/if}
				<h2>Módulo de Campo</h2>
				<p>
					Gestiona salidas, asistencia, actividades y seguimiento de grupos desde cualquier
					dispositivo: PC, tablet o smartphone.
				</p>
			</div>
			<div class="device-chips">
				<span>Escritorio</span>
				<span>Tablet</span>
				<span>Móvil PWA</span>
			</div>
		</section>

		<!-- Formulario de acceso -->
		<section class="form-panel">
			<div class="mobile-brand">
				<div class="brand-icon small">
					<svg
						width="26"
						height="26"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					>
						<circle cx="12" cy="12" r="10" />
						<polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
					</svg>
				</div>
				<div>
					<span class="mobile-brand-name">TourManager</span>
					<span class="mobile-brand-sub">Acceso a Campo</span>
				</div>
			</div>

			<header class="form-header">
				<h1>Iniciar sesión</h1>
			</header>

			{#if errorMessage}
				<div class="error-banner" role="alert">
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					>
						<circle cx="12" cy="12" r="10" />
						<line x1="12" y1="8" x2="12" y2="12" />
						<line x1="12" y1="16" x2="12.01" y2="16" />
					</svg>
					<span>{errorMessage}</span>
				</div>
			{/if}

			<form onsubmit={handleLogin} novalidate>
				<div class="field-group">
					<label for="username">Usuario o RUT</label>
					<input
						id="username"
						name="username"
						type="text"
						placeholder="Ej: usuario o 12345678-9"
						autocomplete="username"
						autocapitalize="none"
						spellcheck="false"
						enterkeyhint="next"
						required
						bind:value={username}
						disabled={loading}
					/>
				</div>

				<div class="field-group">
					<label for="password">Contraseña</label>
					<div class="password-wrapper">
						<input
							id="password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							placeholder="Ingresa tu contraseña"
							autocomplete="current-password"
							enterkeyhint="go"
							required
							bind:value={password}
							disabled={loading}
						/>
						<button
							type="button"
							class="toggle-password"
							aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
							onclick={() => (showPassword = !showPassword)}
							disabled={loading}
						>
							{#if showPassword}
								<svg
									width="20"
									height="20"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<path
										d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"
									/>
									<path
										d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"
									/>
									<line x1="1" y1="1" x2="23" y2="23" />
								</svg>
							{:else}
								<svg
									width="20"
									height="20"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
									<circle cx="12" cy="12" r="3" />
								</svg>
							{/if}
						</button>
					</div>
				</div>

				<button type="submit" class="submit-btn" disabled={loading}>
					{#if loading}
						<span class="spinner" aria-hidden="true"></span>
						<span>Ingresando...</span>
					{:else}
						<span>Ingresar</span>
						<svg
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.4"
						>
							<line x1="5" y1="12" x2="19" y2="12" />
							<polyline points="12 5 19 12 12 19" />
						</svg>
					{/if}
				</button>
			</form>
		</section>
	</div>
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	:global(body) {
		margin: 0;
		background: #0b1220;
	}

	.login-page {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right))
			max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
		background:
			radial-gradient(circle at top left, rgba(56, 189, 248, 0.16), transparent 45%),
			radial-gradient(circle at bottom right, rgba(59, 130, 246, 0.18), transparent 45%), #0b1220;
		font-family:
			'Inter',
			system-ui,
			-apple-system,
			sans-serif;
		color: #e2e8f0;
		box-sizing: border-box;
	}

	.login-shell {
		width: 100%;
		max-width: 940px;
		display: grid;
		grid-template-columns: 1fr;
		background: rgba(15, 23, 42, 0.88);
		border: 1px solid rgba(148, 163, 184, 0.18);
		border-radius: 24px;
		overflow: hidden;
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
		backdrop-filter: blur(14px);
	}

	.brand-panel {
		display: none;
		padding: 44px;
		flex-direction: column;
		justify-content: space-between;
		background:
			linear-gradient(155deg, rgba(14, 165, 233, 0.18) 0%, rgba(15, 23, 42, 0.92) 65%), #0f172a;
		border-right: 1px solid rgba(148, 163, 184, 0.14);
	}

	.brand-badge {
		align-self: flex-start;
		padding: 6px 14px;
		border-radius: 999px;
		font-size: 0.76rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: #7dd3fc;
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.3);
	}

	.brand-content {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.company-logo {
		max-width: 190px;
		max-height: 76px;
		object-fit: contain;
		object-position: left center;
		opacity: 0;
		transition: opacity 0.25s ease;
	}

	.company-logo.loaded {
		opacity: 1;
	}

	.brand-icon {
		width: 68px;
		height: 68px;
		border-radius: 18px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #0f172a;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		box-shadow: 0 10px 30px rgba(56, 189, 248, 0.3);
	}

	.brand-icon.small {
		width: 44px;
		height: 44px;
		border-radius: 12px;
	}

	.brand-content h2 {
		margin: 4px 0 0;
		font-size: 1.9rem;
		font-weight: 800;
		letter-spacing: -0.03em;
		color: #f8fafc;
	}

	.brand-content p {
		margin: 0;
		font-size: 0.96rem;
		line-height: 1.6;
		color: #94a3b8;
	}

	.device-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.device-chips span {
		padding: 6px 12px;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 500;
		color: #cbd5e1;
		background: rgba(255, 255, 255, 0.05);
		border: 1px solid rgba(148, 163, 184, 0.16);
	}

	.form-panel {
		padding: 32px 24px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 22px;
	}

	.mobile-brand {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.mobile-brand-name {
		display: block;
		font-size: 1.05rem;
		font-weight: 800;
		color: #f8fafc;
		letter-spacing: -0.02em;
	}

	.mobile-brand-sub {
		display: block;
		font-size: 0.78rem;
		color: #7dd3fc;
		font-weight: 500;
	}

	.form-header h1 {
		margin: 0 0 6px;
		font-size: 1.65rem;
		font-weight: 800;
		letter-spacing: -0.03em;
		color: #f8fafc;
	}

	.error-banner {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 12px 14px;
		border-radius: 12px;
		background: rgba(239, 68, 68, 0.12);
		border: 1px solid rgba(239, 68, 68, 0.35);
		color: #fecaca;
		font-size: 0.88rem;
		line-height: 1.4;
	}

	.error-banner svg {
		flex-shrink: 0;
		margin-top: 1px;
		color: #f87171;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.field-group {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	label {
		font-size: 0.85rem;
		font-weight: 600;
		color: #cbd5e1;
	}

	input {
		width: 100%;
		min-height: 48px;
		padding: 12px 14px;
		border-radius: 12px;
		border: 1px solid rgba(148, 163, 184, 0.24);
		background: rgba(2, 6, 23, 0.55);
		color: #f8fafc;
		font-size: 16px; /* Evita zoom automático en iOS */
		font-family: inherit;
		box-sizing: border-box;
		transition:
			border-color 0.2s,
			box-shadow 0.2s,
			background 0.2s;
	}

	input::placeholder {
		color: #64748b;
	}

	input:focus {
		outline: none;
		border-color: #38bdf8;
		box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
		background: rgba(2, 6, 23, 0.78);
	}

	input:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.password-wrapper {
		position: relative;
		display: flex;
		align-items: center;
	}

	.password-wrapper input {
		padding-right: 48px;
	}

	.toggle-password {
		position: absolute;
		right: 4px;
		width: 40px;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border: none;
		border-radius: 10px;
		background: transparent;
		color: #94a3b8;
		cursor: pointer;
		transition:
			color 0.15s,
			background 0.15s;
	}

	.toggle-password:hover:not(:disabled) {
		color: #f8fafc;
		background: rgba(255, 255, 255, 0.06);
	}

	.submit-btn {
		margin-top: 6px;
		min-height: 50px;
		width: 100%;
		border: none;
		border-radius: 12px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
		font-size: 0.98rem;
		font-weight: 700;
		font-family: inherit;
		cursor: pointer;
		transition:
			transform 0.15s,
			box-shadow 0.2s,
			opacity 0.2s;
	}

	.submit-btn:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow: 0 10px 26px rgba(56, 189, 248, 0.35);
	}

	.submit-btn:active:not(:disabled) {
		transform: scale(0.98);
	}

	.submit-btn:disabled {
		opacity: 0.7;
		cursor: not-allowed;
	}

	.spinner {
		width: 18px;
		height: 18px;
		border: 2.5px solid rgba(15, 23, 42, 0.25);
		border-top-color: #0f172a;
		border-radius: 50%;
		animation: spin 0.75s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* Tablet */
	@media (min-width: 640px) {
		.login-shell {
			max-width: 480px;
		}
		.form-panel {
			padding: 40px 36px;
		}
	}

	/* Desktop */
	@media (min-width: 960px) {
		.login-shell {
			max-width: 920px;
			grid-template-columns: 1.05fr 1fr;
		}
		.brand-panel {
			display: flex;
		}
		.mobile-brand {
			display: none;
		}
		.form-panel {
			padding: 48px 44px;
		}
	}
</style>
