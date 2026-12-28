<script lang="ts">
	import { goto } from '$app/navigation';
	import { tenantStore } from '../stores/tenant';
	import { authStore } from '../stores/auth';
	import { hasPermission } from '../lib/utils';
	import { secureStorage } from '../lib/secureStore';
	import { isSidebarOpen, toggleSidebar } from '../stores/sidebarStore';
	import type { UserData } from './types';

	let userData: UserData = $derived($authStore.user || secureStorage.getItem('_us_') || {});

	let rol = $derived(userData?.rol_id);

	let { activePath = '' } = $props();

	let idcl = $derived($tenantStore);
	let baseUrl = `/admin`;
	let user = $derived($authStore.user);

	// Estado para controlar la apertura de los submenús
	let openSubmenu = ''; // values: 'config', 'integraciones', 'gds', 'ventas', 'pagos'

	// Abrir automáticamente el submenú correspondiente si estamos en alguna de sus rutas
</script>

<div class="sidebar-menu {$isSidebarOpen ? '' : 'closed'}">
	<div class="sidebar-menu-header">
		<div class="brand-text">MENÚ PRINCIPAL</div>
		<button
			class="hamburger-btn"
			onclick={toggleSidebar}
			title="Cerrar menú"
			aria-label="Cerrar menú"
		>
			<i class="fa fa-bars"></i>
		</button>
	</div>
	<div class="sidebar-menu-inner">
		<ul class="main-menu">
			<li class={activePath === '/campo' ? 'active' : ''}>
				<a href="/campo">
					<i class="fa fa-compass"></i>
					<span class="title">Dashboard</span>
				</a>
			</li>

			<li class="menu-divider">Operación en Campo</li>

			<li class={activePath.startsWith('/campo/asistencia/lista') ? 'active' : ''}>
				<a href="/campo/asistencia/lista">
					<i class="fa fa-users"></i>
					<span class="title">Listado de pasajeros</span>
				</a>
			</li>

			<li class={activePath.startsWith('/campo/asistencia/qr') ? 'active' : ''}>
				<a href="/campo/asistencia/qr">
					<i class="fa fa-qrcode"></i>
					<span class="title">Contar y verificar (QR)</span>
				</a>
			</li>

			<li class={activePath.startsWith('/campo/actividades') ? 'active' : ''}>
				<a href="/campo/actividades">
					<i class="fa fa-camera"></i>
					<span class="title">Actividades y fotos</span>
				</a>
			</li>

			<li class={activePath.startsWith('/campo/ficha') ? 'active' : ''}>
				<a href="/campo/ficha">
					<i class="fa fa-medkit"></i>
					<span class="title">Info y ficha médica</span>
				</a>
			</li>
		</ul>
	</div>
</div>

<style>
	/* Contenedor principal del Sidebar */
	.sidebar-menu {
		width: 260px;
		min-width: 260px;
		background-color: #0c0d12;
		color: #ffffff;
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		transition:
			width 0.3s ease,
			min-width 0.3s ease;
		position: relative;
		z-index: 100;
		box-shadow: 3px 0 16px rgba(0, 0, 0, 0.45);
		user-select: none;
	}

	.sidebar-menu.closed {
		width: 0;
		min-width: 0;
		overflow: hidden;
	}

	.hamburger-btn {
		background: none;
		border: none;
		color: #ffffff;
		font-size: 1.4rem;
		cursor: pointer;
		padding: 0.5rem;
		transition:
			color 0.2s ease,
			transform 0.2s ease;
	}
	.hamburger-btn:hover {
		color: #38bdf8;
		transform: scale(1.1);
	}

	/* Cabecera del Sidebar */
	.sidebar-menu-header {
		height: 70px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 25px;
		background-color: #06070a;
		border-bottom: 1px solid #1a1e28;
		margin-bottom: 8px;
	}

	.brand-text {
		color: #ffffff;
		font-weight: 700;
		font-size: 0.85rem;
		letter-spacing: 1.5px;
		text-transform: uppercase;
	}

	.sidebar-menu-inner {
		flex: 1;
		overflow-y: auto;
	}

	/* Menú Principal */
	.main-menu {
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.main-menu li {
		position: relative;
	}

	.main-menu li a {
		display: flex;
		align-items: center;
		padding: 12px 25px;
		color: #ffffff;
		text-decoration: none;
		transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
		font-size: 0.88rem;
		font-weight: 500;
		border-left: 3px solid transparent;
	}

	.main-menu li a i {
		width: 20px;
		margin-right: 12px;
		font-size: 1rem;
		text-align: center;
		color: #cbd5e1;
		transition: all 0.2s ease;
	}

	/* Hover en opciones principales: azul vibrante y halo de fondo */
	.main-menu li a:hover {
		background-color: rgba(56, 189, 248, 0.12);
		color: #38bdf8 !important;
		border-left-color: #38bdf8;
	}

	.main-menu li a:hover i {
		color: #38bdf8 !important;
		transform: scale(1.15);
	}

	/* Opción activa principal */
	.main-menu li.active > a {
		background-color: rgba(56, 189, 248, 0.18);
		color: #38bdf8 !important;
		border-left-color: #38bdf8;
		font-weight: 600;
	}

	.main-menu li.active > a i {
		color: #38bdf8 !important;
	}

	/* Custom scrollbar para el sidebar */
	.sidebar-menu::-webkit-scrollbar,
	.sidebar-menu-inner::-webkit-scrollbar {
		width: 5px;
	}
	.sidebar-menu::-webkit-scrollbar-track,
	.sidebar-menu-inner::-webkit-scrollbar-track {
		background: #06070a;
	}
	.sidebar-menu::-webkit-scrollbar-thumb,
	.sidebar-menu-inner::-webkit-scrollbar-thumb {
		background: #1e293b;
		border-radius: 4px;
	}
	.sidebar-menu::-webkit-scrollbar-thumb:hover,
	.sidebar-menu-inner::-webkit-scrollbar-thumb:hover {
		background: #38bdf8;
	}
</style>
