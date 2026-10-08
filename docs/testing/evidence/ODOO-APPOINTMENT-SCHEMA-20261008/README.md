# Native Odoo Appointment inspection — 8 October 2026

Read-only audit of existing tngo-tv.odoo.com, TNGo company 1 and website 1, using the existing protected VPS client and in-memory credential. No key or cookie is included in these artifacts or copied to a new location. TLS verification and redirect rejection were retained; only fixed-host metadata/read methods were called.

schema.json records actual fields_get metadata for appointment.type, appointment.slot, appointment.resource, appointment.booking.line, appointment.invite and calendar.event. methods.json records the installed model API metadata obtained from the documented controller's readonly /doc-bearer/<model>.json route using the existing bearer client. availability-probe.json records the website-1 appointment type query: zero types. No slot or booking operation was fabricated for a nonexistent type.

The tenant's appointment.type and calendar.event models lack company_id. Scope must be verified through website/company, current staff/resource company and exact server-owned subject/booker/booking-line mappings. calendar_get_available_slots(start_utc, end_utc) is present. Generic create/write/cancel methods are not evidence of an atomic reservation or idempotency contract. No real reservation, cancellation, payment, message, account or fiscal settings write occurred.

Official implementation used to identify the supported read-only metadata route:
https://github.com/odoo/odoo/blob/master/addons/api_doc/controllers/api_doc.py

Official API transaction reference:
https://www.odoo.com/documentation/19.0/developer/reference/external_api.html

This inspection describes the installed tenant; it does not claim completion of a native booking journey or production transport.
