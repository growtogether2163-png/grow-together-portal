// Shared, mutable session state for the signed-in person
export const session = { user: null, profile: null, client: null };
export const isAdmin = () => session.profile?.role === 'admin';
export const isEmployee = () => session.profile?.role === 'employee';
export const isStaff = () => isAdmin() || isEmployee();

import { DEFAULT_PERMISSIONS } from './config.js';
// Which sections the signed-in person may use (admins: all)
export const perms = () => session.profile?.permissions ?? DEFAULT_PERMISSIONS;
export const can = (p) => isAdmin() || (isEmployee() && perms().includes(p));
