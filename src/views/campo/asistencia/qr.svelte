<script lang="ts">
	import { onMount } from 'svelte';
	import dayjs from 'dayjs';
	import { authStore } from '../../../stores/auth';
	import { campoStore } from '../../../stores/campoStore';
	import QrScanner from '../../../components/campo/QrScanner.svelte';
	import api from '../../../lib/apis';
	import type { User, SaleInforme, PasajeroCurso, ApiResponse } from '../../../components/types';

	interface PasajeroContado {
		key: string;
		pasajero: PasajeroCurso;
		hora: string;
		metodo: 'QR' | 'Manual';
	}

	interface Feedback {
		tipo: 'success' | 'duplicate' | 'error';
		titulo: string;
		detalle: string;
	}

	let pasajeros = $state<PasajeroCurso[]>([]);
	let contados = $state<PasajeroContado[]>([]);
	let viajeInfo = $state<SaleInforme | null>(null);
	let searchTerm = $state('');
	let loading = $state(true);
	let error = $state('');
	let feedback = $state<Feedback | null>(null);

	let user = $derived($authStore.user as User | null);

	function normalizeText(str: string | undefined | null): string {
		return (str ?? '')
			.toString()
			.toLowerCase()
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '');
	}

	function normalizeRut(str: string | undefined | null): string {
		return (str ?? '')
			.toString()
			.replace(/[\s.-]/g, '')
			.toUpperCase();
	}

	function getPasajeroKey(p: PasajeroCurso): string {
		if (p.id !== undefined && p.id !== null && p.id !== '') return `id:${p.id}`;
		const rut = normalizeRut(p.rutalumno);
		if (rut) return `rut:${rut}`;
		return `name:${normalizeText(p.nombrealumno)}`;
	}

	function getColegioCurso(v: SaleInforme | null): string {
		if (!v) return '';
		const base = [v.establecimiento_nombre, v.curso].filter(Boolean).join(' - ');
		if (base && v.idcurso) return `${base} / ${v.idcurso}`;
		return base || (v.idcurso ? `Curso ${v.idcurso}` : '');
	}

	let contadosKeys = $derived(new Set(contados.map((c) => c.key)));
	let totalPasajeros = $derived(pasajeros.length);
	let totalContados = $derived(contados.length);
	let totalPendientes = $derived(Math.max(0, totalPasajeros - totalContados));

	let resultadosBusqueda = $derived.by(() => {
		const raw = searchTerm.trim();
		if (!raw) return [];

		const textTerm = normalizeText(raw);
		const rutTerm = normalizeRut(raw);

		return pasajeros.filter((p) => {
			const matchName = normalizeText(p.nombrealumno).includes(textTerm);
			const matchRut = rutTerm.length > 0 && normalizeRut(p.rutalumno).includes(rutTerm);
			const matchPass = normalizeText(p.pasaporte).includes(textTerm);
			return matchName || matchRut || matchPass;
		});
	});

	onMount(async () => {
		await cargarPasajeros();
	});

	async function resolverViaje(schema: string): Promise<SaleInforme | null> {
		const actual = $campoStore.trabajoActual as SaleInforme | null;
		if (actual?.id) return actual;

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
				error = res.message || 'No se pudo cargar la lista de pasajeros.';
			} else {
				pasajeros = [];
			}
		} catch (e) {
			console.error('[Campo QR] Error cargando curso:', e);
			pasajeros = [];
			error = 'Ocurrió un error al conectar con el servidor.';
		} finally {
			loading = false;
		}
	}

	function registrarPasajero(pasajero: PasajeroCurso, metodo: 'QR' | 'Manual') {
		const key = getPasajeroKey(pasajero);
		const existente = contados.find((c) => c.key === key);

		if (existente) {
			feedback = {
				tipo: 'duplicate',
				titulo: 'Pasajero ya contado',
				detalle: `${pasajero.nombrealumno || 'Sin nombre'} (${pasajero.rutalumno || 'Sin RUT'}) ya fue registrado a las ${existente.hora}.`
			};
			return;
		}

		const registro: PasajeroContado = {
			key,
			pasajero,
			hora: dayjs().format('HH:mm:ss'),
			metodo
		};

		contados = [registro, ...contados];
		feedback = {
			tipo: 'success',
			titulo: 'Pasajero contado',
			detalle: `${pasajero.nombrealumno || 'Sin nombre'} (${pasajero.rutalumno || 'Sin RUT'}) · ${registro.hora}`
		};
	}

	function extraerRutDeQr(rawValue: string): string {
		const trimmed = rawValue.trim();
		// Si viene en formato query/url con rut=...
		const match = trimmed.match(/rut=([^&\s]+)/i);
		if (match?.[1]) return match[1];
		return trimmed;
	}

	function handleQrScan(rawValue: string) {
		const candidate = extraerRutDeQr(rawValue);
		const normRut = normalizeRut(candidate);

		if (!normRut) {
			feedback = {
				tipo: 'error',
				titulo: 'QR inválido',
				detalle: 'El código escaneado no contiene información válida.'
			};
			return;
		}

		const encontrado = pasajeros.find((p) => normalizeRut(p.rutalumno) === normRut);
		if (!encontrado) {
			feedback = {
				tipo: 'error',
				titulo: 'Pasajero no encontrado',
				detalle: `No se encontró ningún pasajero en este viaje "${candidate}".`
			};
			return;
		}

		registrarPasajero(encontrado, 'QR');
	}

	function quitarContado(key: string) {
		contados = contados.filter((c) => c.key !== key);
	}

	function reiniciarConteo() {
		contados = [];
		feedback = null;
	}
