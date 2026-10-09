"""New UUID profile behavioral checks, entirely local ORM doubles."""
import copy
import datetime
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
import odoo_online_booking_reservation_test as reserve
from odoo_private_booking_revision_test import fixture, PrivateEnvironment, Rows, UserError

MODULE = Path("integrations/odoo/online/tngo_booking_operations_copy_20261009")
NAME = MODULE.name
CODE = {name: ET.parse(MODULE / "actions" / (name + ".xml")).find(".//field[@name='code']").text.strip()
    for name in ["cancel_booking", "read_event", "read_slots", "reserve_booking"]}

class FreshEnvironment(PrivateEnvironment):
    def ref(self, xmlid):
        return {NAME+".fixture_type": self.f.offering, NAME+".fixture_resource": self.f.assignment,
            NAME+".fixture_customer": self.f.customer}[xmlid]

def fresh():
    f = fixture()
    f.uuid = "7b5caf59-f1b2-4360-ad45-d40e02741794"
    f.offering.id, f.assignment.id, f.customer.id = 77, 78, 79
    f.request["mapping"].update(appointmentTypeId=77, assignmentId=78, customerPartnerId=79)
    f.request["nativeRevision"] = "2026-10-09T01:46:37.123Z"
    f.offering.appointment_tz = "America/Los_Angeles"
    f.offering.question_ids = []
    f.offering.appointment_duration = 1
    f.assignment.active = f.customer.active = True
    return f

def execute(f, name):
    is_slots = name == "read_slots"
    record = f.offering if is_slots else f.event
    env = FreshEnvironment(f, f.payload(), dict(active_model="appointment.type" if is_slots else "calendar.event",
        active_id=record.id, active_ids=[record.id], tngo_booking_event_snapshot=True,
        tngo_booking_availability=dict(startUtc="2026-10-12 00:00:00", endUtc="2026-10-13 00:00:00")))
    scope = dict(env=env, user=type("User", (), {"has_group":lambda _, group: f.admin})(), record=record,
        records=Rows([record]), UserError=UserError, datetime=datetime)
    exec(compile(CODE[name], name+".xml", "exec"), scope)
    return scope["action"]

class FreshProfileTests(unittest.TestCase):
    def test_la_slot_normalizes_to_exact_utc_without_rebinding_fixture_timezone(self):
        f = fresh()
        la = datetime.timezone(datetime.timedelta(hours=-7))
        f.offering.calendar_get_available_slots = lambda start,end:[dict(start=datetime.datetime(2026,10,12,10,tzinfo=la),end=datetime.datetime(2026,10,12,11,tzinfo=la),allday=False)]
        result = execute(f, "read_slots")
        self.assertEqual(result["slots"], [dict(startsAt="2026-10-12T17:00:00.000Z",endsAt="2026-10-12T18:00:00.000Z",capacity=1)])
        self.assertEqual((result["typeId"],result["assignmentId"]),(77,78))
        self.assertEqual(f.offering.appointment_tz,"America/Los_Angeles")

    def test_new_xmlid_owned_fixture_uses_precise_revision_and_strict_cancel_guard(self):
        f = fresh()
        self.assertEqual(execute(f,"read_event")["event"]["write_date"],"2026-10-09 01:46:37.123456")
        self.assertEqual(execute(f,"cancel_booking")["status"],"cancelled")
        for mutation in ["old_uuid","old_mapping","stale_revision","foreign_customer"]:
            f = fresh()
            if mutation == "old_uuid": f.uuid="aff2f581-1fb0-4b2d-b93a-286a0c4386bd"
            elif mutation == "old_mapping": f.request["mapping"].update(appointmentTypeId=1,assignmentId=1,customerPartnerId=61)
            elif mutation == "stale_revision": f.request["nativeRevision"]="2026-10-09T01:46:37.000Z"
            else: f.event.appointment_booker_id=f.foreign
            with self.subTest(mutation=mutation),self.assertRaises(UserError):execute(f,"cancel_booking")
            self.assertEqual(f.calls,0)


class ResourceEventModel(reserve.EventModel):
    def create(self, values):
        # The resource form explicitly supplies no organizer. The generic double
        # otherwise treats presence of user_id as a user booking.
        assert values["user_id"] is False
        return super().create({k:v for k,v in values.items() if k != "user_id"})

class FreshReserveEnvironment(reserve.Environment):
    def ref(self, xmlid):
        return {NAME+".fixture_type":self.f.offering,NAME+".fixture_resource":self.f.assignment,
            NAME+".fixture_customer":self.f.customer}[xmlid]
    def __getitem__(self, model):
        if model == "calendar.event":return ResourceEventModel(self.f)
        if model == "ir.config_parameter":
            return type("Config",(),{"get_param":lambda _,key:self.f.uuid})()
        return super().__getitem__(model)

def reservation_fixture():
    f=reserve.Fixture(resources=True)
    f.uuid="7b5caf59-f1b2-4360-ad45-d40e02741794"
    f.offering.id,f.assignment.id,f.customer.id=77,78,79
    f.offering.website_published=False
    f.offering.manage_capacity=False
    f.offering.max_bookings=f.assignment.capacity=1
    f.assignment.shareable=False
    f.request["mapping"].update(appointmentTypeId=77,assignmentId=78,customerPartnerId=79)
    return f

def execute_reserve(f, active_test):
    env=FreshReserveEnvironment(f,f.payload(),{"active_test":active_test})
    # Model the installed native behavior independently observed in
    # active-slot-comparison.json: inactive events obstruct slots when false.
    f.offering.calendar_get_available_slots=lambda start,end:(copy.deepcopy(f.slots)
        if env.context["active_test"] or not any(not e.active for e in f.events) else [])
    scope=dict(env=env,user=type("User",(),{"has_group":lambda _,group:f.admin})(),
        record=f.offering,records=reserve.Rows([f.offering]),UserError=reserve.UserError,datetime=datetime)
    exec(compile(CODE["reserve_booking"],"fresh-reserve.xml","exec"),scope)
    return scope["action"]

class FreshRebookingTests(unittest.TestCase):
    def test_cancelled_archived_occupancy_allows_new_operation_only_with_active_availability(self):
        for active_test in [False,True]:
            f=reservation_fixture();archived,_=f.occupy(active=False);archived.appointment_status="cancelled"
            if active_test:
                result=execute_reserve(f,True)
                self.assertEqual(result["status"],"booked");self.assertEqual(f.creates,1)
                self.assertFalse(archived.active);self.assertEqual(archived.appointment_status,"cancelled")
            else:
                with self.assertRaisesRegex(reserve.UserError,"SLOT_CHANGED"):execute_reserve(f,False)
                self.assertEqual(f.creates,0)

    def test_active_occupancy_still_blocks_and_archived_receipt_is_never_recreated(self):
        f=reservation_fixture();f.occupy()
        with self.assertRaisesRegex(reserve.UserError,"CAPACITY_CHANGED"):execute_reserve(f,True)
        self.assertEqual(f.creates,0)
        f=reservation_fixture();result=execute_reserve(f,True)
        self.assertEqual(execute_reserve(f,True),result);self.assertEqual(f.creates,1)
        f.events[0].active=False;f.events[0].appointment_status="cancelled"
        with self.assertRaisesRegex(reserve.UserError,"RESULT_CHANGED"):execute_reserve(f,True)
        self.assertEqual(f.creates,1)
        self.assertTrue(all(c["active_test"] is False for c in f.contexts))

if __name__ == "__main__":unittest.main()
