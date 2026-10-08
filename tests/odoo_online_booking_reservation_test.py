"""Executes actual reservation XML with an isolated native ORM contract double.
No Enterprise Appointment method or native transaction execution is claimed.
"""
import copy
import datetime
import importlib.util
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cancellation_fixture", ROOT / "tests/odoo_online_booking_action_test.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
ACTION = ET.parse(base.MODULE / "actions/reserve_booking.xml").find(".//field[@name='code']").text.strip()
UserError = base.UserError

class Rows(base.Rows):
    def __getattr__(self, key):
        if len(self) == 1:
            return getattr(self[0], key)
        raise AttributeError(key)
    def __eq__(self, other):
        if isinstance(other, base.Row):
            return len(self) == 1 and self[0] is other
        return super().__eq__(other)
    def __ne__(self, other):
        return not self.__eq__(other)
    def mapped(self, name):
        rows = []
        for row in self:
            value = getattr(row, name)
            if value not in rows: rows.append(value)
        return Rows(rows)

def matches(row, domain):
    for path, operator, expected in domain:
        value = row
        for part in path.split("."):
            value = getattr(value, part)
        if isinstance(value, base.Row): value = value.id
        if isinstance(value, base.Rows): value = value.ids
        if isinstance(value, datetime.datetime) and isinstance(expected, str):
            expected = datetime.datetime.fromisoformat(expected)
        if operator == "=" and value != expected: return False
        if operator == "!=" and value == expected: return False
        if operator == "<" and not value < expected: return False
        if operator == ">" and not value > expected: return False
        if operator == "in" and not (any(v in expected for v in value) if isinstance(value, list) else value in expected): return False
    return True

class EventModel:
    def __init__(self, f):
        self.f = f
    def with_context(self, **context):
        self.f.contexts.append(context)
        return self
    def search(self, domain, limit=None, order=None):
        self.f.searches.append(("calendar.event", domain, limit, order))
        return Rows([row for row in self.f.events if matches(row, domain)][:limit])
    def create(self, values):
        f = self.f
        if f.before_create: f.before_create()
        f.creates += 1
        event = base.Row(f, id=600+f.creates, appointment_type_id=f.offering, appointment_booker_id=f.customer,
            start=datetime.datetime.fromisoformat(values["start"]), stop=datetime.datetime.fromisoformat(values["stop"]),
            duration=values["duration"], active=True, appointment_status="booked" if f.auto_confirm else "request",
            x_tngo_booking_test=values["x_tngo_booking_test"], x_tngo_booking_request_key=values["x_tngo_booking_request_key"],
            x_tngo_booking_reservation=False, x_tngo_booking_cancellation=False, show_as="busy",
            user_id=f.assignment if "user_id" in values else f.zero, write_date=datetime.datetime.now(),
            partner_ids=Rows([f.customer, f.assignment.partner_id] if "user_id" in values else [f.customer]))
        command = values["booking_line_ids"][0]
        line = base.Row(f,id=700+f.creates,calendar_event_id=event,appointment_type_id=f.offering,
            appointment_user_id=f.assignment if "appointment_user_id" in command[2] else f.zero,
            appointment_resource_id=f.assignment if "appointment_resource_id" in command[2] else f.zero,
            capacity_reserved=command[2]["capacity_reserved"])
        event.booking_line_ids = Rows([line])
        f.events.append(event); f.lines.append(line)
        for path,value in f.create_drift:
            target = {"event":event,"line":line,"offering":f.offering,"customer":f.customer,"website":f.website}[path.split(".")[0]]
            if isinstance(value,str) and value.startswith("row:"): value=getattr(f,value[4:])
            setattr(target,path.split(".")[1],value)
        return event

class LineModel:
    def __init__(self, f): self.f = f
    def search(self, domain, limit=None, order=None):
        self.f.searches.append(("appointment.booking.line", domain, limit, order))
        return Rows([row for row in self.f.lines if matches(row, domain)][:limit])

