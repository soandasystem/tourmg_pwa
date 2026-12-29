<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '../../stores/auth';
	import { campoStore } from '../../stores/campoStore';
	import QrScanner from '../../components/campo/QrScanner.svelte';
	import api from '../../lib/apis';
	import type {
		User,
		SaleInforme,
		PasajeroCurso,
		FichaMedica,
		ApiResponse
	} from '../../components/types';

	const CONDICIONES_BOOL = [
		'hipertension',
		'diabetes',
		'asma',
		'epilepsia',
		'arritmias',
		'enfermedades_cardiacas',
		'enfermedades_respiratorias',
		'enfermedades_renales'
	] as const;

	const ALERGIAS_BOOL = ['alergia_alimentos', 'alergia_insectos', 'alergia_otras'] as const;

	const ALIMENTACION_BOOL = [
		'vegetariano',
		'vegano',
		'celiaco',
		'intolerancia_lactosa',
		'diabetico_alim'
	] as const;

	let pasajeros = $state<PasajeroCurso[]>([]);
	let viajeInfo = $state<SaleInforme | null>(null);
	let searchTerm = $state('');
	let loading = $state(true);
	let error = $state('');

	let pasajeroSeleccionado = $state<PasajeroCurso | null>(null);
	let ficha = $state<FichaMedica | null>(null);
	let loadingFicha = $state(false);
	let fichaError = $state('');
	let qrError = $state('');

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

	function isTrue(val: unknown): boolean {
		if (val === true || val === 1) return true;
		if (typeof val === 'string') {
			const v = val.trim().toLowerCase();
			return v === 'true' || v === '1' || v === 'si' || v === 'sí';
		}
		return false;
	}

	function formatText(val: unknown): string {
		if (val === undefined || val === null || String(val).trim() === '') return '—';
		return String(val);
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

	let condicionesActivas = $derived(
		ficha ? CONDICIONES_BOOL.filter((k) => isTrue(ficha?.[k])) : []
	);
	let alergiasActivas = $derived(ficha ? ALERGIAS_BOOL.filter((k) => isTrue(ficha?.[k])) : []);
	let alimentacionActiva = $derived(
		ficha ? ALIMENTACION_BOOL.filter((k) => isTrue(ficha?.[k])) : []
	);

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
				error = res.message || 'No se pudo cargar la nómina de pasajeros.';
			} else {
				pasajeros = [];
			}
		} catch (e) {
			console.error('[Campo Ficha] Error cargando curso:', e);
			pasajeros = [];
			error = 'Ocurrió un error al conectar con el servidor.';
		} finally {
			loading = false;
		}
	}

	async function seleccionarPasajero(pasajero: PasajeroCurso) {
		qrError = '';
		fichaError = '';
		ficha = null;
		pasajeroSeleccionado = pasajero;

		if (pasajero.id === undefined || pasajero.id === null || pasajero.id === '') {
			fichaError = 'El pasajero seleccionado no tiene un curso_id válido.';
			return;
		}

		loadingFicha = true;
		try {
			const schema = user?.schema ?? 'global';
			const query = `curso_id=${encodeURIComponent(String(pasajero.id))}`;
			const res = (await api.getData('ficha', '', query, 0, schema)) as ApiResponse<
				FichaMedica[] | FichaMedica
			>;

			if (res.status === 'success') {
				if (Array.isArray(res.data)) {
					ficha = res.data[0] ?? null;
				} else if (res.data && typeof res.data === 'object') {
					ficha = res.data;
				} else {
					ficha = null;
				}

				if (!ficha) {
					fichaError = 'No se encontró ficha médica registrada para este pasajero.';
				}
			} else {
				fichaError = res.message || 'No se pudo consultar la ficha médica.';
			}
		} catch (e) {
			console.error('[Campo Ficha] Error cargando ficha:', e);
			fichaError = 'Ocurrió un error al consultar la ficha médica.';
		} finally {
			loadingFicha = false;
		}
	}

	function extraerRutDeQr(rawValue: string): string {
		const trimmed = rawValue.trim();
		const match = trimmed.match(/rut=([^&\s]+)/i);
		if (match?.[1]) return match[1];
		return trimmed;
	}

	function handleQrScan(rawValue: string) {
		qrError = '';
		const candidate = extraerRutDeQr(rawValue);
		const normRut = normalizeRut(candidate);

		if (!normRut) {
			qrError = 'El código QR escaneado no contiene informacion válido.';
			return;
		}

		const encontrado = pasajeros.find((p) => normalizeRut(p.rutalumno) === normRut);
		if (!encontrado) {
			qrError = `No se encontró ningún pasajero en este viaje  "${candidate}".`;
			return;
		}

		void seleccionarPasajero(encontrado);
	}

	function limpiarSeleccion() {
		pasajeroSeleccionado = null;
		ficha = null;
		fichaError = '';
		qrError = '';
	}
