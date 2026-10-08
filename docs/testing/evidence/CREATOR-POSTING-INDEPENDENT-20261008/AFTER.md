# Independent corrected Creator posting scope result

Exact corrected revision: a176e5427b7a10a5b0c20500d8ac73fd1e6d3a18. Five reviewed source/fixture/test files match byte for byte.

The original native-scope-probe.mjs was rerun unchanged: journal and reversal substitutions now fail CREATOR_POSTING_NATIVE_CHANGED and no second native posting occurs. All36 service/transport regressions pass independently, including receivable/income leg identity and value substitutions. The action and transport now check the exact configured journal, absence of a reversal parent and conserved product/receivable legs.

The two independently reproduced findings are resolved. Actual Odoo20 action, PostgreSQL concurrency and JSON2 reruns are producer evidence preserved with the correction; this review did not repeat those native runtimes or claim live tenant deployment.
