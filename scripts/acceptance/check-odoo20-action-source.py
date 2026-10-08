"""Offline source validator; never imports or executes a tenant server action.
Supply the saved, hash-checked official Odoo20 safe_eval/evaluation.py source.
This validates the real upstream opcode/name rules only, not Online runtime policy.
"""
import argparse
import ast
import dis
import hashlib
import json
import opcode
import platform
import types
import xml.etree.ElementTree as ET
from pathlib import Path

EXPECTED_SHA = "5e07c2f9d3446365083ecb9aef2bda9f40e4bfcedfcfbfb972d10ae255b6c6bb"
parser = argparse.ArgumentParser()
parser.add_argument("--evaluation-source", required=True)
parser.add_argument("--action-xml", default="integrations/odoo/online/tngo_merchandise_delivery_online/actions/confirm_delivery.xml")
args = parser.parse_args()
source_path = Path(args.evaluation_source)
raw = source_path.read_bytes()
if hashlib.sha256(raw).hexdigest() != EXPECTED_SHA:
    raise SystemExit("Official validator source hash differs; review source before using it.")
tree = ast.parse(raw)
names = {"_UNSAFE_ATTRIBUTES", "to_opcodes", "_BLACKLIST", "_CONST_OPCODES", "_operations",
    "_EXPR_OPCODES", "_SAFE_OPCODES", "assert_no_dunder_name", "assert_valid_codeobj"}
nodes = []
for node in tree.body:
    defined = {node.name} if isinstance(node, ast.FunctionDef) else {target.id for target in node.targets if isinstance(target, ast.Name)} if isinstance(node, ast.Assign) else set()
    if defined & names:
        nodes.append(node)
        names -= defined
if names:
    raise SystemExit("Expected upstream validator definitions absent")
namespace = {"dis": dis, "opmap": opcode.opmap, "opname": opcode.opname, "CodeType": types.CodeType}
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source_path), "exec"), namespace)
root = Path(__file__).resolve().parents[2]
path = (root / args.action_xml).resolve()
if not path.is_relative_to(root) or path.suffix != ".xml":
    raise SystemExit("Action must be an XML source within this checkout")
action = ET.parse(path).find(".//field[@name='code']").text.strip()
namespace["assert_valid_codeobj"](namespace["_SAFE_OPCODES"], compile(action, str(path), "exec"), "TNGo Online action source")
for forbidden in ["import os", "record.company_id = 3", "record.__class__"]:
    try:
        namespace["assert_valid_codeobj"](namespace["_SAFE_OPCODES"], compile(forbidden, "negative", "exec"), "negative")
    except (NameError, ValueError):
        pass
    else:
        raise SystemExit("Negative control was not rejected")
print(json.dumps({"python": platform.python_version(), "upstreamValidatorSha256": EXPECTED_SHA,
    "actionXmlSha256": hashlib.sha256(path.read_bytes()).hexdigest(), "opcodeAndNameValidation": "passed",
    "negativeControlsRejected": 3, "onlineRuntimeAcceptance": False, "actionsExecuted": False}, indent=2))
