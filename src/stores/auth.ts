import { writable } from 'svelte/store';
import { secureStorage } from '../lib/secureStore';

export interface AuthUser {
	id: number | string;
	name?: string;
	username?: string;
	position?: string;
	company?: number | string;
	schema: string;
	plancode?: string | number;
	rol_id?: number | string;
	codecompany?: string;
	sale?: number | string;
	userrut?: string;
	permissions?: Record<string, string[]>;
	tripcoordinator?: string;
}

// Ahora cargamos los datos de forma desencriptada
const initialToken = secureStorage.getItem('_tk_') as string | null;
const initialUser = secureStorage.getItem('_us_') as AuthUser | null;

export const authStore = writable<{
	isAuthenticated: boolean;
	token: string | null;
	user: AuthUser | null;
}>({
	isAuthenticated: !!initialToken || !!initialUser,
	token: initialToken,
	user: initialUser
});

export const login = (token: string, user: AuthUser) => {
	// Guardamos con nombres de clave poco obvios
	secureStorage.setItem('_tk_', token);
	secureStorage.setItem('_us_', user);

	authStore.set({
		isAuthenticated: true,
		token,
		user
	});
};

export const logout = () => {
	secureStorage.removeItem('_tk_');
	secureStorage.removeItem('_us_');
	if (typeof window !== 'undefined') {
		localStorage.removeItem('last_activity');
	}
	authStore.set({
		isAuthenticated: false,
		token: null,
		user: null
	});
};
