<script lang="ts">
	import { onMount } from 'svelte';
	import dayjs from 'dayjs';
	import { authStore } from '../../stores/auth';
	import { campoStore } from '../../stores/campoStore';
	import api from '../../lib/apis';
	import type { User, SaleInforme, Activity, ApiResponse } from '../../components/types';

	let viajeInfo = $state<SaleInforme | null>(null);
	let actividades = $state<Activity[]>([]);
	let loading = $state(true);
	let error = $state('');
	let updateError = $state('');
	let updatingId = $state<string | number | null>(null);

	let user = $derived($authStore.user as User | null);

	function toNumber(val: unknown): number {
		const n = Number(val);
		return Number.isFinite(n) ? n : 0;
	}

	function isDone(val: unknown): boolean {
		if (val === true || val === 1) return true;
		if (typeof val === 'string') {
			const v = val.trim().toLowerCase();
			return v === 'true' || v === '1' || v === 'si' || v === 'sí';
		}
		return false;
	}

	function formatDate(raw?: string): string {
		if (!raw) return '—';
		const parsed = dayjs(raw);
		return parsed.isValid() ? parsed.format('DD/MM/YYYY') : String(raw);
	}

	function formatTime(raw?: string): string {
		if (!raw) return '—';
		const str = String(raw);
		return str.length >= 5 && str.includes(':') ? str.slice(0, 5) : str;
	}

	function getColegioCurso(v: SaleInforme | null): string {
		if (!v) return '';
		const base = [v.establecimiento_nombre, v.curso].filter(Boolean).join(' - ');
		if (base && v.idcurso) return `${base} / ${v.idcurso}`;
		return base || (v.idcurso ? `Curso ${v.idcurso}` : '');
	}

	let actividadesOrdenadas = $derived(
		[...actividades].sort((a, b) => {
			const dayDiff = toNumber(a.day_number) - toNumber(b.day_number);
			if (dayDiff !== 0) return dayDiff;
			return toNumber(a.activity_order) - toNumber(b.activity_order);
		})
	);

	let totalActividades = $derived(actividades.length);
	let totalRealizadas = $derived(actividades.filter((a) => isDone(a.Done)).length);
	let totalPendientes = $derived(Math.max(0, totalActividades - totalRealizadas));

	onMount(async () => {
		await cargarActividades();
	});

	async function resolverViaje(schema: string): Promise<SaleInforme | null> {
		const actual = $campoStore.trabajoActual as SaleInforme | null;
		if (actual?.program_id) return actual;

		const query = user?.tripcoordinator
			? `trip_coordinator=${encodeURIComponent(user.tripcoordinator)}`
			: '';
		const res = (await api.getData('sale/informe', '', query, 0, schema)) as ApiResponse<
			SaleInforme[]
		>;
		if (res.status === 'success' && Array.isArray(res.data) && res.data.length > 0) {
			return res.data[0];
		}
		return null;
	}

	async function cargarActividades() {
		loading = true;
		error = '';
		updateError = '';

		try {
			const schema = user?.schema ?? 'global';
			const viaje = await resolverViaje(schema);
			viajeInfo = viaje;

			const programsId = viaje?.program_id;
			const companyId = viaje?.company_id ?? user?.company;

			if (programsId === undefined || programsId === null || programsId === '') {
				actividades = [];
				error = 'No se encontró un programa asociado al viaje (programs_id).';
				return;
			}
			if (companyId === undefined || companyId === null || companyId === '') {
				actividades = [];
				error = 'No se encontró el identificador de compañía (company_id).';
				return;
			}

			const query = `program_id=${encodeURIComponent(String(programsId))}&company_id=${encodeURIComponent(String(companyId))}`;
			const res = (await api.getData('activity', '', query, 0, schema)) as ApiResponse<Activity[]>;

			if (res.status === 'success' && Array.isArray(res.data)) {
				actividades = res.data;
			} else if (res.status === 'error') {
				actividades = [];
				error = res.message || 'No se pudieron cargar las actividades.';
			} else {
				actividades = [];
			}
		} catch (e) {
			console.error('[Campo Actividades] Error cargando activities:', e);
			actividades = [];
			error = 'Ocurrió un error al conectar con el servidor.';
		} finally {
			loading = false;
		}
	}

	async function toggleDone(actividad: Activity) {
		if (updatingId !== null) return;
		const idNum = Number(actividad.id);
		if (!Number.isFinite(idNum) || idNum <= 0) {
			updateError = 'La actividad no tiene un ID válido para actualizar.';
			return;
		}

		const nuevoValor = !isDone(actividad.Done);
		updatingId = actividad.id;
		updateError = '';

		try {
			const schema = user?.schema ?? 'global';
			const res = await api.updateData('activity', { Done: nuevoValor }, '', idNum, schema);

			if (res.status === 'success') {
				actividades = actividades.map((a) =>
					String(a.id) === String(actividad.id) ? { ...a, Done: nuevoValor } : a
				);
			} else {
				updateError = res.message || 'No se pudo actualizar el estado de la actividad.';
			}
		} catch (e) {
			console.error('[Campo Actividades] Error actualizando actividad:', e);
			updateError = 'Ocurrió un error al actualizar la actividad.';
		} finally {
			updatingId = null;
		}
	}
