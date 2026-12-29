import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({
				pages: 'dist',
				assets: 'dist',
				fallback: 'index.html',
				strict: false
			})
		})
	],
	server: {
		// Permite que todos los subdominios de localhost accedan al servidor de desarrollo.
		// Necesario para el esquema multi-tenant basado en subdominios.
		allowedHosts: true,
		proxy: {
			'/proxy-api': {
				target: 'https://tourmg-go.onrender.com',
				changeOrigin: true,
				secure: false,
				rewrite: (path) => path.replace(/^\/proxy-api/, '/api'),
				configure: (proxy) => {
					proxy.on('proxyReq', (proxyReq) => {
						// Reemplazar el header Host para que el backend de render.com lo acepte correctamente
						proxyReq.setHeader('Host', 'tourmg-go.onrender.com');
					});
				}
			}
		}
	}
});