class Fixture(base.Fixture):
    def __init__(self, resources=False):
        super().__init__()
        self.events=[];self.lines=[];self.searches=[];self.contexts=[]
        self.creates=0;self.create_drift=[];self.auto_confirm=True;self.before_create=None
        self.assignment.partner_id=base.Row(self,id=202)
        self.assignment.active=True;self.customer.active=True
        self.assignment.capacity=3;self.assignment.shareable=True
        self.offering.website_published=True
        self.offering.name="Native reviewed fixture"
        self.offering.manage_capacity=resources
        self.offering.has_payment_step=False
        self.offering.question_ids=Rows([])
        self.offering.max_bookings=0
        self.offering.category="recurring"
        self.offering.appointment_duration=1.0
        self.offering.min_schedule_hours=1.0
        self.offering.max_schedule_days=60
        self.offering.staff_user_ids=Rows([] if resources else [self.assignment])
        self.offering.resource_ids=Rows([self.assignment] if resources else [])
        if resources:self.offering.schedule_based_on="resources"
        start=datetime.datetime.now().replace(hour=12,minute=0,second=0,microsecond=0)+datetime.timedelta(days=10)
        end=start+datetime.timedelta(hours=1)
        self.request.update(kind="reserve",startsAt=start.isoformat(timespec="milliseconds")+"Z",
            endsAt=end.isoformat(timespec="milliseconds")+"Z",bookingId=None,nativeEventId=None,
            nativeRevision=None,nativeSourceSha256=None,availabilitySourceSha256="d"*64)
        self.request["mapping"]["scheduleBasedOn"]=self.offering.schedule_based_on
        self.slots=[dict(start=start.isoformat(sep=" "),end=end.isoformat(sep=" "),allday=False)]
        self.offering.calendar_get_available_slots=lambda start_utc,end_utc:copy.deepcopy(self.slots)
    def occupy(self, capacity=1, start=None, stop=None, active=True):
        original=self.request
        begin=datetime.datetime.fromisoformat(original["startsAt"].removesuffix("Z"))
        finish=datetime.datetime.fromisoformat(original["endsAt"].removesuffix("Z"))
        event=base.Row(self,id=1000+len(self.events),active=active,appointment_status="booked",
            start=start or begin,stop=stop or finish,partner_ids=Rows([self.assignment.partner_id]),
            show_as="busy",x_tngo_booking_request_key=False)
        line=base.Row(self,id=2000+len(self.lines),calendar_event_id=event,
            appointment_user_id=self.assignment if self.offering.schedule_based_on=="users" else self.zero,
            appointment_resource_id=self.assignment if self.offering.schedule_based_on=="resources" else self.zero,
            capacity_reserved=capacity)
        self.events.append(event);self.lines.append(line)
        return event,line

class Environment(base.Environment):
    def __init__(self,f,payload,context=None):
        super().__init__(f,payload,context)
        self.context.update(active_model="appointment.type",active_id=f.offering.id,active_ids=[f.offering.id])
        self.context.update(context or {})
    def __getitem__(self, model):
        if model=="calendar.event":return EventModel(self.f)
        if model=="appointment.booking.line":return LineModel(self.f)
        return super().__getitem__(model)

def execute(f,payload=None,context=None):
    before=copy.deepcopy(f)
    env=Environment(f,payload or f.payload(),context)
    namespace=dict(env=env,user=type("User",(),{"has_group":lambda _,group:f.admin and group=="base.group_system"})(),
        record=f.offering,records=Rows([f.offering]),UserError=UserError,datetime=datetime)
    try:
        exec(compile(ACTION,"online-reserve_booking.xml","exec"),namespace)
        return namespace["action"]
    except Exception:
        f.__dict__.clear();f.__dict__.update(before.__dict__)
        seen=set()
        def repair(value):
            if id(value) in seen:return
            seen.add(id(value))
            if isinstance(value,base.Row):
                value.f=f
                for name,child in value.__dict__.items():
                    if name!="f":repair(child)
            elif isinstance(value,list):
                for child in value:repair(child)
        for value in f.__dict__.values():repair(value)
        # Restore the bound synthetic availability method after rollback.
        f.offering.calendar_get_available_slots=lambda start_utc,end_utc:copy.deepcopy(f.slots)
        raise

