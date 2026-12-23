import { writable } from 'svelte/store';

// Intentamos recuperar el idcl guardado en localStorage (solo en cliente)
const savedIdcl = typeof window !== 'undefined' ? localStorage.getItem('idcl') || '' : '';

export const tenantStore = writable(savedIdcl);

// Cada vez que cambie, lo guardamos en localStorage
tenantStore.subscribe((value) => {
	if (typeof window !== 'undefined' && value) {
		localStorage.setItem('idcl', value);
	}
});
