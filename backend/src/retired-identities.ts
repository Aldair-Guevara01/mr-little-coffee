// Reserved historical identities remain blocked even before a legacy database is migrated.
// No aliases, passwords or switch can reactivate them.
export const retiredEmails = ['admin@demo.mrlittlecoffee.invalid', 'cliente@demo.mrlittlecoffee.invalid'];
export const isRetiredIdentity = (email: string) => retiredEmails.includes(email.trim().toLowerCase());
