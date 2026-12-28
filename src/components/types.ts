export interface CompanyRecord {
	id: number | string;
	identificador?: string;
	schema_name?: string;
	plancode_id?: number | string;
	subdominio?: string;
}

export interface TokenPayload {
	token?: string;
	data?: {
		token?: string;
	};
}

export interface UserRecord {
	id: number | string;
	name?: string;
	username?: string;
	company_id?: number | string;
	roles_id?: number | string;
	rol?: {
		description?: string;
		permissions?: string | Record<string, string[]>;
	};
	trip_coordinator?: string
}

export interface CourseRecord {
	id: number | string;
	nombreapod?: string;
	company_id?: number | string;
	sale_id?: number | string;
	rutapod?: string;
}

export interface UserData {
	rol_id?: number | string;
	nombre?: string;
	email?: string;
}

export interface SelectItem {
	value: string | number;
	label: string;
	sublabel?: string;
}

export interface User {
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

export interface Trabajo {
	id: number;
	nombre: string;
	estado: string;
	fecha: string;
	grupo: string;
}

export interface SaleInforme {
	id?: number | string;
	fecha?: string;
	identificador?: string;
	curso?: number | string;
	idcurso?: string;
	nroalumno?: number | string;
	liberados?: number | string;
	fechasalida?: string;
	activo?: number | string;
	state?: string;
	correo_encargado?: string;
	encargado?: string;
	type_sale?: string;
	trip_coordinator?: string;
	total_curso?: number | string;
	establecimiento_nombre?: string;
	seller_name?: string;
	program_name?: string;
	program_id?: number | string;
	company_id?: number | string;
}

export interface Activity {
	id: number | string;
	day_number?: number | string;
	activity_order?: number | string;
	activity_date?: string;
	start_time?: string;
	end_time?: string;
	name?: string;
	description?: string;
	location?: string;
	programs_id?: number | string;
	company_id?: number | string;
}

export interface PasajeroCurso {
	id?: number | string;
	sale_id?: number | string;
	company_id?: number | string;
	rutalumno?: string;
	pasaporte?: string;
	nombrealumno?: string;
}

export interface ApiResponse<T = unknown> {
	status: string;
	data?: T;
	message?: string;
}
