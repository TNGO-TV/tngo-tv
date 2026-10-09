"""Source-only ORM doubles: never a claim about event 3 or native cancellation."""
import datetime
import hashlib
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from odoo_online_booking_action_test import Fixture, Environment, Row, Rows, UserError

MODULE = Path("integrations/odoo/online/tngo_booking_operations_private_copy")
SNAPSHOT = ET.parse(MODULE / "actions/read_event.xml").find(".//field[@name='code']").text.strip()
CANCEL = ET.parse(MODULE / "actions/cancel_booking.xml").find(".//field[@name='code']").text.strip()

class SingletonRows(Rows):
    def __getattr__(self, name):
        if len(self) == 1:
            return getattr(self[0], name)
        raise AttributeError(name)
    def __eq__(self, other):
        return list.__eq__(self, [other] if isinstance(other, Row) else other)
    def __ne__(self, other):
        return not self == other

class PrivateEnvironment(Environment):
    def __getitem__(self, model):
        if model == "ir.config_parameter":
            return type("Config", (), {"get_param": lambda _, key: self.f.uuid})()
        return super().__getitem__(model)

def fixture():
    f = Fixture()
    f.uuid = "aff2f581-1fb0-4b2d-b93a-286a0c4386bd"
    f.customer.id = 61
    f.assignment.id = 1
    f.assignment.capacity = 1
    f.assignment.shareable = False
    f.offering.id = 1
    f.offering.schedule_based_on = "resources"
    f.offering.resource_ids = SingletonRows([f.assignment])
    f.offering.staff_user_ids = Rows([])
    f.offering.website_published = False
    f.offering.has_payment_step = False
    f.offering.manage_capacity = False
    f.offering.max_bookings = 1
    f.event.id = 3
    f.event.user_id = f.zero
    f.line.appointment_resource_id = f.assignment
    f.line.appointment_user_id = f.zero
    f.event.booking_line_ids = SingletonRows([f.line])
    f.event.write_date = datetime.datetime(2026, 10, 9, 1, 46, 37, 123456)
    f.request["mapping"].update(appointmentTypeId=1, customerPartnerId=61, assignmentId=1, scheduleBasedOn="resources")
    f.request["nativeEventId"] = 3
    def read(fields):
        values = dict(id=3, active=True, appointment_type_id=[1,"Type"], appointment_booker_id=[61,"Customer"],
            appointment_status=f.event.appointment_status, start=f.event.start, stop=f.event.stop,
            booking_line_ids=[f.line.id], write_date=f.event.write_date.strftime("%Y-%m-%d %H:%M:%S"))
        return [{key: values[key] for key in fields}]
    f.event.read = read
    return f

def execute(f, code=SNAPSHOT):
    env = PrivateEnvironment(f, f.payload(), dict(active_id=3, active_ids=[3], tngo_booking_event_snapshot=True))
    scope = dict(env=env, user=type("User", (), {"has_group":lambda _, group:f.admin})(), record=f.event,
        records=Rows([f.event]), UserError=UserError, datetime=datetime)
    exec(compile(code, "private-booking-action.xml", "exec"), scope)
    return scope["action"]

class PrivateRevisionTests(unittest.TestCase):
    def test_snapshot_preserves_native_microseconds_and_does_not_mutate(self):
        for microseconds in [0, 1, 999, 123456, 999999]:
            f = fixture()
            f.event.write_date = f.event.write_date.replace(microsecond=microseconds)
            expected = f.event.write_date
            result = execute(f)
            self.assertEqual(result["event"]["write_date"], expected.strftime("%Y-%m-%d %H:%M:%S.%f"))
            self.assertEqual(f.event.write_date, expected)
            self.assertEqual(f.calls, 0)
            self.assertEqual(f.locks, [])
            self.assertFalse(f.event.x_tngo_booking_cancellation)

    def test_actual_unchanged_cancel_guard_accepts_precise_contract_and_rejects_loss_or_concurrent_change(self):
        f = fixture()
        precise = execute(f)["event"]["write_date"]
        # The existing shared Date/request contract uses milliseconds, exactly as
        # the unchanged native revision() guard already does. No new rounding.
        f.request["nativeRevision"] = precise[:19].replace(" ", "T") + "." + precise[20:23] + "Z"
        self.assertEqual(execute(f, CANCEL)["status"], "cancelled")
        self.assertEqual(f.calls, 1)
        for revision in ["2026-10-09T01:46:37.000Z", "2026-10-09T01:46:37.122Z"]:
            f = fixture()
            f.request["nativeRevision"] = revision
            with self.assertRaisesRegex(UserError, "NATIVE_BOOKING_SOURCE_CHANGED"):
                execute(f, CANCEL)
            self.assertEqual(f.calls, 0)
            self.assertFalse(f.event.x_tngo_booking_cancellation)
        f = fixture()
        f.request["nativeRevision"] = "2026-10-09T01:46:37.123Z"
        f.event.write_date += datetime.timedelta(milliseconds=1)
        with self.assertRaisesRegex(UserError, "NATIVE_BOOKING_SOURCE_CHANGED"):
            execute(f, CANCEL)
        self.assertEqual(f.calls, 0)

    def test_read_and_cancel_keep_whole_event_ownership_and_access_checks(self):
        for change in ["foreign_customer", "extra_line", "foreign_resource", "not_test", "wrong_copy", "denied"]:
            for code in [SNAPSHOT, CANCEL]:
                f = fixture()
                f.request["nativeRevision"] = "2026-10-09T01:46:37.123Z"
                if change == "foreign_customer": f.event.appointment_booker_id = f.foreign
                elif change == "extra_line": f.event.booking_line_ids.append(f.line)
                elif change == "foreign_resource": f.line.appointment_resource_id = f.foreign
                elif change == "not_test": f.event.x_tngo_booking_test = False
                elif change == "wrong_copy": f.uuid = "other"
                else: f.denied = 3
                with self.subTest(change=change, action=code == CANCEL), self.assertRaises(UserError):
                    execute(f, code)
                self.assertEqual(f.calls, 0)

    def test_existing_mutation_action_hashes_are_unchanged(self):
        expected = {"cancel_booking.xml":"6608bc8a0b3d5609d53e421acf67dc93f74d77804018362a3809d9fbd7b11b2e",
            "reserve_booking.xml":"83ed544346f637cede199e6fee2d12a6374b568254a58b05b08e930c04eadfbc"}
        for name, digest in expected.items():
            code = ET.parse(MODULE / "actions" / name).find(".//field[@name='code']").text.strip()
            self.assertEqual(hashlib.sha256(code.encode()).hexdigest(), digest)

if __name__ == "__main__":
    unittest.main()