</script>

<div class="actividades-view">
	<!-- Encabezado -->
	<div class="view-header">
		<div class="header-text">
			<h1 class="view-title">Actividades</h1>
			<p class="view-sub">
				{#if viajeInfo}
					{[viajeInfo.program_name, getColegioCurso(viajeInfo)].filter(Boolean).join(' · ') ||
						'Marca cada actividad como realizada'}
				{:else}
					Marca cada actividad como realizada
				{/if}
			</p>
		</div>
		<button type="button" class="btn-refresh" onclick={cargarActividades} disabled={loading}>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.2"
				class={[loading && 'spin']}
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
			<span>Cargando actividades...</span>
		</div>
	{:else if error}
		<div class="state-box error-box" role="alert">
			<div class="state-icon">⚠️</div>
			<h3>No se pudieron cargar las actividades</h3>
			<p>{error}</p>
			<button type="button" class="btn-retry" onclick={cargarActividades}>Reintentar</button>
		</div>
	{:else if actividadesOrdenadas.length === 0}
		<div class="state-box">
			<div class="state-icon">📋</div>
			<h3>Sin actividades registradas</h3>
			<p>Este programa aún no tiene actividades asignadas.</p>
		</div>
	{:else}
		<!-- Resumen -->
		<section class="kpi-grid" aria-label="Resumen de actividades">
			<article class="kpi-card accent-teal">
				<span class="kpi-label">Realizadas</span>
				<span class="kpi-value">{totalRealizadas}</span>
			</article>
			<article class="kpi-card accent-amber">
				<span class="kpi-label">Pendientes</span>
				<span class="kpi-value">{totalPendientes}</span>
			</article>
			<article class="kpi-card accent-blue">
				<span class="kpi-label">Total</span>
				<span class="kpi-value">{totalActividades}</span>
			</article>
		</section>

		{#if updateError}
			<div class="error-banner" role="alert">
				<span>⚠️ {updateError}</span>
				<button
					type="button"
					class="banner-close"
					aria-label="Cerrar aviso"
					onclick={() => (updateError = '')}
				>
					×
				</button>
			</div>
		{/if}

		<!-- Grid de actividades -->
		<div class="activities-grid">
			{#each actividadesOrdenadas as a (a.id)}
				<article class={['activity-card', isDone(a.Done) && 'is-done']}>
					<div class="activity-top">
						<div class="activity-badges">
							<span class="pill-day">Día {a.day_number ?? '—'}</span>
							<span class={['pill-status', isDone(a.Done) ? 'done' : 'pending']}>
								{isDone(a.Done) ? 'Realizada' : 'Pendiente'}
							</span>
						</div>
						<span class="activity-date">{formatDate(a.activity_date)}</span>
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

					<div class="activity-actions">
						<button
							type="button"
							class={['btn-toggle', isDone(a.Done) && 'done']}
							disabled={updatingId !== null}
							onclick={() => toggleDone(a)}
						>
							{#if updatingId === a.id}
								<span class="btn-spinner" aria-hidden="true"></span>
								<span>Guardando...</span>
							{:else if isDone(a.Done)}
								<span>✓ Realizada (desmarcar)</span>
							{:else}
								<span>Marcar como realizada</span>
							{/if}
						</button>
					</div>
				</article>
			{/each}
		</div>
	{/if}
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	.actividades-view {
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
		gap: 18px;
	}

	.view-header {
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

	.view-title {
		margin: 0;
		font-size: 1.45rem;
		font-weight: 800;
		letter-spacing: -0.03em;
		color: #f8fafc;
	}

	.view-sub {
		margin: 0;
		font-size: 0.86rem;
		color: #94a3b8;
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
	}

	.btn-refresh:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.spin {
		animation: spin 0.8s linear infinite;
	}

	/* KPIs */
	.kpi-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}

	.kpi-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 14px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.05);
		border: 1px solid rgba(255, 255, 255, 0.09);
	}

	.kpi-card.accent-teal {
		border-color: rgba(45, 212, 191, 0.4);
	}

	.kpi-card.accent-amber {
		border-color: rgba(251, 191, 36, 0.4);
	}

	.kpi-card.accent-blue {
		border-color: rgba(59, 130, 246, 0.4);
	}

	.kpi-label {
		font-size: 0.72rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: #94a3b8;
	}

	.kpi-value {
		font-size: 1.7rem;
		font-weight: 800;
		color: #f8fafc;
		line-height: 1.1;
	}

	.error-banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 14px;
		border-radius: 12px;
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #fee2e2;
		font-size: 0.88rem;
	}

	.banner-close {
		background: none;
		border: none;
		color: inherit;
		font-size: 1.3rem;
		line-height: 1;
		cursor: pointer;
	}

	/* Grid de actividades */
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
		transition:
			border-color 0.2s ease,
			background 0.2s ease;
	}

	.activity-card.is-done {
		border-color: rgba(34, 197, 94, 0.4);
		background: rgba(34, 197, 94, 0.08);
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

	.pill-day,
	.pill-status {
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

	.pill-status.done {
		background: rgba(34, 197, 94, 0.22);
		color: #86efac;
		border: 1px solid rgba(34, 197, 94, 0.45);
	}

	.pill-status.pending {
		background: rgba(245, 158, 11, 0.18);
		color: #fde68a;
		border: 1px solid rgba(245, 158, 11, 0.4);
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

	.activity-actions {
		margin-top: 2px;
		display: flex;
		justify-content: flex-end;
	}

	.btn-toggle {
		min-height: 36px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 7px 14px;
		border: none;
		border-radius: 9px;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
		font-size: 0.8rem;
		font-weight: 700;
		font-family: inherit;
		cursor: pointer;
		white-space: nowrap;
		transition:
			transform 0.15s,
			opacity 0.2s,
			box-shadow 0.2s;
	}

	.btn-toggle:hover:not(:disabled) {
		box-shadow: 0 6px 18px rgba(56, 189, 248, 0.3);
	}

	.btn-toggle.done {
		background: rgba(34, 197, 94, 0.2);
		border: 1px solid rgba(34, 197, 94, 0.45);
		color: #86efac;
	}

	.btn-toggle:disabled {
		opacity: 0.65;
		cursor: not-allowed;
	}

	.btn-spinner {
		width: 15px;
		height: 15px;
		border: 2px solid rgba(15, 23, 42, 0.25);
		border-top-color: currentColor;
		border-radius: 50%;
		animation: spin 0.75s linear infinite;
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

	/* Desktop (fondo blanco del CampoLayout) */
	@media (min-width: 1200px) {
		.actividades-view {
			padding: 4px;
			color: #1e293b;
		}

		.view-title {
			color: #0f172a;
		}

		.view-sub {
			color: #64748b;
		}

		.btn-refresh {
			border-color: #cbd5e1;
			background: #f8fafc;
			color: #1d4ed8;
		}

		.kpi-card {
			background: #f8fafc;
			border-color: #e2e8f0;
		}

		.kpi-card.accent-teal {
			background: #f0fdfa;
			border-color: #99f6e4;
		}

		.kpi-card.accent-amber {
			background: #fffbeb;
			border-color: #fde68a;
		}

		.kpi-card.accent-blue {
			background: #eff6ff;
			border-color: #bfdbfe;
		}

		.kpi-label {
			color: #475569;
		}

		.kpi-value {
			color: #0f172a;
		}

		.error-banner {
			background: #fef2f2;
			border-color: #fca5a5;
			color: #991b1b;
		}

		.activity-card {
			background: #ffffff;
			border-color: #e2e8f0;
			box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
		}

		.activity-card.is-done {
			background: #f0fdf4;
			border-color: #86efac;
		}

		.pill-day {
			background: #eff6ff;
			color: #1d4ed8;
			border-color: #bfdbfe;
		}

		.pill-status.done {
			background: #dcfce7;
			color: #166534;
			border-color: #86efac;
		}

		.pill-status.pending {
			background: #fef3c7;
			color: #92400e;
			border-color: #f59e0b;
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

		.btn-toggle.done {
			background: #dcfce7;
			border-color: #22c55e;
			color: #166534;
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
	}
</style>
