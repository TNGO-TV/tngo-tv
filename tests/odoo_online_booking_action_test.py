"""Actual XML source executed against an isolated ORM contract double.
These cases prove action logic and simulated transaction rollback, not Enterprise
Appointment method behavior, installed tenant execution, or real PostgreSQL locks.
"""
import ast
import copy
import datetime
import hashlib
import json
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "integrations/odoo/online/tngo_booking_operations_online"
ACTION = ET.parse(MODULE / "actions/cancel_booking.xml").find(".//field[@name='code']").text.strip()

class UserError(Exception):
    pass

class Rows(list):
    @property
    def ids(self):
        return [row.id for row in self]
    def check_access(self, mode):
        for row in self:
            row.check_access(mode)
    def lock_for_update(self):
        for row in self:
            row.lock_for_update()
    def invalidate_recordset(self):
        pass

class Row:
    def __init__(self, f=None, **values):
        self.f = f
        self.__dict__.update(values)
    def __bool__(self):
        return bool(self.id)
    def __len__(self):
        return 1 if self else 0
    def exists(self):
        return self
    def check_access(self, mode):
        if self.f.denied == self.id:
            raise UserError("ACCESS_DENIED")
    def lock_for_update(self):
        self.f.locks.append(self.id)
        if self.f.contended == self.id:
            raise UserError("LOCK_CONTENDED")
    def invalidate_recordset(self):
        pass
    def with_context(self, **values):
        self.f.method_context = values
        return self
    def action_set_appointment_cancelled(self):
        self.f.calls += 1
        self.appointment_status = "cancelled"
        self.active = False
        self.write_date = datetime.datetime(2026, 10, 8, 1)
        for path, value in self.f.drift:
            target = self.f
            parts = path.split(".")
            for part in parts[:-1]:
                target = getattr(target, part)
            if isinstance(value, str) and value.startswith("row:"):
                value = getattr(self.f, value[4:])
            setattr(target, parts[-1], value)
    def write(self, values):
        if self.f.receipt_failure:
            raise UserError("SIMULATED_RECEIPT_WRITE_FAILURE")
        self.__dict__.update(copy.deepcopy(values))
        self.write_date = datetime.datetime(2026, 10, 8, 2)

class Fixture:
    def __init__(self):
        self.calls = 0
        self.locks = []
        self.admin = True
        self.denied = None
        self.contended = None
        self.receipt_failure = False
        self.drift = []
        self.method_context = None
        self.zero = Row(self, id=False)
        at = datetime.datetime(2026, 10, 8)
        self.company = Row(self, id=1)
        self.foreign = Row(self, id=999)
        self.website = Row(self, id=1, company_id=self.company, write_date=at)
        self.customer = Row(self, id=101, company_id=self.zero, write_date=at)
        self.assignment = Row(self, id=201, company_id=self.company, write_date=at)
        self.offering = Row(self, id=301, website_id=self.website, schedule_based_on="users",
            staff_user_ids=Rows([self.assignment]), resource_ids=Rows([]),
            min_cancellation_hours=2.0, write_date=at, active=True)
        self.event = Row(self, id=401, appointment_type_id=self.offering,
            appointment_booker_id=self.customer, x_tngo_booking_test=True,
            x_tngo_booking_cancellation=False, active=True, appointment_status="booked",
            start=datetime.datetime(2027, 10, 9, 12), stop=datetime.datetime(2027, 10, 9, 13),
            write_date=at, partner_ids=Rows([self.customer]), user_id=self.assignment, duration=1.0)
        self.line = Row(self, id=501, calendar_event_id=self.event, appointment_type_id=self.offering,
            appointment_user_id=self.assignment, appointment_resource_id=self.zero, capacity_reserved=1)
        self.event.booking_line_ids = Rows([self.line])
        self.request = dict(schemaVersion=1, organizationId="org_tngo", companyId=1, websiteId=1, mode="test",
            operationKey="tngo:booking:operation:"+"a"*64, kind="cancel", accountUserId="clerk:user_example",
            accountScope="b"*64, requestId="cancel_request_0001",
            mapping=dict(schemaVersion=1, organizationId="org_tngo", companyId=1, websiteId=1,
                appointmentTypeId=301, customerPartnerId=101, customerAccountUserId="clerk:user_example",
                instructorChannelId="instructor_example", scheduleBasedOn="users", assignmentId=201, mappingRevision=1),
            startsAt="2027-10-09T12:00:00.000Z", endsAt="2027-10-09T13:00:00.000Z", capacity=1,
            bookingId="instructor_"+"c"*64, nativeEventId=401, nativeSourceSha256="d"*64,
            nativeRevision="2026-10-08T00:00:00.000Z", availabilitySourceSha256=None)
    def payload(self):
        request = copy.deepcopy(self.request)
        return dict(request=request, requestSha256=hashlib.sha256(json.dumps(request, separators=(",", ":")).encode()).hexdigest())

