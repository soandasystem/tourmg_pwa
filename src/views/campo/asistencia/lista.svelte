<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '../../../stores/auth';
	import { campoStore } from '../../../stores/campoStore';
	import api from '../../../lib/apis';
	import type { User, SaleInforme, PasajeroCurso, ApiResponse } from '../../../components/types';

	let pasajeros = $state<PasajeroCurso[]>([]);
	let viajeInfo = $state<SaleInforme | null>(null);
	let searchTerm = $state('');
	let loading = $state(true);
	let error = $state('');

	let user = $derived($authStore.user as User | null);

	function normalizeStr(str: string | undefined | null): string {
		return (str ?? '')
			.toString()
			.toLowerCase()
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '');
	}

	let pasajerosOrdenados = $derived(
		[...pasajeros].sort((a, b) =>
			(a.nombrealumno || '').localeCompare(b.nombrealumno || '', 'es', { sensitivity: 'base' })
		)
	);

	let pasajerosFiltrados = $derived.by(() => {
		const term = normalizeStr(searchTerm.trim());
		if (!term) return pasajerosOrdenados;

		return pasajerosOrdenados.filter(
			(p) =>
				normalizeStr(p.nombrealumno).includes(term) ||
				normalizeStr(p.rutalumno).includes(term) ||
				normalizeStr(p.pasaporte).includes(term)
		);
	});

	function getColegioCurso(v: SaleInforme | null): string {
		if (!v) return '';
		const base = [v.establecimiento_nombre, v.curso].filter(Boolean).join(' - ');
		if (base && v.idcurso) return `${base} / ${v.idcurso}`;
		return base || (v.idcurso ? `Curso ${v.idcurso}` : '');
	}

	onMount(async () => {
		await cargarPasajeros();
	});

	async function resolverViaje(schema: string): Promise<SaleInforme | null> {
		const actual = $campoStore.trabajoActual as SaleInforme | null;
		if (actual?.id) {
			return actual;
		}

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

	async function cargarPasajeros() {
		loading = true;
		error = '';

		try {
			const schema = user?.schema ?? 'global';
			const viaje = await resolverViaje(schema);
			viajeInfo = viaje;

			const saleId = viaje?.id ?? user?.sale;
			const companyId = viaje?.company_id ?? user?.company;

			if (saleId === undefined || saleId === null || saleId === '') {
				pasajeros = [];
				error = 'No se encontró un viaje asignado (sale_id).';
				return;
			}
			if (companyId === undefined || companyId === null || companyId === '') {
				pasajeros = [];
				error = 'No se encontró el identificador de compañía (company_id).';
				return;
			}

			const query = `sale_id=${encodeURIComponent(String(saleId))}&company_id=${encodeURIComponent(String(companyId))}`;
			const res = (await api.getData('curso', '', query, 0, schema)) as ApiResponse<
				PasajeroCurso[]
			>;

			if (res.status === 'success' && Array.isArray(res.data)) {
				pasajeros = res.data;
			} else if (res.status === 'error') {
				pasajeros = [];
				error = res.message || 'No se pudo cargar el listado de pasajeros.';
			} else {
				pasajeros = [];
			}
		} catch (e) {
			console.error('[Campo Pasajeros] Error cargando curso:', e);
			pasajeros = [];
			error = 'Ocurrió un error al conectar con el servidor.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="pasajeros-view">
	<!-- Encabezado -->
	<div class="view-header">
		<div class="header-text">
			<h1 class="view-title">Listado de Pasajeros</h1>
			<p class="view-sub">
				{#if viajeInfo}
					{[viajeInfo.program_name, getColegioCurso(viajeInfo)].filter(Boolean).join(' · ') ||
						'Pasajeros registrados en el viaje'}
				{:else}
					Pasajeros registrados en el viaje
				{/if}
			</p>
		</div>
		<button type="button" class="btn-refresh" onclick={cargarPasajeros} disabled={loading}>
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
			<span>Cargando pasajeros...</span>
		</div>
	{:else if error}
		<div class="state-box error-box" role="alert">
			<div class="state-icon">⚠️</div>
			<h3>No se pudo cargar el listado</h3>
			<p>{error}</p>
			<button type="button" class="btn-retry" onclick={cargarPasajeros}>Reintentar</button>
		</div>
	{:else if pasajeros.length === 0}
		<div class="state-box">
			<div class="state-icon">👥</div>
			<h3>Sin pasajeros registrados</h3>
			<p>No se encontraron alumnos para este viaje.</p>
		</div>
	{:else}
		<!-- Barra de resumen y búsqueda -->
		<div class="toolbar">
			<div class="search-box">
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					class="search-icon"
				>
					<circle cx="11" cy="11" r="8" />
					<line x1="21" y1="21" x2="16.65" y2="16.65" />
				</svg>
				<input
					type="search"
					placeholder="Buscar por nombre, RUT o pasaporte..."
					bind:value={searchTerm}
					aria-label="Buscar pasajero"
				/>
			</div>
			<div class="count-badge">
				{#if searchTerm.trim()}
					{pasajerosFiltrados.length} de {pasajeros.length} pasajeros
				{:else}
					{pasajeros.length} pasajeros
				{/if}
			</div>
		</div>

		{#if pasajerosFiltrados.length === 0}
			<div class="state-box">
				<div class="state-icon">🔍</div>
				<h3>Sin coincidencias</h3>
				<p>No hay pasajeros que coincidan con "{searchTerm}".</p>
			</div>
		{:else}
			<!-- Vista tarjetas (móvil / tablet) -->
			<div class="pasajeros-cards">
				{#each pasajerosFiltrados as p, i (p.id ?? `${p.rutalumno}-${p.pasaporte}-${i}`)}
					<article class="pasajero-card">
						<div class="card-index">{i + 1}</div>
						<div class="card-body">
							<h3 class="pasajero-nombre">{p.nombrealumno || 'Sin nombre'}</h3>
							<div class="pasajero-docs">
								<span class="doc-item">
									<strong>RUT:</strong>
									<span class="mono">{p.rutalumno || '—'}</span>
								</span>
								<span class="doc-item">
									<strong>Pasaporte:</strong>
									<span class="mono">{p.pasaporte || '—'}</span>
								</span>
							</div>
						</div>
					</article>
				{/each}
			</div>

			<!-- Vista tabla (desktop) -->
			<div class="table-wrapper">
				<table class="pasajeros-table">
					<thead>
						<tr>
							<th class="col-num">#</th>
							<th>Nombre alumno</th>
							<th>RUT alumno</th>
							<th>Pasaporte</th>
						</tr>
					</thead>
					<tbody>
						{#each pasajerosFiltrados as p, i (p.id ?? `${p.rutalumno}-${p.pasaporte}-${i}`)}
							<tr>
								<td class="col-num">{i + 1}</td>
								<td class="col-name">{p.nombrealumno || 'Sin nombre'}</td>
								<td class="mono">{p.rutalumno || '—'}</td>
								<td class="mono">{p.pasaporte || '—'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/if}
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	.pasajeros-view {
		padding: 16px;
		min-height: 100%;
		font-family: 'Inter', system-ui, -apple-system, sans-serif;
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

	/* Toolbar */
	.toolbar {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.search-box {
		position: relative;
		flex: 1;
	}

	.search-icon {
		position: absolute;
		left: 14px;
		top: 50%;
		transform: translateY(-50%);
		color: #64748b;
		pointer-events: none;
	}

	.search-box input {
		width: 100%;
		min-height: 44px;
		padding: 10px 14px 10px 40px;
		border-radius: 12px;
		border: 1px solid rgba(148, 163, 184, 0.24);
		background: rgba(255, 255, 255, 0.05);
		color: #f8fafc;
		font-size: 16px;
		font-family: inherit;
		box-sizing: border-box;
	}

	.search-box input::placeholder {
		color: #64748b;
	}

	.search-box input:focus {
		outline: none;
		border-color: #38bdf8;
		box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
	}

	.count-badge {
		align-self: flex-start;
		padding: 6px 12px;
		border-radius: 999px;
		font-size: 0.8rem;
		font-weight: 700;
		background: rgba(56, 189, 248, 0.16);
		color: #7dd3fc;
		border: 1px solid rgba(56, 189, 248, 0.3);
		white-space: nowrap;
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

	/* Tarjetas móvil/tablet */
	.pasajeros-cards {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.pasajero-card {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 14px 16px;
		border-radius: 14px;
		border: 1px solid rgba(255, 255, 255, 0.09);
		background: rgba(255, 255, 255, 0.04);
	}

	.card-index {
		width: 32px;
		height: 32px;
		border-radius: 10px;
		background: rgba(56, 189, 248, 0.16);
		color: #7dd3fc;
		font-size: 0.82rem;
		font-weight: 700;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.card-body {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		flex: 1;
	}

	.pasajero-nombre {
		margin: 0;
		font-size: 0.96rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.pasajero-docs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		font-size: 0.82rem;
		color: #94a3b8;
	}

	.doc-item strong {
		color: #cbd5e1;
		font-weight: 600;
		margin-right: 4px;
	}

	.mono {
		font-variant-numeric: tabular-nums;
	}

	/* Tabla oculta en móvil/tablet */
	.table-wrapper {
		display: none;
	}

	@media (min-width: 640px) {
		.toolbar {
			flex-direction: row;
			align-items: center;
		}

		.count-badge {
			align-self: center;
		}
	}

	/* Desktop (fondo blanco del CampoLayout) */
	@media (min-width: 1200px) {
		.pasajeros-view {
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

		.btn-refresh:hover:not(:disabled) {
			background: #eff6ff;
			border-color: #3b82f6;
		}

		.search-box input {
			background: #ffffff;
			border-color: #cbd5e1;
			color: #0f172a;
			font-size: 0.9rem;
		}

		.count-badge {
			background: #eff6ff;
			color: #1d4ed8;
			border-color: #bfdbfe;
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

		.pasajeros-cards {
			display: none;
		}

		.table-wrapper {
			display: block;
			overflow-x: auto;
			border-radius: 12px;
			border: 1px solid #e2e8f0;
			background: #ffffff;
		}

		.pasajeros-table {
			width: 100%;
			border-collapse: collapse;
			font-size: 0.9rem;
		}

		.pasajeros-table th {
			text-align: left;
			padding: 12px 16px;
			font-size: 0.78rem;
			font-weight: 700;
			text-transform: uppercase;
			letter-spacing: 0.04em;
			color: #475569;
			background: #f8fafc;
			border-bottom: 1px solid #e2e8f0;
		}

		.pasajeros-table td {
			padding: 12px 16px;
			color: #334155;
			border-bottom: 1px solid #f1f5f9;
		}

		.pasajeros-table tbody tr:last-child td {
			border-bottom: none;
		}

		.pasajeros-table tbody tr:hover {
			background: #f8fafc;
		}

		.col-num {
			width: 56px;
			color: #64748b;
			font-weight: 600;
		}

		.col-name {
			font-weight: 600;
			color: #0f172a;
		}
	}
</style>
