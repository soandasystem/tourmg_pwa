<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '../../stores/auth';
	import api from '../../lib/apis';
	import dayjs from 'dayjs';
	import type { User, SaleInforme, Activity, ApiResponse } from '../../components/types';

	let viajes = $state<SaleInforme[]>([]);
	let actividades = $state<Activity[]>([]);
	let loading = $state(true);
	let loadingActivities = $state(false);
	let error = $state('');
	let activitiesError = $state('');

	let user = $derived($authStore.user as User | null);
	let viajePrincipal = $derived(viajes[0] ?? null);

	function toNumber(val: unknown): number {
		const n = Number(val);
		return Number.isFinite(n) ? n : 0;
	}

	function getPrograma(v: SaleInforme | null): string {
		if (!v) return '';
		return (v.program_name || 'Sin programa').toString();
	}

	function getColegioCurso(v: SaleInforme | null): string {
		if (!v) return '';
		const base = [v.establecimiento_nombre, v.curso].filter(Boolean).join(' - ');
		if (base && v.idcurso) return `${base} / ${v.idcurso}`;
		return base || (v.idcurso ? `Curso ${v.idcurso}` : 'Sin curso');
	}

	function getPasajeros(v: SaleInforme): number {
		return toNumber(v.nroalumno ?? 0);
	}

	function getAcompanantes(v: SaleInforme): number {
		return toNumber(v.liberados ?? 0);
	}

	function formatDate(raw?: string): string {
		if (!raw) return '—';
		const parsed = dayjs(raw);
		return parsed.isValid() ? parsed.format('DD/MM/YYYY') : String(raw);
	}

	function formatTime(raw?: string): string {
		if (!raw) return '—';
		const str = String(raw);
		// Si viene como HH:mm:ss, mostrar HH:mm
		return str.length >= 5 && str.includes(':') ? str.slice(0, 5) : str;
	}

	let totalPasajeros = $derived(viajes.reduce((acc, v) => acc + getPasajeros(v), 0));
	let totalAcompanantes = $derived(viajes.reduce((acc, v) => acc + getAcompanantes(v), 0));
	let totalPersonas = $derived(totalPasajeros + totalAcompanantes);

	let actividadesOrdenadas = $derived(
		[...actividades].sort((a, b) => {
			const dayDiff = toNumber(a.day_number) - toNumber(b.day_number);
			if (dayDiff !== 0) return dayDiff;
			return toNumber(a.activity_order) - toNumber(b.activity_order);
		})
	);

	onMount(async () => {
		await cargarInformacion();
	});

	async function cargarActividades(viaje: SaleInforme, schema: string) {
		console.log('cargarActividades', viaje);
		const programsId = viaje.program_id;
		const companyId = viaje.company_id ?? user?.company;

		if (programsId === undefined || programsId === null || programsId === '') {
			actividades = [];
			activitiesError = 'El viaje no tiene un programa asociado (programs_id).';
			return;
		}
		if (companyId === undefined || companyId === null || companyId === '') {
			actividades = [];
			activitiesError = 'No se encontró el identificador de compañía (company_id).';
			return;
		}

		loadingActivities = true;
		activitiesError = '';
		try {
			const query = `program_id=${encodeURIComponent(String(programsId))}&company_id=${encodeURIComponent(String(companyId))}`;
			console.log('query', query);
			const res = (await api.getData('activity', '', query, 0, schema)) as ApiResponse<Activity[]>;
			if (res.status === 'success' && Array.isArray(res.data)) {
				actividades = res.data;
			} else if (res.status === 'error') {
				actividades = [];
				activitiesError = res.message || 'No se pudieron cargar las actividades.';
			} else {
				actividades = [];
			}
		} catch (e) {
			console.error('[Campo Dashboard] Error cargando activities:', e);
			actividades = [];
			activitiesError = 'Ocurrió un error al cargar las actividades.';
		} finally {
			loadingActivities = false;
		}
	}

	async function cargarInformacion() {
		loading = true;
		error = '';
		activitiesError = '';
		actividades = [];

		try {
			const schema = user?.schema ?? 'global';
			const query = user?.tripcoordinator
				? `trip_coordinator=${encodeURIComponent(user.tripcoordinator)}`
				: '';
			const res = (await api.getData('sale/informe', '', query, 0, schema)) as ApiResponse<
				SaleInforme[]
			>;
			if (res.status === 'success' && Array.isArray(res.data)) {
				viajes = res.data;
				if (viajes.length > 0) {
					await cargarActividades(viajes[0], schema);
				}
			} else if (res.status === 'error') {
				viajes = [];
				error = res.message || 'No se pudo cargar la información de los viajes.';
			} else {
				viajes = [];
			}
		} catch (e) {
			console.error('[Campo Dashboard] Error cargando sale/informe:', e);
			viajes = [];
			error = 'Ocurrió un error al conectar con el servidor.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="campo-dashboard">
	<!-- Encabezado -->
	<div class="dashboard-header">
		<div class="header-text">
			<h1 class="dashboard-title">Dashboard de Viajes</h1>
			<p class="dashboard-sub">
				Resumen operativo de salidas asignadas{user?.name ? ` · ${user.name}` : ''}
			</p>
			{#if viajePrincipal}
				<div class="trip-context">
					<span class="context-program">{getPrograma(viajePrincipal)}</span>
					<span class="context-sep">·</span>
					<span class="context-school">{getColegioCurso(viajePrincipal)}</span>
					<span class="context-sep">·</span>
					<span class="context-date">
						<svg
							width="13"
							height="13"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
						>
							<rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
							<line x1="16" y1="2" x2="16" y2="6" />
							<line x1="8" y1="2" x2="8" y2="6" />
							<line x1="3" y1="10" x2="21" y2="10" />
						</svg>
						Salida: {formatDate(viajePrincipal.fechasalida)}
					</span>
				</div>
			{/if}
		</div>
		<button
			type="button"
			class="btn-refresh"
			onclick={cargarInformacion}
			disabled={loading || loadingActivities}
		>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.2"
				class={[(loading || loadingActivities) && 'spin']}
			>
				<path d="M21 12a9 9 0 1 1-2.64-6.36" />
				<polyline points="21 3 21 9 15 9" />
			</svg>
			<span>Actualizar</span>
		</button>
	</div>

	{#if loading}
		<div class="state-box">
			<div class="spinner"></div>
			<span>Cargando información de viajes...</span>
		</div>
	{:else if error}
		<div class="state-box error-box" role="alert">
			<div class="state-icon">⚠️</div>
			<h3>No se pudieron cargar los viajes</h3>
			<p>{error}</p>
			<button type="button" class="btn-retry" onclick={cargarInformacion}>Reintentar</button>
		</div>
	{:else if viajes.length === 0}
		<div class="state-box">
			<div class="state-icon">🗺️</div>
			<h3>Sin viajes asignados</h3>
			<p>No se encontraron registros en este momento.</p>
		</div>
	{:else}
		<!-- Tarjetas KPI resumen (sin Viajes / Salidas activas) -->
		<section class="kpi-grid" aria-label="Resumen general">
			<article class="kpi-card accent-blue">
				<span class="kpi-label">Pasajeros</span>
				<span class="kpi-value">{totalPasajeros}</span>
				<span class="kpi-hint">Total registrados</span>
			</article>
			<article class="kpi-card accent-teal">
				<span class="kpi-label">Acompañantes</span>
				<span class="kpi-value">{totalAcompanantes}</span>
				<span class="kpi-hint">Liberados</span>
			</article>
			<article class="kpi-card accent-purple">
				<span class="kpi-label">Total grupo</span>
				<span class="kpi-value">{totalPersonas}</span>
				<span class="kpi-hint">Pasajeros + liberados</span>
			</article>
		</section>

		<!-- Lista de actividades -->
		<section class="activities-section" aria-label="Actividades del programa">
			<div class="section-bar">
				<h2>Actividades</h2>
				<span class="count-pill">{actividadesOrdenadas.length}</span>
			</div>

			{#if loadingActivities}
				<div class="state-box">
					<div class="spinner"></div>
					<span>Cargando actividades...</span>
				</div>
			{:else if activitiesError}
				<div class="state-box error-box" role="alert">
					<div class="state-icon">⚠️</div>
					<h3>No se pudieron cargar las actividades</h3>
					<p>{activitiesError}</p>
					<button type="button" class="btn-retry" onclick={cargarInformacion}>Reintentar</button>
				</div>
			{:else if actividadesOrdenadas.length === 0}
				<div class="state-box">
					<div class="state-icon">📋</div>
					<h3>Sin actividades registradas</h3>
					<p>Este programa aún no tiene actividades asignadas.</p>
				</div>
			{:else}
				<div class="activities-grid">
					{#each actividadesOrdenadas as a (a.id)}
						<article class="activity-card">
							<div class="activity-top">
								<div class="activity-badges">
									<span class="pill-day">Día {a.day_number ?? '—'}</span>
								</div>
								<span class="activity-date">
									{formatDate(a.activity_date)}
								</span>
							</div>

							<h3 class="activity-name">{a.name || 'Sin nombre'}</h3>

							{#if a.description}
								<p class="activity-desc">{a.description}</p>
							{/if}

							<div class="activity-meta">
								<span class="meta-item">
									<strong>Horario:</strong>
									{formatTime(a.start_time)} – {formatTime(a.end_time)}
								</span>
								<span class="meta-item">
									<strong>Ubicación:</strong>
									{a.location || '—'}
								</span>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</section>
	{/if}
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	.campo-dashboard {
		padding: 16px;
		min-height: 100%;
		font-family:
			'Inter',
			system-ui,
			-apple-system,
			sans-serif;
		color: #e2e8f0;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	.dashboard-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}

	.header-text {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.dashboard-title {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 800;
		letter-spacing: -0.03em;
		color: #f8fafc;
	}

	.dashboard-sub {
		margin: 0;
		font-size: 0.86rem;
		color: #94a3b8;
	}

	.trip-context {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin-top: 6px;
		padding: 6px 12px;
		border-radius: 10px;
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.28);
		font-size: 0.86rem;
	}

	.context-program {
		font-weight: 700;
		color: #7dd3fc;
	}

	.context-sep {
		color: #64748b;
	}

	.context-school {
		font-weight: 500;
		color: #e2e8f0;
	}

	.context-date {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-weight: 600;
		color: #93c5fd;
		white-space: nowrap;
	}

	.btn-refresh {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 10px 16px;
		border-radius: 10px;
		border: 1px solid rgba(110, 231, 247, 0.3);
		background: rgba(56, 189, 248, 0.12);
		color: #7dd3fc;
		font-size: 0.85rem;
		font-weight: 600;
		font-family: inherit;
		cursor: pointer;
		transition: all 0.2s ease;
	}

	.btn-refresh:hover:not(:disabled) {
		background: rgba(56, 189, 248, 0.22);
	}

	.btn-refresh:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.spin {
		animation: spin 0.8s linear infinite;
	}

	/* Estados */
	.state-box {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 10px;
		padding: 48px 20px;
		border-radius: 16px;
		background: rgba(255, 255, 255, 0.04);
		border: 1px solid rgba(255, 255, 255, 0.08);
		color: #94a3b8;
	}

	.state-box h3 {
		margin: 0;
		color: #f1f5f9;
		font-size: 1.05rem;
	}

	.state-box p {
		margin: 0;
		font-size: 0.88rem;
	}

	.error-box {
		border-color: rgba(239, 68, 68, 0.35);
		background: rgba(239, 68, 68, 0.08);
	}

	.state-icon {
		font-size: 2.4rem;
	}

	.btn-retry {
		margin-top: 6px;
		padding: 10px 20px;
		border-radius: 10px;
		border: 1px solid rgba(248, 113, 113, 0.45);
		background: rgba(239, 68, 68, 0.16);
		color: #fecaca;
		font-size: 0.86rem;
		font-weight: 600;
		font-family: inherit;
		cursor: pointer;
	}

	.spinner {
		width: 34px;
		height: 34px;
		border: 3px solid rgba(110, 231, 247, 0.2);
		border-top-color: #38bdf8;
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* KPIs (3 columnas) */
	.kpi-grid {
		display: grid;
		grid-template-columns: repeat(1, minmax(0, 1fr));
		gap: 12px;
	}

	.kpi-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 16px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.05);
		border: 1px solid rgba(255, 255, 255, 0.09);
	}

	.kpi-card.accent-blue {
		border-color: rgba(59, 130, 246, 0.35);
	}

	.kpi-card.accent-teal {
		border-color: rgba(45, 212, 191, 0.35);
	}

	.kpi-card.accent-purple {
		border-color: rgba(167, 139, 250, 0.35);
	}

	.kpi-label {
		font-size: 0.78rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: #94a3b8;
	}

	.kpi-value {
		font-size: 1.75rem;
		font-weight: 800;
		line-height: 1.1;
		color: #f8fafc;
	}

	.kpi-hint {
		font-size: 0.75rem;
		color: #64748b;
	}

	/* Sección de actividades */
	.activities-section {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.section-bar {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.section-bar h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		color: #e2e8f0;
	}

	.count-pill {
		padding: 2px 9px;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 700;
		background: rgba(56, 189, 248, 0.16);
		color: #7dd3fc;
	}

	.activities-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 12px;
	}

	.activity-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 18px;
		border-radius: 14px;
		border: 1px solid rgba(255, 255, 255, 0.09);
		background: rgba(255, 255, 255, 0.04);
	}

	.activity-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
	}

	.activity-badges {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}

	.pill-day {
		padding: 3px 9px;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 700;
	}

	.pill-day {
		background: rgba(59, 130, 246, 0.2);
		color: #93c5fd;
		border: 1px solid rgba(59, 130, 246, 0.35);
	}

	.activity-date {
		font-size: 0.8rem;
		font-weight: 600;
		color: #94a3b8;
		white-space: nowrap;
	}

	.activity-name {
		margin: 0;
		font-size: 1.02rem;
		font-weight: 700;
		color: #f8fafc;
		line-height: 1.3;
	}

	.activity-desc {
		margin: 0;
		font-size: 0.86rem;
		line-height: 1.45;
		color: #cbd5e1;
	}

	.activity-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 18px;
		padding-top: 10px;
		border-top: 1px solid rgba(255, 255, 255, 0.08);
		font-size: 0.82rem;
		color: #94a3b8;
	}

	.meta-item strong {
		color: #e2e8f0;
		font-weight: 600;
		margin-right: 4px;
	}

	/* Tablet */
	@media (min-width: 640px) {
		.kpi-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (min-width: 768px) {
		.activities-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	/* Desktop (fondo blanco del CampoLayout) */
	@media (min-width: 1200px) {
		.campo-dashboard {
			padding: 4px;
			color: #1e293b;
		}

		.dashboard-title {
			color: #0f172a;
		}

		.dashboard-sub {
			color: #64748b;
		}

		.trip-context {
			background: #eff6ff;
			border-color: #bfdbfe;
		}

		.context-program {
			color: #1d4ed8;
		}

		.context-school {
			color: #1e293b;
		}

		.context-date {
			color: #0369a1;
		}

		.btn-refresh {
			border-color: #cbd5e1;
			background: #f8fafc;
			color: #1d4ed8;
		}

		.btn-refresh:hover:not(:disabled) {
			background: #eff6ff;
			border-color: #3b82f6;
		}

		.state-box {
			background: #f8fafc;
			border-color: #e2e8f0;
			color: #64748b;
		}

		.state-box h3 {
			color: #0f172a;
		}

		.error-box {
			background: #fef2f2;
			border-color: #fecaca;
			color: #991b1b;
		}

		.btn-retry {
			background: #fee2e2;
			border-color: #f87171;
			color: #991b1b;
		}

		.kpi-card {
			background: #f8fafc;
			border-color: #e2e8f0;
		}

		.kpi-card.accent-blue {
			border-color: #bfdbfe;
			background: #eff6ff;
		}

		.kpi-card.accent-teal {
			border-color: #99f6e4;
			background: #f0fdfa;
		}

		.kpi-card.accent-purple {
			border-color: #ddd6fe;
			background: #f5f3ff;
		}

		.kpi-label {
			color: #475569;
		}

		.kpi-value {
			color: #0f172a;
		}

		.section-bar h2 {
			color: #0f172a;
		}

		.count-pill {
			background: #e0f2fe;
			color: #0369a1;
		}

		.activity-card {
			background: #ffffff;
			border-color: #e2e8f0;
			box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
		}

		.pill-day {
			background: #eff6ff;
			color: #1d4ed8;
			border-color: #bfdbfe;
		}

		.activity-date {
			color: #475569;
		}

		.activity-name {
			color: #0f172a;
		}

		.activity-desc {
			color: #475569;
		}

		.activity-meta {
			border-top-color: #e2e8f0;
			color: #475569;
		}

		.meta-item strong {
			color: #0f172a;
		}
	}
</style>
