<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { Html5Qrcode as Html5QrcodeType } from 'html5-qrcode';

	interface Props {
		continuous?: boolean;
		label?: string;
		cooldownMs?: number;
		onscan?: (value: string) => void;
	}

	let {
		continuous = false,
		label = 'Escanear QR',
		cooldownMs = 2000,
		onscan
	}: Props = $props();

	let html5QrCode: Html5QrcodeType | null = null;
	let scanning = $state(false);
	let ready = $state(false);
	let errorMsg = $state('');
	let lastResult = $state('');
	let lastScanAt = 0;

	onMount(async () => {
		try {
			const { Html5Qrcode } = await import('html5-qrcode');
			html5QrCode = new Html5Qrcode('qr-reader-campo');
			ready = true;
		} catch (e) {
			console.error('[QrScanner] Error cargando html5-qrcode:', e);
			errorMsg = 'No se pudo cargar el escáner QR.';
		}
	});

	onDestroy(() => {
		void stopScan();
	});

	async function startScan() {
		if (!html5QrCode || scanning) return;
		errorMsg = '';
		scanning = true;

		try {
			await html5QrCode.start(
				{ facingMode: 'environment' },
				{ fps: 10, qrbox: { width: 240, height: 240 } },
				(decodedText) => {
					const now = Date.now();
					if (continuous && decodedText === lastResult && now - lastScanAt < cooldownMs) {
						return;
					}
					lastResult = decodedText;
					lastScanAt = now;

					if (!continuous) {
						void stopScan();
					}
					onscan?.(decodedText);
				},
				() => {
					// errores de frame ignorados silenciosamente
				}
			);
		} catch (err) {
			console.error('[QrScanner] Error abriendo cámara:', err);
			errorMsg = 'No se pudo acceder a la cámara. Verifica los permisos del navegador.';
			scanning = false;
		}
	}

	async function stopScan() {
		if (html5QrCode && scanning) {
			try {
				await html5QrCode.stop();
			} catch {
				// ignorar error al detener si ya estaba detenido
			}
			scanning = false;
		}
	}
</script>

<div class="qr-scanner-wrapper">
	<div id="qr-reader-campo" class={['qr-reader', scanning && 'active']}></div>

	{#if errorMsg}
		<div class="qr-error" role="alert">⚠️ {errorMsg}</div>
	{/if}

	<div class="qr-controls">
		{#if !scanning}
			<button type="button" class="btn-scan start" onclick={startScan} disabled={!ready}>
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
				>
					<rect x="3" y="3" width="5" height="5" />
					<rect x="16" y="3" width="5" height="5" />
					<rect x="3" y="16" width="5" height="5" />
					<path
						d="M21 16h-3v3M21 21h-2M16 21v-2M11 3v5H6M11 8H6M8 11H3M16 11h5v5M11 13v3h3v5M11 21v-2"
					/>
				</svg>
				<span>{label}</span>
			</button>
		{:else}
			<button type="button" class="btn-scan stop" onclick={stopScan}>
				<span>⏹ Detener escáner</span>
			</button>
		{/if}
	</div>
</div>

<style>
	.qr-scanner-wrapper {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		width: 100%;
	}

	.qr-reader {
		width: 100%;
		max-width: 340px;
		border-radius: 16px;
		overflow: hidden;
		border: 2px dashed rgba(110, 231, 247, 0.35);
		background: #0f172a;
		min-height: 44px;
		transition:
			border-color 0.25s,
			box-shadow 0.25s;
	}

	.qr-reader.active {
		border-style: solid;
		border-color: #38bdf8;
		box-shadow: 0 0 20px rgba(56, 189, 248, 0.22);
	}

	.qr-error {
		background: rgba(239, 68, 68, 0.12);
		border: 1px solid rgba(239, 68, 68, 0.35);
		color: #fca5a5;
		padding: 10px 14px;
		border-radius: 10px;
		font-size: 0.85rem;
		text-align: center;
		width: 100%;
		max-width: 340px;
	}

	.btn-scan {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 46px;
		padding: 10px 24px;
		border: none;
		border-radius: 12px;
		font-size: 0.92rem;
		font-weight: 700;
		cursor: pointer;
		transition:
			transform 0.15s,
			box-shadow 0.2s,
			opacity 0.2s;
		font-family: 'Inter', system-ui, sans-serif;
	}

	.btn-scan.start {
		background: linear-gradient(135deg, #6ee7f7, #3b82f6);
		color: #0f172a;
	}

	.btn-scan.start:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow: 0 6px 20px rgba(56, 189, 248, 0.35);
	}

	.btn-scan.start:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.btn-scan.stop {
		background: rgba(239, 68, 68, 0.16);
		border: 1px solid rgba(239, 68, 68, 0.45);
		color: #fca5a5;
	}

	.btn-scan:active:not(:disabled) {
		transform: scale(0.97);
	}
</style>
