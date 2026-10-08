"""Actual XML import, safe_eval, posting, scope and rollback acceptance."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))
from unittest.mock import patch
data = request()
result = invoke(data)
invoice = native_invoice(data)
assert len(invoice) == 1 and invoice.state == "posted" and invoice.amount_total == 100
assert invoice.amount_residual == 100 and invoice.payment_state == "not_paid"
assert result["nativeInvoiceId"] == invoice.id and result["posted"] is True
assert invoice.x_tngo_creator_posting_receipt == {"request": data, "result": result}
assert invoke(data) == result and len(native_invoice(data)) == 1
customer = invoice.partner_id
assert customer.company_id.id == 1 and customer.x_tngo_creator_account == data["source"]["accountUserId"]
assert customer.email == data["customer"]["email"]
assert invoice.website_id.id == 1 and invoice.currency_id.name == "USD"
assert len(invoice.invoice_line_ids) == 1 and not invoice.invoice_line_ids.tax_ids
cases = ["data_module_import", "actual_safe_eval", "native_customer_provision", "native_invoice_create",
    "native_invoice_post", "exact_replay", "not_falsely_paid", "single_tax_free_usd100_line"]
def reject(data, code, mutate=None, actor=None):
    before = env["account.move"].search_count([]), env["res.partner"].search_count([])
    try:
        with env.cr.savepoint():
            if mutate:
                mutate()
            invoke(data, actor)
            raise AssertionError("Expected rejection " + code)
    except Exception as error:
        assert code in str(error), (code, type(error).__name__, str(error).splitlines()[0])
    env.invalidate_all()
    assert (env["account.move"].search_count([]), env["res.partner"].search_count([])) == before

for key, value in [("companyId", 2), ("websiteId", 2), ("mode", "live"), ("currency", "ZAR"),
    ("totalMinor", 9999), ("paidMinor", 0), ("refundedMinor", 1), ("disputed", True),
    ("accountUserId", "foreign"), ("status", "open"), ("companyId", True)]:
    changed = request("Reject" + key)
    changed["source"][key] = value
    reject(changed, "CREATOR_NATIVE_SOURCE_INVALID")
    cases.append("source_" + key + "_" + str(value))
for key, value in [("enabled", False), ("revision", 2), ("productId", 99999), ("taxIds", [1])]:
    changed = request("Config" + key)
    changed["config"][key] = value
    reject(changed, "CREATOR_NATIVE_NOT_CONFIGURED")
    cases.append("config_" + key)
changed = copy.deepcopy(data)
changed["source"]["providerSha256"] = "b" * 64
reject(changed, "CREATOR_NATIVE_IDEMPOTENCY_CONFLICT")
cases.append("changed_request_rejected")
reject(request("RevokedProduct"), "CREATOR_NATIVE_CONFIG_CHANGED", lambda: product.write({"active": False}))
reject(request("RevokedIncome"), "CREATOR_NATIVE_CONFIG_CHANGED", lambda: income.write({"active": False}))
reject(request("WrongProductPrice"), "CREATOR_NATIVE_CONFIG_CHANGED", lambda: product.write({"property_account_income_id": receivable.id}))
cases.extend(["revoked_product", "revoked_income", "foreign_income_mapping"])
post = type(invoice).action_post
def failed_post(self):
    post(self)
    raise UserError("SYNTHETIC_POST_FAILURE")
with patch.object(type(invoice), "action_post", failed_post):
    reject(request("PostRollback"), "SYNTHETIC_POST_FAILURE")
cases.append("post_failure_rolls_back_customer_invoice_and_receipt")
write = type(invoice).write
def failed_receipt(self, values):
    result = write(self, values)
    if "x_tngo_creator_posting_receipt" in values:
        raise UserError("SYNTHETIC_RECEIPT_FAILURE")
    return result
with patch.object(type(invoice), "write", failed_receipt):
    reject(request("ReceiptRollback"), "SYNTHETIC_RECEIPT_FAILURE")
cases.append("receipt_failure_rolls_back_customer_invoice_and_posting")
def changed_post(self):
    result = post(self)
    self.invoice_line_ids.write({"price_unit": 99})
    return result
with patch.object(type(invoice), "action_post", changed_post):
    reject(request("ChangedPost"), "CREATOR_NATIVE_INVOICE_CHANGED")
cases.append("post_mutation_rolls_back")
# Exact account substitution cannot adopt an existing invoice or leak its receipt.
changed = copy.deepcopy(data)
changed["source"]["accountUserId"] = "clerk:user_foreignNative"
reject(changed, "CREATOR_NATIVE_INVOICE_CHANGED")
cases.append("foreign_account_rejected_with_new_customer_rollback")
# Existing matching email is never adopted as an account mapping.
foreign = env["res.partner"].create({"name": "Synthetic unrelated same email", "email": "creator-new@example.invalid", "company_id": 1})
new_data = request("New")
new_data["customer"]["email"] = foreign.email
new_result = invoke(new_data)
assert new_result["partnerId"] != foreign.id and not foreign.x_tngo_creator_account
cases.append("same_email_never_adopted")
# Use the actual non-superuser administrator for the supported action entrypoint.
admin_data = request("Admin")
admin_result = invoke(admin_data, env.ref("base.user_admin"))
assert admin_result["posted"] and native_invoice(admin_data).state == "posted"
cases.append("non_superuser_admin_native_execution")
denied_user = env["res.users"].create({"name": "Synthetic denied Creator user", "login": "creator-denied@example.invalid",
    "group_ids": [Command.set([env.ref("base.group_user").id])], "company_id": 1, "company_ids": [Command.set([1])]})
try:
    with env.cr.savepoint():
        invoke(request("Denied"), denied_user)
        raise AssertionError("Denied user executed native action")
except Exception as error:
    assert "Access" in type(error).__name__ or "Access" in str(error) or "not have enough rights" in str(error)
cases.append("native_group_denial")
print("TNGO_CREATOR_NATIVE20=" + json.dumps({"cases": cases, "count": len(cases), "import": import_result,
    "result": result, "paymentState": invoice.payment_state, "residualMinor": round(invoice.amount_residual * 100),
    "sourceSha256": hashlib.sha256(action_record.code.strip().encode()).hexdigest(),
    "scope": "Disposable Odoo20 database; synthetic records only; no tenant or provider credentials"}, sort_keys=True))
env.cr.rollback()