class Environment:
    def __init__(self, f, payload, context):
        self.context = dict(allowed_company_ids=[1], website_id=1, active_model="calendar.event",
            active_id=401, active_ids=[401], tngo_booking=payload)
        self.context.update(context or {})
        self.f = f
    def __getitem__(self, model):
        rows = {"appointment.type": self.f.offering, "res.partner": self.f.customer,
            "res.users": self.f.assignment, "appointment.resource": self.f.assignment, "website": self.f.website}
        row = rows[model]
        return type("Model", (), {"browse": lambda _, identifier: row if row.id == identifier else self.f.zero})()

def execute(f, payload=None, context=None):
    before = copy.deepcopy(f)
    env = Environment(f, payload or f.payload(), context)
    scope = dict(env=env, user=type("User", (), {"has_group": lambda _, group: f.admin and group == "base.group_system"})(),
        record=f.event, records=Rows([f.event]), UserError=UserError, datetime=datetime)
    try:
        exec(compile(ACTION, "online-cancel_booking.xml", "exec"), scope)
        return scope["action"]
    except Exception:
        calls = f.calls
        f.__dict__.clear()
        f.__dict__.update(before.__dict__)
        for value in f.__dict__.values():
            if isinstance(value, Row):
                value.f = f
        f.calls = calls
        raise