</script>

<div class="ficha-view">
	<!-- Encabezado -->
	<div class="view-header">
		<div class="header-text">
			<h1 class="view-title">Info y Ficha Médica</h1>
			<p class="view-sub">
				{#if viajeInfo}
					{[viajeInfo.program_name, getColegioCurso(viajeInfo)].filter(Boolean).join(' · ') ||
						'Busca por QR, nombre o RUT para ver la ficha médica'}
				{:else}
					Busca por QR, nombre o RUT para ver la ficha médica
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
		{#if qrError}
			<div class="error-banner" role="alert">
				<span>⚠️ {qrError}</span>
				<button
					type="button"
					class="banner-close"
					aria-label="Cerrar aviso"
					onclick={() => (qrError = '')}
				>
					×
				</button>
			</div>
		{/if}

		<!-- Buscadores (QR + Nombre / RUT) -->
		<div class="capture-grid">
			<section class="panel-card">
				<h2 class="panel-title">Escáner QR</h2>
				<p class="panel-sub">Escanea el código QR del pasajero para abrir su ficha médica.</p>
				<QrScanner continuous={false} label="Escanear QR" onscan={handleQrScan} />
			</section>

			<section class="panel-card">
				<h2 class="panel-title">Buscar por nombre o RUT</h2>
				<p class="panel-sub">Encuentra al pasajero y selecciona para ver su ficha.</p>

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
										<span class="result-rut">
											{p.rutalumno || 'Sin RUT'}{p.pasaporte ? ` · Pas: ${p.pasaporte}` : ''}
										</span>
									</div>
									<button type="button" class="btn-select" onclick={() => seleccionarPasajero(p)}>
										Ver ficha
									</button>
								</div>
							{/each}
						</div>
					{/if}
				{/if}
			</section>
		</div>

		<!-- Ficha médica seleccionada -->
		{#if pasajeroSeleccionado}
			<section class="ficha-section" aria-label="Ficha médica del pasajero">
				<div class="pasajero-banner">
					<div class="pasajero-banner-info">
						<span class="banner-label">Pasajero seleccionado</span>
						<h2>{pasajeroSeleccionado.nombrealumno || 'Sin nombre'}</h2>
						<div class="banner-docs">
							<span><strong>RUT:</strong> {pasajeroSeleccionado.rutalumno || '—'}</span>
							<span><strong>Pasaporte:</strong> {pasajeroSeleccionado.pasaporte || '—'}</span>
						</div>
					</div>
					<button type="button" class="btn-clear" onclick={limpiarSeleccion}> Limpiar </button>
				</div>

				{#if loadingFicha}
					<div class="state-box">
						<div class="spinner"></div>
						<span>Consultando ficha médica...</span>
					</div>
				{:else if fichaError}
					<div class="state-box error-box" role="alert">
						<div class="state-icon">🏥</div>
						<h3>Sin ficha médica disponible</h3>
						<p>{fichaError}</p>
						<button
							type="button"
							class="btn-retry"
							onclick={() => pasajeroSeleccionado && seleccionarPasajero(pasajeroSeleccionado)}
						>
							Reintentar
						</button>
					</div>
				{:else if ficha}
					<div class="ficha-grid">
						<!-- Datos físicos -->
						<article class="info-card">
							<h3>Datos médicos básicos</h3>
							<div class="fields-grid four">
								<div class="field-item">
									<span class="field-label">grupo sanguineo</span>
									<span class="field-value highlight">{formatText(ficha.grupo_sanguineo)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">edad</span>
									<span class="field-value">{formatText(ficha.edad)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">peso</span>
									<span class="field-value">{formatText(ficha.peso)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">estatura</span>
									<span class="field-value">{formatText(ficha.estatura)}</span>
								</div>
							</div>
						</article>

						<!-- Condiciones (bool solo marcados) -->
						<article class="info-card">
							<h3>Condiciones médicas</h3>
							{#if condicionesActivas.length > 0}
								<div class="badge-list">
									{#each condicionesActivas as key}
										<span class="bool-badge danger">{key}</span>
									{/each}
								</div>
							{:else}
								<p class="none-text">Ninguna</p>
							{/if}
							<div class="field-item single">
								<span class="field-label">otrasenfermedades</span>
								<span class="field-value">{formatText(ficha.otras_enfermedades)}</span>
							</div>
						</article>

						<!-- Tratamiento -->
						<article class="info-card full-width">
							<h3>Tratamiento</h3>
							<div class="fields-grid two">
								<div class="field-item">
									<span class="field-label">bajo tratamiento</span>
									<span class="field-value">{formatText(ficha.bajo_tratamiento)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">diagnostico</span>
									<span class="field-value">{formatText(ficha.diagnostico)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">medicamentos tratamiento</span>
									<span class="field-value">{formatText(ficha.medicamentos_tratamiento)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">dosis tratamiento</span>
									<span class="field-value">{formatText(ficha.dosis_tratamiento)}</span>
								</div>
							</div>
						</article>

						<!-- Alergias -->
						<article class="info-card">
							<h3>Alergias</h3>
							<div class="field-item single">
								<span class="field-label">alergia medicamentos</span>
								<span class="field-value">{formatText(ficha.alergia_medicamentos)}</span>
							</div>
							{#if alergiasActivas.length > 0}
								<div class="badge-list">
									{#each alergiasActivas as key}
										<span class="bool-badge warning">{key}</span>
									{/each}
								</div>
							{:else}
								<p class="none-text">Sin alergias</p>
							{/if}
						</article>

						<!-- Movilidad y asistencia -->
						<article class="info-card">
							<h3>Movilidad y asistencia</h3>
							<div class="fields-grid one">
								<div class="field-item">
									<span class="field-label">dificultad movilidad</span>
									<span class="field-value">{formatText(ficha.dificultad_movilidad)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">asistencia movilidad</span>
									<span class="field-value">{formatText(ficha.asistencia_movilidad)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">asistencia especial</span>
									<span class="field-value">{formatText(ficha.asistencia_especial)}</span>
								</div>
							</div>
						</article>

						<!-- Restricciones alimentarias -->
						<article class="info-card">
							<h3>Restricciones alimentarias</h3>
							{#if alimentacionActiva.length > 0}
								<div class="badge-list">
									{#each alimentacionActiva as key}
										<span class="bool-badge info">{key}</span>
									{/each}
								</div>
							{:else}
								<p class="none-text">Ninguna</p>
							{/if}
							<div class="field-item single">
								<span class="field-label">otra restriccion alimentaria</span>
								<span class="field-value">{formatText(ficha.otra_restriccion_alim)}</span>
							</div>
						</article>

						<!-- Contacto de emergencia -->
						<article class="info-card">
							<h3>Contacto de emergencia</h3>
							<div class="fields-grid two">
								<div class="field-item">
									<span class="field-label">nombre contacto</span>
									<span class="field-value">{formatText(ficha.contacto_nombre)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">relacion contacto</span>
									<span class="field-value">{formatText(ficha.contacto_relacion)}</span>
								</div>
								<div class="field-item">
									<span class="field-label">fono contacto</span>
									{#if ficha.contacto_telefono1}
										<a class="field-link" href="tel:{ficha.contacto_telefono1}">
											{ficha.contacto_telefono1}
										</a>
									{:else}
										<span class="field-value">—</span>
									{/if}
								</div>
								<div class="field-item">
									<span class="field-label">fono contacto</span>
									{#if ficha.contacto_telefono2}
										<a class="field-link" href="tel:{ficha.contacto_telefono2}">
											{ficha.contacto_telefono2}
										</a>
									{:else}
										<span class="field-value">—</span>
									{/if}
								</div>
							</div>
						</article>

						<!-- Observaciones -->
						<article class="info-card full-width">
							<h3>Observaciones</h3>
							<div class="field-item single">
								<span class="field-label">observaciones</span>
								<span class="field-value multiline">{formatText(ficha.observaciones)}</span>
							</div>
						</article>
					</div>
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

	.ficha-view {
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

	/* Buscadores */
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
		max-height: 260px;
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

	.btn-select {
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

	/* Ficha */
	.ficha-section {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.pasajero-banner {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 16px 18px;
		border-radius: 16px;
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.35);
	}

	.banner-label {
		font-size: 0.72rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: #7dd3fc;
	}

	.pasajero-banner h2 {
		margin: 4px 0 6px;
		font-size: 1.25rem;
		font-weight: 800;
		color: #f8fafc;
	}

	.banner-docs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		font-size: 0.82rem;
		color: #cbd5e1;
	}

	.btn-clear {
		padding: 8px 14px;
		border-radius: 9px;
		border: 1px solid rgba(148, 163, 184, 0.35);
		background: rgba(255, 255, 255, 0.08);
		color: #e2e8f0;
		font-size: 0.82rem;
		font-weight: 600;
		font-family: inherit;
		cursor: pointer;
	}

	.ficha-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 12px;
	}

	.info-card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 18px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.04);
		border: 1px solid rgba(255, 255, 255, 0.09);
	}

	.info-card h3 {
		margin: 0;
		font-size: 0.92rem;
		font-weight: 700;
		color: #7dd3fc;
		border-bottom: 1px solid rgba(255, 255, 255, 0.08);
		padding-bottom: 8px;
	}

	.fields-grid {
		display: grid;
		gap: 12px;
	}

	.fields-grid.one {
		grid-template-columns: 1fr;
	}

	.fields-grid.two {
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	}

	.fields-grid.four {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.field-item {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.field-item.single {
		margin-top: 2px;
	}

	.field-label {
		font-size: 0.72rem;
		font-weight: 700;
		color: #94a3b8;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.field-value {
		font-size: 0.92rem;
		color: #f8fafc;
		font-weight: 500;
		word-break: break-word;
	}

	.field-value.highlight {
		font-size: 1.08rem;
		font-weight: 800;
		color: #fca5a5;
	}

	.field-value.multiline {
		white-space: pre-wrap;
		line-height: 1.45;
	}

	.field-link {
		font-size: 0.92rem;
		font-weight: 600;
		color: #7dd3fc;
		text-decoration: none;
	}

	.field-link:hover {
		text-decoration: underline;
	}

	.badge-list {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.bool-badge {
		padding: 5px 11px;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 700;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.bool-badge.danger {
		background: rgba(239, 68, 68, 0.2);
		border: 1px solid rgba(239, 68, 68, 0.45);
		color: #fecaca;
	}

	.bool-badge.warning {
		background: rgba(245, 158, 11, 0.2);
		border: 1px solid rgba(245, 158, 11, 0.45);
		color: #fde68a;
	}

	.bool-badge.info {
		background: rgba(45, 212, 191, 0.18);
		border: 1px solid rgba(45, 212, 191, 0.45);
		color: #99f6e4;
	}

	.none-text {
		margin: 0;
		font-size: 0.84rem;
		color: #64748b;
		font-style: italic;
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

	@media (min-width: 768px) {
		.fields-grid.four {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}

		.ficha-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.info-card.full-width {
			grid-column: 1 / -1;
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
		.ficha-view {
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

		.error-banner {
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

		.pasajero-banner {
			background: #eff6ff;
			border-color: #bfdbfe;
		}

		.banner-label {
			color: #1d4ed8;
		}

		.pasajero-banner h2 {
			color: #0f172a;
		}

		.banner-docs {
			color: #475569;
		}

		.btn-clear {
			background: #ffffff;
			border-color: #cbd5e1;
			color: #334155;
		}

		.info-card {
			background: #ffffff;
			border-color: #e2e8f0;
			box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
		}

		.info-card h3 {
			color: #0369a1;
			border-bottom-color: #e2e8f0;
		}

		.field-label {
			color: #64748b;
		}

		.field-value {
			color: #0f172a;
		}

		.field-value.highlight {
			color: #b91c1c;
		}

		.field-link {
			color: #1d4ed8;
		}

		.bool-badge.danger {
			background: #fee2e2;
			border-color: #f87171;
			color: #991b1b;
		}

		.bool-badge.warning {
			background: #fef3c7;
			border-color: #f59e0b;
			color: #92400e;
		}

		.bool-badge.info {
			background: #ccfbf1;
			border-color: #2dd4bf;
			color: #0f766e;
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
