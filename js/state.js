// Shared, mutable session state for the signed-in person
export const session = { user: null, profile: null, client: null };
export const isAdmin = () => session.profile?.role === 'admin';
export const isEmployee = () => session.profile?.role === 'employee';
export const isStaff = () => isAdmin() || isEmployee();