class ReservationTests(unittest.TestCase):
    def test_exact_user_reservation_native_status_and_idempotent_replay(self):
        f=Fixture()
        result=execute(f)
        self.assertEqual(result["status"],"booked")
        self.assertEqual(f.creates,1);self.assertEqual(len(f.events),1)
        self.assertEqual(execute(f),result);self.assertEqual(f.creates,1)
        self.assertTrue(f.contexts[0]["calendar_no_mail"])
        self.assertEqual(f.locks[:4],[1,301,201,101])
        pending=Fixture();pending.auto_confirm=False
        pending_result=execute(pending)
        self.assertEqual(pending_result["status"],"request")
        pending.events[0].appointment_status="booked"
        self.assertEqual(execute(pending),pending_result)
        self.assertEqual(pending.creates,1)
    def test_no_available_interval_or_all_day_never_creates(self):
        for slots in [[],[dict(start="2030-01-01 00:00:00",end="2030-01-01 01:00:00",allday=False)],
            [dict(start="bad",end="bad",allday=False)]]:
            f=Fixture();f.slots=slots
            with self.assertRaises(UserError):execute(f)
            self.assertEqual(f.creates,0)
        f=Fixture();f.slots[0]["allday"]=True
        with self.assertRaisesRegex(UserError,"SLOT_CHANGED"):execute(f)
    def test_existing_user_booking_or_busy_calendar_blocks_second_slot_claim(self):
        f=Fixture();f.occupy()
        with self.assertRaisesRegex(UserError,"CAPACITY_CHANGED"):execute(f)
        self.assertEqual(f.creates,0)
        f=Fixture();event,_=f.occupy();f.lines=[]
        with self.assertRaisesRegex(UserError,"CAPACITY_CHANGED"):execute(f)
        self.assertEqual(f.creates,0)
    def test_shareable_resource_uses_peak_overlap_not_sum_of_disjoint_bookings(self):
        f=Fixture(resources=True);f.assignment.capacity=2
        start=datetime.datetime.fromisoformat(f.request["startsAt"].removesuffix("Z"))
        middle=start+datetime.timedelta(minutes=30);end=start+datetime.timedelta(hours=1)
        f.occupy(capacity=1,start=start,stop=middle)
        f.occupy(capacity=1,start=middle,stop=end)
        self.assertEqual(execute(f)["status"],"booked")
        f=Fixture(resources=True);f.assignment.capacity=2;f.occupy(capacity=2)
        with self.assertRaisesRegex(UserError,"CAPACITY_CHANGED"):execute(f)
        self.assertEqual(f.creates,0)
    def test_nonshareable_and_incomplete_capacity_evidence_reject(self):
        f=Fixture(resources=True);f.assignment.shareable=False;f.occupy()
        with self.assertRaisesRegex(UserError,"CAPACITY_CHANGED"):execute(f)
        f=Fixture(resources=True)
        for _ in range(1001):f.occupy()
        with self.assertRaisesRegex(UserError,"CAPACITY_UNVERIFIED"):execute(f)
        self.assertEqual(f.creates,0)
    def test_native_policy_not_guessed_or_paid_without_native_form(self):
        for name,value in [("has_payment_step",True),("question_ids",Rows([base.Row(id=9)])),
            ("max_bookings",5),("appointment_duration",2),("min_schedule_hours",1000),("max_schedule_days",1)]:
            with self.subTest(name=name):
                f=Fixture();setattr(f.offering,name,value)
                with self.assertRaises(UserError):execute(f)
                self.assertEqual(f.creates,0)
        f=Fixture();f.offering.staff_user_ids.append(f.foreign)
        with self.assertRaisesRegex(UserError,"SCOPE_CHANGED"):execute(f)
    def test_post_create_scope_drift_and_receipt_failure_roll_back_entire_event(self):
        for change in [("event.appointment_booker_id","row:foreign"),("event.appointment_type_id","row:foreign"),
            ("event.x_tngo_booking_test",False),("line.capacity_reserved",5),
            ("website.company_id","row:foreign"),("customer.company_id","row:foreign"),
            ("event.appointment_status","cancelled"),("event.x_tngo_booking_request_key","other"),
            ("event.user_id","row:foreign"),("event.duration",2),("event.partner_ids",Rows([]))]:
            with self.subTest(change=change):
                f=Fixture();f.create_drift=[change]
                with self.assertRaises(UserError):execute(f)
                self.assertEqual(len(f.events),0);self.assertEqual(len(f.lines),0)
        f=Fixture();f.receipt_failure=True
        with self.assertRaisesRegex(UserError,"RECEIPT_WRITE_FAILURE"):execute(f)
        self.assertEqual(len(f.events),0)
    def test_receipt_and_customer_retargeting_cannot_replay(self):
        f=Fixture();execute(f)
        f.events[0].x_tngo_booking_reservation["requestSha256"]="f"*64
        with self.assertRaisesRegex(UserError,"RECEIPT_CONFLICT"):execute(f)
        self.assertEqual(f.creates,1)
        f=Fixture();execute(f);f.customer.company_id=f.foreign
        with self.assertRaisesRegex(UserError,"SCOPE_CHANGED"):execute(f)
    def test_competing_operation_contends_then_observes_consumed_capacity(self):
        f=Fixture()
        f.contended=1
        with self.assertRaisesRegex(UserError,"LOCK_CONTENDED"):execute(f)
        self.assertEqual(f.creates,0)
        f.contended=None
        original=execute(f)
        f.request["operationKey"]="tngo:booking:operation:"+"e"*64
        with self.assertRaisesRegex(UserError,"CAPACITY_CHANGED"):execute(f)
        self.assertEqual(f.creates,1)
        f.request["operationKey"]=original["operationKey"]
        self.assertEqual(execute(f),original)
    def test_bad_native_identity_or_context_never_creates(self):
        for name,value in [("companyId",True),("mode","live"),("nativeEventId",401),("capacity",0)]:
            f=Fixture();f.request[name]=value
            with self.assertRaises(UserError):execute(f)
            self.assertEqual(f.creates,0)
        f=Fixture()
        with self.assertRaises(UserError):execute(f,context={"active_ids":[301,302]})
        self.assertEqual(f.creates,0)

if __name__=="__main__":
    unittest.main(verbosity=2)
