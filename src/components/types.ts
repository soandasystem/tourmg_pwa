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
	id: number;
	schema: string;
	nombre?: string;
	email?: string;
}

export interface Trabajo {
	id: number;
	nombre: string;
	estado: string;
	fecha: string;
	grupo: string;
}

export interface ApiResponse<T = unknown> {
	status: string;
	data?: T;
	message?: string;
}