class OnlineBookingActionTests(unittest.TestCase):
    def test_packaging_is_restricted_data_only_and_has_no_new_memberships(self):
        self.assertEqual({p.name for p in MODULE.rglob("*.py")}, {"__init__.py", "__manifest__.py"})
        self.assertEqual((MODULE / "__init__.py").read_text(), "")
        manifest = ast.literal_eval((MODULE / "__manifest__.py").read_text())
        self.assertEqual(manifest["depends"], ["appointment", "website"])
        records = ET.parse(MODULE / "models/event_fields.xml").findall(".//record")
        self.assertEqual(len(records), 4)
        for record in records:
            self.assertEqual(record.attrib["model"], "ir.model.fields")
            self.assertIn("base.group_system", record.find("./field[@name='groups']").attrib["eval"])
        tree = ast.parse(ACTION)
        self.assertFalse(any(isinstance(node, (ast.Import, ast.ImportFrom)) for node in ast.walk(tree)))
        self.assertFalse(any(isinstance(node, ast.Attribute) and node.attr in {"sudo", "execute", "commit"} for node in ast.walk(tree)))
    def test_exact_cancel_and_replay_only_call_native_method_once(self):
        f = Fixture()
        result = execute(f)
        self.assertEqual(result["status"], "cancelled")
        self.assertEqual(f.event.appointment_status, "cancelled")
        self.assertEqual(f.calls, 1)
        self.assertEqual(execute(f), result)
        self.assertEqual(f.calls, 1)
        self.assertTrue(f.method_context["calendar_no_mail"])
        self.assertEqual(f.locks[:6], [401, 301, 101, 201, 1, 501])
    def test_already_cancelled_owned_event_records_without_second_effect(self):
        f = Fixture()
        f.event.appointment_status = "cancelled"
        self.assertEqual(execute(f)["status"], "cancelled")
        self.assertEqual(f.calls, 0)
    def test_replayed_action_never_recancels_reactivated_or_retargeted_event(self):
        for change in ["reactivated", "retargeted", "receipt", "other_operation"]:
            with self.subTest(change=change):
                f = Fixture()
                execute(f)
                if change == "reactivated": f.event.appointment_status = "booked"
                elif change == "retargeted": f.event.appointment_booker_id = f.foreign
                elif change == "receipt": f.event.x_tngo_booking_cancellation["result"]["nativeEventId"] = 999
                else: f.request["operationKey"] = "tngo:booking:operation:"+"f"*64
                with self.assertRaises(UserError): execute(f)
                self.assertEqual(f.calls, 1)
    def test_same_event_scope_and_existing_native_cancellation_policy(self):
        changes = [
            ("event.appointment_booker_id", "row:foreign"), ("event.appointment_type_id", "row:foreign"),
            ("event.x_tngo_booking_test", False), ("website.company_id", "row:foreign"),
            ("assignment.company_id", "row:foreign"), ("customer.company_id", "row:foreign"),
            ("offering.schedule_based_on", "resources"), ("line.capacity_reserved", 2),
            ("line.appointment_resource_id", "row:foreign"), ("event.appointment_status", "attended"),
            ("event.write_date", datetime.datetime(2026, 10, 8, 0, 1)),
            ("offering.min_cancellation_hours", -1), ("offering.min_cancellation_hours", 87601),
        ]
        for path, value in changes:
            with self.subTest(path=path):
                f = Fixture()
                obj, field = path.split(".")
                setattr(getattr(f, obj), field, getattr(f, value[4:]) if isinstance(value, str) and value.startswith("row:") else value)
                with self.assertRaises(UserError): execute(f)
                self.assertFalse(f.event.x_tngo_booking_cancellation)
                self.assertEqual(f.calls, 0)
        f = Fixture()
        f.event.start = datetime.datetime.now() + datetime.timedelta(minutes=30)
        f.event.stop = f.event.start + datetime.timedelta(hours=1)
        f.request["startsAt"] = f.event.start.isoformat(timespec="milliseconds")+"Z"
        f.request["endsAt"] = f.event.stop.isoformat(timespec="milliseconds")+"Z"
        with self.assertRaisesRegex(UserError, "WINDOW_CLOSED"): execute(f)
    def test_full_post_method_scope_drift_rolls_back_without_receipt(self):
        changes = [
            ("event.appointment_booker_id", "row:foreign"), ("event.appointment_type_id", "row:foreign"),
            ("event.x_tngo_booking_test", False), ("website.company_id", "row:foreign"),
            ("assignment.company_id", "row:foreign"), ("customer.company_id", "row:foreign"),
            ("line.capacity_reserved", 2), ("event.appointment_status", "booked"),
            ("event.user_id", "row:foreign"), ("event.duration", 5),
            ("offering.min_cancellation_hours", 3.0), ("offering.write_date", datetime.datetime(2026, 10, 8, 1)),
        ]
        for change in changes:
            with self.subTest(change=change):
                f = Fixture()
                f.drift = [change]
                with self.assertRaisesRegex(UserError, "SCOPE_CHANGED"): execute(f)
                self.assertFalse(f.event.x_tngo_booking_cancellation)
                self.assertEqual(f.event.appointment_status, "booked")
    def test_receipt_write_failure_rolls_back_native_cancellation(self):
        f = Fixture()
        f.receipt_failure = True
        with self.assertRaisesRegex(UserError, "RECEIPT_WRITE_FAILURE"): execute(f)
        self.assertEqual(f.event.appointment_status, "booked")
        self.assertFalse(f.event.x_tngo_booking_cancellation)
    def test_access_and_lock_failures_never_mutate(self):
        for change in ["admin", "event_access", "type_lock", "foreign_context"]:
            with self.subTest(change=change):
                f = Fixture()
                context = {}
                if change == "admin": f.admin = False
                elif change == "event_access": f.denied = 401
                elif change == "type_lock": f.contended = 301
                else: context = {"allowed_company_ids": [3]}
                with self.assertRaises(UserError): execute(f, context=context)
                self.assertEqual(f.calls, 0)
    def test_multi_assignment_cancellation_is_not_inferred_from_one_matching_line(self):
        f = Fixture()
        f.event.booking_line_ids.append(f.line)
        with self.assertRaisesRegex(UserError, "SCOPE_CHANGED"): execute(f)
        self.assertEqual(f.calls, 0)
    def test_request_schema_boolean_ids_bad_dates_extra_keys_reject(self):
        for key, value in [("nativeEventId", True), ("startsAt", "2027-02-30T12:00:00.000Z"),
            ("companyId", True), ("operationKey", "other"), ("unexpected", True), ("capacity", 0)]:
            with self.subTest(key=key):
                f = Fixture()
                f.request[key] = value
                with self.assertRaises(UserError): execute(f)
                self.assertEqual(f.calls, 0)

if __name__ == "__main__":
    unittest.main(verbosity=2)