</script>

<div class="qr-view">
	<!-- Encabezado -->
	<div class="view-header">
		<div class="header-text">
			<h1 class="view-title">Contar y Verificar (QR)</h1>
			<p class="view-sub">
				{#if viajeInfo}
					{[viajeInfo.program_name, getColegioCurso(viajeInfo)].filter(Boolean).join(' · ') ||
						'Escanea el QR o busca por nombre o RUT'}
				{:else}
					Escanea el QR o busca por nombre o RUT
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
			<span>Cargando nómina de pasajeros...</span>
		</div>
	{:else if error}
		<div class="state-box error-box" role="alert">
			<div class="state-icon">⚠️</div>
			<h3>No se pudo cargar la nómina</h3>
			<p>{error}</p>
			<button type="button" class="btn-retry" onclick={cargarPasajeros}>Reintentar</button>
		</div>
	{:else}
		<!-- KPIs de conteo -->
		<section class="kpi-grid" aria-label="Resumen de conteo">
			<article class="kpi-card accent-teal">
				<span class="kpi-label">Contados</span>
				<span class="kpi-value">{totalContados}</span>
			</article>
			<article class="kpi-card accent-amber">
				<span class="kpi-label">Pendientes</span>
				<span class="kpi-value">{totalPendientes}</span>
			</article>
			<article class="kpi-card accent-blue">
				<span class="kpi-label">Total viaje</span>
				<span class="kpi-value">{totalPasajeros}</span>
			</article>
		</section>

		<!-- Alerta de resultado de escaneo / conteo -->
		{#if feedback}
			<div class={['feedback-banner', feedback.tipo]} role="status" aria-live="polite">
				<div class="feedback-icon">
					{#if feedback.tipo === 'success'}✅{:else if feedback.tipo === 'duplicate'}⚠️{:else}❌{/if}
				</div>
				<div class="feedback-text">
					<strong>{feedback.titulo}</strong>
					<span>{feedback.detalle}</span>
				</div>
				<button
					type="button"
					class="feedback-close"
					aria-label="Cerrar aviso"
					onclick={() => (feedback = null)}
				>
					×
				</button>
			</div>
		{/if}

		<!-- Escáner QR + Búsqueda manual -->
		<div class="capture-grid">
			<section class="panel-card">
				<h2 class="panel-title">Escáner QR</h2>
				<p class="panel-sub">Apunta la cámara al código QR del pasajero para contarlo.</p>
				<QrScanner continuous={true} label="Iniciar escáner QR" onscan={handleQrScan} />
			</section>

			<section class="panel-card">
				<h2 class="panel-title">Buscar por nombre o RUT</h2>
				<p class="panel-sub">Úsalo si el pasajero no tiene QR o no puedes abrir la cámara.</p>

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
						placeholder="Nombre, RUT o pasaporte..."
						bind:value={searchTerm}
						aria-label="Buscar pasajero por nombre o RUT"
					/>
				</div>

				{#if searchTerm.trim()}
					{#if resultadosBusqueda.length === 0}
						<p class="search-empty">Sin coincidencias para "{searchTerm}".</p>
					{:else}
						<div class="search-results">
							{#each resultadosBusqueda as p (getPasajeroKey(p))}
								<div class="result-row">
									<div class="result-info">
										<span class="result-name">{p.nombrealumno || 'Sin nombre'}</span>
										<span class="result-rut">{p.rutalumno || 'Sin RUT'}</span>
									</div>
									<button
										type="button"
										class={['btn-count', contadosKeys.has(getPasajeroKey(p)) && 'done']}
										onclick={() => registrarPasajero(p, 'Manual')}
									>
										{contadosKeys.has(getPasajeroKey(p)) ? 'Ya contado' : 'Contar'}
									</button>
								</div>
							{/each}
						</div>
					{/if}
				{/if}
			</section>
		</div>

		<!-- Listado de contados (en vivo) -->
		<section class="counted-section" aria-label="Pasajeros contados">
			<div class="counted-header">
				<div class="section-bar">
					<h2>Pasajeros contados</h2>
					<span class="count-pill">{totalContados}</span>
				</div>
				{#if totalContados > 0}
					<button type="button" class="btn-reset" onclick={reiniciarConteo}>
						Reiniciar conteo
					</button>
				{/if}
			</div>

			{#if contados.length === 0}
				<div class="state-box">
					<div class="state-icon">📷</div>
					<h3>Aún no has contado pasajeros</h3>
					<p>Cada pasajero verificado aparecerá aquí inmediatamente.</p>
				</div>
			{:else}
				<div class="counted-list">
					{#each contados as item, idx (item.key)}
						<article class="counted-card">
							<div class="counted-index">{totalContados - idx}</div>
							<div class="counted-body">
								<span class="counted-name">{item.pasajero.nombrealumno || 'Sin nombre'}</span>
								<div class="counted-meta">
									<span class="mono">{item.pasajero.rutalumno || 'Sin RUT'}</span>
									{#if item.pasajero.pasaporte}
										<span class="meta-sep">·</span>
										<span class="mono">Pas: {item.pasajero.pasaporte}</span>
									{/if}
									<span class="meta-sep">·</span>
									<span>{item.hora}</span>
									<span class={['method-badge', item.metodo === 'QR' ? 'qr' : 'manual']}>
										{item.metodo}
									</span>
								</div>
							</div>
							<button
								type="button"
								class="btn-remove"
								aria-label="Quitar del conteo"
								title="Quitar del conteo"
								onclick={() => quitarContado(item.key)}
							>
								×
							</button>
						</article>
					{/each}
				</div>
			{/if}
		</section>
	{/if}
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	.qr-view {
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

	/* Feedback */
	.feedback-banner {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding: 14px 16px;
		border-radius: 14px;
		border: 1px solid transparent;
	}

	.feedback-banner.success {
		background: rgba(34, 197, 94, 0.14);
		border-color: rgba(34, 197, 94, 0.4);
		color: #dcfce7;
	}

	.feedback-banner.duplicate {
		background: rgba(245, 158, 11, 0.15);
		border-color: rgba(245, 158, 11, 0.45);
		color: #fef3c7;
	}

	.feedback-banner.error {
		background: rgba(239, 68, 68, 0.14);
		border-color: rgba(239, 68, 68, 0.4);
		color: #fee2e2;
	}

	.feedback-icon {
		font-size: 1.25rem;
		line-height: 1.2;
	}

	.feedback-text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 0.88rem;
	}

	.feedback-close {
		background: none;
		border: none;
		color: inherit;
		font-size: 1.3rem;
		line-height: 1;
		cursor: pointer;
		opacity: 0.8;
		padding: 0 4px;
	}

	/* Paneles de captura */
	.capture-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 14px;
	}

	.panel-card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px;
		border-radius: 16px;
		background: rgba(255, 255, 255, 0.04);
		border: 1px solid rgba(255, 255, 255, 0.09);
	}

	.panel-title {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.panel-sub {
		margin: 0;
		font-size: 0.82rem;
		color: #94a3b8;
	}

	.search-box {
		position: relative;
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
		background: rgba(2, 6, 23, 0.45);
		color: #f8fafc;
		font-size: 16px;
		font-family: inherit;
		box-sizing: border-box;
	}

	.search-box input:focus {
		outline: none;
		border-color: #38bdf8;
		box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
	}

	.search-empty {
		margin: 4px 0 0;
		font-size: 0.85rem;
		color: #94a3b8;
	}

	.search-results {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-height: 280px;
		overflow-y: auto;
	}

	.result-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.04);
		border: 1px solid rgba(255, 255, 255, 0.08);
	}

	.result-info {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.result-name {
		font-size: 0.9rem;
		font-weight: 600;
		color: #f8fafc;
	}

	.result-rut {
		font-size: 0.78rem;
		color: #94a3b8;
		font-variant-numeric: tabular-nums;
	}

	.btn-count {
		padding: 8px 14px;
		border-radius: 9px;
		border: none;
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
		font-size: 0.82rem;
		font-weight: 700;
		font-family: inherit;
		cursor: pointer;
		white-space: nowrap;
	}

	.btn-count.done {
		background: rgba(245, 158, 11, 0.2);
		border: 1px solid rgba(245, 158, 11, 0.45);
		color: #fde68a;
	}

	/* Contados */
	.counted-section {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.counted-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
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
		font-size: 0.76rem;
		font-weight: 700;
		background: rgba(45, 212, 191, 0.18);
		color: #5eead4;
	}

	.btn-reset {
		padding: 7px 12px;
		border-radius: 9px;
		border: 1px solid rgba(248, 113, 113, 0.4);
		background: rgba(239, 68, 68, 0.12);
		color: #fca5a5;
		font-size: 0.8rem;
		font-weight: 600;
		font-family: inherit;
		cursor: pointer;
	}

	.counted-list {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.counted-card {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		border-radius: 14px;
		background: rgba(34, 197, 94, 0.08);
		border: 1px solid rgba(34, 197, 94, 0.28);
	}

	.counted-index {
		width: 30px;
		height: 30px;
		border-radius: 9px;
		background: rgba(34, 197, 94, 0.2);
		color: #86efac;
		font-size: 0.82rem;
		font-weight: 800;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.counted-body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}

	.counted-name {
		font-size: 0.94rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.counted-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		font-size: 0.78rem;
		color: #cbd5e1;
	}

	.meta-sep {
		color: #64748b;
	}

	.mono {
		font-variant-numeric: tabular-nums;
	}

	.method-badge {
		padding: 1px 7px;
		border-radius: 999px;
		font-size: 0.7rem;
		font-weight: 700;
	}

	.method-badge.qr {
		background: rgba(56, 189, 248, 0.2);
		color: #7dd3fc;
	}

	.method-badge.manual {
		background: rgba(167, 139, 250, 0.2);
		color: #c4b5fd;
	}

	.btn-remove {
		width: 30px;
		height: 30px;
		border-radius: 8px;
		border: none;
		background: rgba(255, 255, 255, 0.08);
		color: #cbd5e1;
		font-size: 1.15rem;
		line-height: 1;
		cursor: pointer;
		flex-shrink: 0;
	}

	/* Estados */
	.state-box {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 10px;
		padding: 40px 20px;
		border-radius: 16px;
		background: rgba(255, 255, 255, 0.04);
		border: 1px solid rgba(255, 255, 255, 0.08);
		color: #94a3b8;
	}

	.state-box h3 {
		margin: 0;
		color: #f1f5f9;
		font-size: 1.02rem;
	}

	.state-box p {
		margin: 0;
		font-size: 0.86rem;
	}

	.error-box {
		border-color: rgba(239, 68, 68, 0.35);
		background: rgba(239, 68, 68, 0.08);
	}

	.state-icon {
		font-size: 2.2rem;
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

	@media (min-width: 900px) {
		.capture-grid {
			grid-template-columns: 1fr 1fr;
			align-items: start;
		}
	}

	/* Desktop (fondo blanco del CampoLayout) */
	@media (min-width: 1200px) {
		.qr-view {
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

		.feedback-banner.success {
			background: #f0fdf4;
			border-color: #86efac;
			color: #166534;
		}

		.feedback-banner.duplicate {
			background: #fffbeb;
			border-color: #fcd34d;
			color: #92400e;
		}

		.feedback-banner.error {
			background: #fef2f2;
			border-color: #fca5a5;
			color: #991b1b;
		}

		.panel-card {
			background: #ffffff;
			border-color: #e2e8f0;
			box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
		}

		.panel-title {
			color: #0f172a;
		}

		.panel-sub {
			color: #64748b;
		}

		.search-box input {
			background: #ffffff;
			border-color: #cbd5e1;
			color: #0f172a;
			font-size: 0.9rem;
		}

		.result-row {
			background: #f8fafc;
			border-color: #e2e8f0;
		}

		.result-name {
			color: #0f172a;
		}

		.result-rut {
			color: #64748b;
		}

		.btn-count.done {
			background: #fef3c7;
			border-color: #f59e0b;
			color: #92400e;
		}

		.section-bar h2 {
			color: #0f172a;
		}

		.count-pill {
			background: #ccfbf1;
			color: #0f766e;
		}

		.btn-reset {
			background: #fef2f2;
			border-color: #fca5a5;
			color: #991b1b;
		}

		.counted-card {
			background: #f0fdf4;
			border-color: #bbf7d0;
		}

		.counted-index {
			background: #dcfce7;
			color: #166534;
		}

		.counted-name {
			color: #0f172a;
		}

		.counted-meta {
			color: #475569;
		}

		.method-badge.qr {
			background: #e0f2fe;
			color: #0369a1;
		}

		.method-badge.manual {
			background: #ede9fe;
			color: #6d28d9;
		}

		.btn-remove {
			background: #e2e8f0;
			color: #334155;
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
