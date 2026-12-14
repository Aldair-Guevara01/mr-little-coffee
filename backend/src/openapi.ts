import { OpenAPIObject } from '@nestjs/swagger';
import { SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';

const string = { type: 'string' } as const;
const uuid = { type: 'string', format: 'uuid' } as const;
const date = { type: 'string', format: 'date-time' } as const;
const integer = { type: 'integer' } as const;
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const array = (name: string): SchemaObject => ({ type: 'array', items: ref(name) });
const object = (properties: SchemaObject['properties'], required = Object.keys(properties ?? {})): SchemaObject => ({ type: 'object', properties, required });
export function documentResponses(document: OpenAPIObject) {
  const schemas: Record<string, SchemaObject> = {
    Category: object({ id: uuid, slug: string, name: string }),
    Product: object({ id: uuid, slug: string, name: string, description: string, image: string, category: ref('Category'), label: { ...string, nullable: true }, featured: { type: 'boolean' }, priceCents: { ...integer, nullable: true, minimum: 0 } }),
    ProductPage: object({ items: array('Product'), total: integer, page: integer, pageSize: integer, totalPages: integer }),
    Event: object({ id: uuid, title: string, description: string, startsAt: date, image: { ...string, nullable: true } }),
    User: object({ id: uuid, name: string, email: { ...string, format: 'email' }, phone: { ...string, nullable: true }, role: { ...string, enum: ['customer', 'admin'] } }),
    UserEnvelope: object({ user: ref('User') }),
    Message: object({ message: string }),
    Csrf: object({ csrfToken: string }),
    Reservation: object({ id: uuid, startsAt: date, people: integer, status: { ...string, enum: ['confirmed', 'cancelled'] }, createdAt: date }),
    BookingPeriod: object({ start: { ...string, example: '07:00' }, end: { ...string, example: '21:00' } }),
    BookingWeekday: object({ weekday: { ...integer, minimum: 1, maximum: 7 }, periods: array('BookingPeriod') }),
    BookingDateException: object({ date: { ...string, format: 'date' }, periods: array('BookingPeriod') }),
    BookingConfig: object({ timezone: string, openingHour: { type: 'number', description: 'Resumen semanal; weeklySchedule y dateOverrides definen los horarios efectivos.' }, closingHour: { type: 'number' }, slotMinutes: integer, capacity: integer, minPeople: integer, maxPeople: integer, minNoticeMinutes: integer, maxAdvanceDays: integer, weeklySchedule: array('BookingWeekday'), dateOverrides: array('BookingDateException'), revision: integer, serverNow: date, minDate: { ...string, format: 'date' }, maxDate: { ...string, format: 'date' } }),
    BookingCalendarDay: object({ date: { ...string, format: 'date' }, open: { type: 'boolean' }, available: { type: 'boolean' }, availableSlots: integer }),
    BookingCalendar: object({ timezone: string, minDate: { ...string, format: 'date' }, maxDate: { ...string, format: 'date' }, serverNow: date, revision: integer, days: array('BookingCalendarDay') }),
    AvailabilitySlot: object({ startsAt: date, time: string, available: { type: 'boolean' }, remaining: integer }),
    Availability: object({ date: { ...string, format: 'date' }, timezone: string, slots: array('AvailabilitySlot'), open: { type: 'boolean' }, revision: integer, serverNow: date, message: { ...string, nullable: true } }),
    Health: object({ status: { ...string, enum: ['ok'] }, database: { ...string, enum: ['ok'] } }),
    AdminProduct: { allOf: [ref('Product'), object({ active: { type: 'boolean' }, displayOrder: integer })] },
    AdminReservation: { allOf: [ref('Reservation'), object({ cancelledAt: { ...date, nullable: true }, user: object({ id: uuid, name: string, email: { ...string, format: 'email' } }) })] },
    AdminUser: { allOf: [ref('User'), object({ createdAt: date })] },
    AdminEvent: { allOf: [ref('Event'), object({ published: { type: 'boolean' } })] },
    AdminContact: object({ id: uuid, name: string, email: { ...string, format: 'email' }, subject: { ...string, nullable: true }, message: string, createdAt: date, status: { ...string, enum: ['new', 'in_progress', 'resolved'] }, internalNote: string, updatedAt: date }),
    AdminOverview: object({ products: object({ total: integer, active: integer }), reservations: object({ total: integer, confirmed: integer, cancelled: integer, upcoming: integer }), users: object({ total: integer, customers: integer, admins: integer }), events: object({ total: integer, published: integer }), contacts: object({ total: integer, pending: integer }) }),
    EntityId: object({ id: uuid }),
    AdminUserDetail: { allOf: [ref('AdminUser'), object({ reservations: array('Reservation') })] },
    AdminSettings: object({ booking: ref('BookingConfig'), currency: string, productImageKeys: { type: 'array', items: string } }),
    InventoryItem: object({ id: uuid, slug: string, name: string, active: { type: 'boolean' }, category: ref('Category'), stockOnHand: integer, reorderLevel: integer, updatedAt: { ...date, nullable: true } }),
    InventoryMovement: object({ id: uuid, productId: uuid, product: object({ id: uuid, name: string }), actor: object({ id: uuid, name: string }), quantity: integer, balanceAfter: integer, reason: string, createdAt: date }),
    InventoryBalance: object({ productId: uuid, stockOnHand: integer, reorderLevel: integer, updatedAt: date }),
    InventoryHistory: object({ items: array('InventoryMovement'), total: integer, page: integer, pageSize: integer }),
    AdminActivity: object({ id: uuid, actor: object({ id: uuid, name: string }), action: string, entityType: string, entityId: uuid, details: { type: 'object', additionalProperties: true }, createdAt: date }),
    AdminContactUpdate: object({ id: uuid, status: { ...string, enum: ['new', 'in_progress', 'resolved'] }, internalNote: string, updatedAt: date }),
    AdminReport: object({ from: string, to: string, timezone: string, generatedAt: date,
      reservations: object({ total: integer, confirmed: integer, cancelled: integer, confirmedPeople: integer, created: integer }),
      contacts: object({ total: integer, new: integer, inProgress: integer, resolved: integer }), customers: object({ registered: integer }), events: object({ total: integer, published: integer }), catalog: object({ total: integer, active: integer }),
      days: { type: 'array', items: object({ date: string, confirmed: integer, cancelled: integer, confirmedPeople: integer }) } }),
    ApiError: object({ statusCode: integer, message: { oneOf: [string, { type: 'array', items: string }] }, code: string }, ['statusCode', 'message']),
  };
  document.components ??= {};
  document.components.schemas = { ...document.components.schemas, ...schemas };
  const contracts: [string, 'get' | 'post' | 'patch', string, number, boolean?][] = [
    ['/api/health', 'get', 'Health', 200],
    ['/api/csrf', 'get', 'Csrf', 200], ['/api/categories', 'get', 'Category', 200, true], ['/api/products', 'get', 'ProductPage', 200], ['/api/products/{slug}', 'get', 'Product', 200],
    ['/api/events', 'get', 'Event', 200, true], ['/api/contact', 'post', 'Message', 201],
    ['/api/auth/register', 'post', 'UserEnvelope', 201], ['/api/auth/login', 'post', 'UserEnvelope', 200], ['/api/auth/me', 'get', 'UserEnvelope', 200], ['/api/auth/logout', 'post', 'Message', 200],
    ['/api/profile', 'get', 'UserEnvelope', 200], ['/api/profile', 'patch', 'UserEnvelope', 200],
    ['/api/auth/change-password', 'post', 'Message', 200],
    ['/api/reservations/config', 'get', 'BookingConfig', 200], ['/api/reservations/availability', 'get', 'Availability', 200], ['/api/reservations/calendar', 'get', 'BookingCalendar', 200],
    ['/api/reservations', 'get', 'Reservation', 200, true], ['/api/reservations', 'post', 'Reservation', 201], ['/api/reservations/{id}', 'get', 'Reservation', 200], ['/api/reservations/{id}/cancel', 'post', 'Reservation', 200],
    ['/api/admin/overview', 'get', 'AdminOverview', 200], ['/api/admin/products', 'get', 'AdminProduct', 200, true], ['/api/admin/reservations', 'get', 'AdminReservation', 200, true], ['/api/admin/users', 'get', 'AdminUser', 200, true], ['/api/admin/events', 'get', 'AdminEvent', 200, true], ['/api/admin/contacts', 'get', 'AdminContact', 200, true],
    ['/api/admin/categories', 'get', 'Category', 200, true], ['/api/admin/categories', 'post', 'Category', 201], ['/api/admin/categories/{id}', 'patch', 'Category', 200], ['/api/admin/categories/{id}/remove', 'post', 'Message', 200],
    ['/api/admin/products', 'post', 'EntityId', 201], ['/api/admin/products/{id}', 'patch', 'EntityId', 200], ['/api/admin/events', 'post', 'EntityId', 201], ['/api/admin/events/{id}', 'patch', 'EntityId', 200],
    ['/api/admin/contacts/{id}', 'patch', 'AdminContactUpdate', 200], ['/api/admin/reservations/{id}/cancel', 'post', 'Reservation', 200], ['/api/admin/users/{id}', 'get', 'AdminUserDetail', 200],
    ['/api/admin/settings', 'get', 'AdminSettings', 200], ['/api/admin/settings/booking', 'patch', 'BookingConfig', 200], ['/api/admin/activity', 'get', 'AdminActivity', 200, true], ['/api/admin/reports', 'get', 'AdminReport', 200],
    ['/api/admin/inventory', 'get', 'InventoryItem', 200, true], ['/api/admin/inventory/movements', 'get', 'InventoryHistory', 200], ['/api/admin/inventory/{id}/movements', 'post', 'InventoryMovement', 201], ['/api/admin/inventory/{id}', 'patch', 'InventoryBalance', 200],
  ];
  for (const [path, method, response, status, isArray] of contracts) {
    const operation = document.paths[path]?.[method];
    if (!operation) continue;
    operation.responses = { [status]: { description: 'Operación completada; escrituras confirmadas solo tras persistencia.', content: { 'application/json': { schema: isArray ? array(response) : ref(response) } } } };
    for (const [code, description] of [[400, 'Entrada inválida o campo no admitido'], [401, 'Sesión ausente, revocada o vencida'], [403, 'CSRF, origen o rol inválido'], [404, 'Recurso no encontrado o ajeno'], [409, 'Correo duplicado, reserva duplicada, conflicto de idempotencia o cupo agotado'], [429, 'Límite de intentos excedido'], [500, 'Fallo interno sin detalles sensibles']] as const) operation.responses[code] = { description, content: { 'application/json': { schema: ref('ApiError') } } };
    if (method !== 'get') {
      operation.security = [{ ...(operation.security?.[0] ?? {}), csrf: [] }];
      operation.parameters = [...(operation.parameters ?? []), { in: 'header', name: 'Origin', required: true, schema: string, description: 'Uno de los CORS_ORIGINS configurados. El navegador lo envía.' }];
    }
  }
  return document;
}
