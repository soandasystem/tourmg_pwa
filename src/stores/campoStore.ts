import { writable } from 'svelte/store';

/**
 * Store central del módulo Campo.
 * Mantiene el estado de trabajo activo, actividades, grupo y asistencia.
 */
export const campoStore = writable({
	trabajoActual: null, // { id, nombre, fecha, grupo_id, estado }
	actividadActual: null, // { id, nombre, inicio, fin, fotos[] }
	grupoAlumnos: [], // [{ id, nombre, rut, foto_url, ... }]
	asistencia: {}, // { alumno_id: true | false }
	fotosPendientes: [] // [{ blob, actividad_id, subiendo: bool }]
});

// Helpers para mutar el store fácilmente
export const campoActions = {

};
