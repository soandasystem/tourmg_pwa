import axios from 'axios';
import { secureStorage } from './secureStore';

// Habilitar el envío automático de cookies (incluyendo cookies HttpOnly) en todas las peticiones
axios.defaults.withCredentials = true;

/**
 * RENDER_ENDPOINT es la base de la URL para las peticiones API.
 * En desarrollo usa el proxy de Vite (/proxy-api → tourmanager-bnd.onrender.com/api).
 * En producción debe definirse VITE_API_BASE_URL en el .env con la URL completa.
 */
// En prod no existe el proxy de Vite (/proxy-api). Render debe inyectar VITE_RENDER con la URL base
// Ej: "https://tourmanager-bnd.onrender.com/api/v3.5/"
// En ese caso armamos ${VITE_RENDER}/${service}.
// En dev usamos el proxy de Vite.
interface BackendResponse<T = unknown> {
	success?: boolean;
	data?: T;
	error?: string;
}

interface ApiResponse<T = unknown> {
	status: 'success' | 'error';
	data: T;
	message: string;
}
const getApiEndpoint = () => {
	if (import.meta.env.DEV) {
		return '/proxy-api/v3.5';
	}

	const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;
	if (apiBaseUrl && !apiBaseUrl.startsWith('/proxy-api')) {
		return apiBaseUrl;
	}

	const renderUrl = import.meta.env.VITE_RENDER || 'https://tourmg-go.onrender.com';
	if (renderUrl.includes('/api')) {
		return renderUrl;
	}
	return `${renderUrl.replace(/\/$/, '')}/api/v3.5`;
};

export const RENDER_ENDPOINT = getApiEndpoint();
export const ROOT_URL = import.meta.env.DEV
	? ''
	: `${(import.meta.env.VITE_RENDER || 'https://tourmg-go.onrender.com').replace(/\/$/, '')}/`;

/**
 * Clase que replica la lógica de la clase PHP Renderrequest proporcionada.
 */
class RenderRequest {
	/**
	 * Construye las cabeceras HTTP necesarias.
	 * Solo incluye Authorization si existe un token válido.
	 */
	_getHeaders(schema: string = 'global', token: string = ''): Record<string, string> {

		const storedToken = secureStorage.getItem('_tk_');

		const access_token = token || (
			typeof storedToken === 'string' ? storedToken : ''
		);

		const headers: Record<string, string> = {
			Accept: 'application/json',
			'Content-Type': 'application/json',
			'X-Tenant-Schema': schema
		};

		if (
			access_token &&
			access_token !== 'null' &&
			access_token !== 'undefined'
		) {
			headers['Authorization'] = 'Bearer ' + access_token;
		}

		return headers;
	}

	/**
	 * Obtiene datos desde el servicio especificado.
	 * Reemplaza a getData($service, $body = "", $urlencode = "", $id = "", $token= "global")
	 */
	async getData(service: string = "", body: unknown = "", urlencode: string = "", id: number = 0, schema: string = "global", token: string = ''): Promise<ApiResponse<unknown>> {
		let endpoint = `${RENDER_ENDPOINT}/${service}`;
		if (id) endpoint += `/${id}`;
		if (urlencode) endpoint += `?${urlencode}`;

		try {
			const response = await axios.get<BackendResponse>(endpoint, {
				headers: this._getHeaders(schema, token),
				withCredentials: true,
				validateStatus: () => true // Capturar respuestas de error para procesar el JSON
			});

			let message: ApiResponse<unknown>;
			const result = response.data;
			if (!result || result.success === undefined) {
				message = { status: 'error', data: [], message: result?.error || 'Error desconocido' };
			} else {
				if (!result.success) {
					message = { status: 'error', data: [], message: result.error || 'Error desconocido' };
				} else {
					message = { status: 'success', data: result.data, message: '' };
				}
			}
			return message;
		} catch (error) {
			const errorMessage = error instanceof Error
				? error.message
				: 'Error desconocido';
			return { status: 'error', data: [], message: 'Curl error: ' + errorMessage };
		}
	}

	/**
	 * Envía nuevos datos al servicio (POST).
	 * Reemplaza a setData($service, $body = "", $urlencode = "", $id = "", $token= "global")
	 */
	async setData(service: string = "", body: unknown = null, urlencode: string = '', id: number = 0, schema: string = 'global', token: string = '') {
		let endpoint = `${RENDER_ENDPOINT}/${service}`;
		if (id) endpoint += `/${id}`;
		if (urlencode) endpoint += `?${urlencode}`;

		try {
			const response = await axios.post(endpoint, body, {
				headers: this._getHeaders(schema, token),
				withCredentials: true,
				validateStatus: (status) => status >= 200 && status < 300
			});

			const result = response.data;
			return { status: 'success', data: result, message: '' };
		} catch (error) {
			const errorMsg = error instanceof Error
				? error.message
				: 'Error desconocido';
			return { status: 'error', data: [], message: 'Error: ' + errorMsg };
		}
	}

	/**
	 * Actualiza datos existentes (PATCH).
	 * Reemplaza a updateData($service, $body = "", $urlencode = "", $id = "", $token= "global")
	 */
	async updateData(service: string = "", body: unknown = null, urlencode: string = '', id: number = 0, schema: string = 'global', token: string = '') {
		let endpoint = `${RENDER_ENDPOINT}/${service}`;
		if (id) endpoint += `/${id}`;
		if (urlencode) endpoint += `?${urlencode}`;

		try {
			const response = await axios.patch(endpoint, body, {
				headers: this._getHeaders(schema, token),
				withCredentials: true,
				validateStatus: (status) => status >= 200 && status < 300
			});

			const result = response.data;
			return { status: 'success', data: result, message: '' };
		} catch (error) {
			const errorMsg = error instanceof Error
				? error.message
				: 'Error desconocido';
			return { status: 'error', data: [], message: 'Error: ' + errorMsg };
		}
	}

	/**
	 * Elimina datos (DELETE).
	 * Reemplaza a deleteData($service, $body = "", $urlencode = "", $id = "", $token= "global")
	 */
	async deleteData(service: string = "", body: string = "", urlencode: string = '', id: number = 0, schema: string = 'global', token: string = '') {
		let endpoint = `${RENDER_ENDPOINT}/${service}`;
		if (id) endpoint += `/${id}`;
		if (urlencode) endpoint += `?${urlencode}`;

		try {
			const response = await axios.delete(endpoint, {
				headers: this._getHeaders(schema, token),
				withCredentials: true,
				validateStatus: () => true
			});

			const result = response.data;
			if (result && result.success === false) {
				return { status: 'error', data: [], message: result.error || 'Error al eliminar' };
			}
			return { status: 'success', data: result, message: '' };
		} catch (error) {
			const errorMsg = error instanceof Error
				? error.message
				: 'Error desconocido';

			return { status: 'error', data: [], message: 'Error: ' + errorMsg };
		}
	}
}

const api = new RenderRequest();
export default api;

// Función de compatibilidad para el código existente que usa fetchServiceData
export const fetchServiceData = async (service: string, schema: string, token: string) => {
	// Nota: El token se ignora deliberadamente si ya está en secureStorage
	// a través del comportamiento de la clase, pero se puede integrar si es necesario.
	const result = await api.getData(service, "", "", 0, schema, "");
	if (result.status === 'success') {
		return { success: true, data: result.data };
	} else {
		return { success: false, error: result.message };
	}
};
