"""Disposable native Odoo20 fixture; no tenant/provider credentials or live records."""
import base64
import copy
import hashlib
import io
import json
import zipfile
from pathlib import Path
from odoo import Command
from odoo.exceptions import UserError

assert env.cr.dbname == "tngo_creator_online20_acceptance"
assert env.uid == 1
MODULE = Path("/tngo-source/tngo_creator_billing_online")
archive = io.BytesIO()
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
    for path in sorted(MODULE.rglob("*")):
        if path.is_file() and path.suffix in (".py", ".xml"):
            bundle.write(path, "tngo_creator_billing_online/" + str(path.relative_to(MODULE)))
importer = env["base.import.module"].create({"module_file": base64.b64encode(archive.getvalue()).decode(), "force": True, "with_demo": False})
import_result = importer.import_module()
env.cr.commit()
env.invalidate_all()
env = env(context=dict(env.context, allowed_company_ids=[1], website_id=1, mail_create_nosubscribe=True, mail_create_nolog=True, tracking_disable=True))
company = env["res.company"].browse(1)
website = env["website"].browse(1)
website.company_id = company
usd = env.ref("base.USD")
usd.active = True
company.currency_id = usd
company.country_id = env.ref("base.us")
company.account_fiscal_country_id = env.ref("base.us")
income = env["account.account"].search([("code", "=", "TNGO4000"), ("company_ids", "in", [1])], limit=1) or env["account.account"].create({"name": "Synthetic Creator Income", "code": "TNGO4000", "account_type": "income", "company_ids": [Command.set([1])]})
receivable = env["account.account"].search([("code", "=", "TNGO1100"), ("company_ids", "in", [1])], limit=1) or env["account.account"].create({"name": "Synthetic Creator Receivable", "code": "TNGO1100", "account_type": "asset_receivable", "reconcile": True, "company_ids": [Command.set([1])]})
journal = env["account.journal"].search([("code", "=", "TGCR"), ("company_id", "=", 1)], limit=1) or env["account.journal"].create({"name": "Synthetic Creator Sales", "code": "TGCR", "type": "sale", "company_id": 1, "currency_id": usd.id, "default_account_id": income.id})
product = env["product.product"].create({"name": "Synthetic Creator monthly", "type": "service", "sale_ok": True, "company_id": 1, "list_price": 100, "taxes_id": [Command.clear()], "property_account_income_id": income.id})
config = {"schemaVersion": 1, "revision": 1, "enabled": True, "mode": "test", "companyId": 1, "websiteId": 1,
    "currencyId": usd.id, "productId": product.id, "journalId": journal.id, "incomeAccountId": income.id,
    "receivableAccountId": receivable.id, "taxIds": []}
company.x_tngo_creator_test_config = config
action_record = env.ref("tngo_creator_billing_online.post_test_creator_invoice")
assert action_record.model_id.model == "res.company" and action_record.group_ids == env.ref("base.group_system")
assert not action_record.binding_model_id and not action_record.website_published
for model, name in [("res.company", "x_tngo_creator_test_config"), ("res.company", "x_tngo_creator_lock_revision"), ("res.partner", "x_tngo_creator_account"), ("account.move", "x_tngo_creator_invoice_id"), ("account.move", "x_tngo_creator_posting_receipt")]:
    field = env["ir.model.fields"].search([("model", "=", model), ("name", "=", name)])
    assert field.state == "manual" and field.groups == env.ref("base.group_system") and not field.copied
env.flush_all()

def digest(value):
    return hashlib.sha256(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()

def request(suffix="A"):
    source = {"schemaVersion": 1, "organizationId": "org_tngo", "companyId": 1, "websiteId": 1, "mode": "test",
        "currency": "USD", "invoiceId": "in_creatorNative" + suffix, "subscriptionId": "creator_subscription_" + suffix,
        "accountUserId": "clerk:user_creatorNative" + suffix, "sourceVersion": 1, "providerSha256": "a" * 64,
        "periodStart": 1790812800, "periodEnd": 1793491200, "totalMinor": 10000, "paidMinor": 10000,
        "refundedMinor": 0, "disputed": False, "status": "paid"}
    source["sourceSha256"] = digest(source)
    value = {"schemaVersion": 1, "source": source, "customer": {"name": "Synthetic Creator " + suffix,
        "email": "creator-" + suffix.lower() + "@example.invalid", "expectedPartnerId": None},
        "config": copy.deepcopy(config), "reference": "tngo:creator:test:" + hashlib.sha256(source["invoiceId"].encode()).hexdigest()}
    value["requestSha256"] = digest(value)
    return value

def invoke(data, actor=None):
    target = action_record.with_user(actor) if actor else action_record
    return target.with_context(active_model="res.company", active_id=1, active_ids=[1], tngo_creator_invoice=data).run()

def native_invoice(data):
    return env["account.move"].search([("company_id", "=", 1), ("x_tngo_creator_invoice_id", "=", data["source"]["invoiceId"])])
