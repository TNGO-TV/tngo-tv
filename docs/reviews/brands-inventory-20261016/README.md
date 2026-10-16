# Strictly read-only Brands inventory
Only register .github/workflows/brands-inventory.yml after independentreview. NOrelease-mode toggle, arbitrarysource input, install, build, Wrangler, export, deploy, rollback, migration, settingswrite or productionmutation.
Manualworkflow pins checkout56132ded86aade3a98734fddc44b24284c34e1a0, persistcredentialsfalse, Node22 builtins only.
Knownaccountd7000a5708fdeb67be6e21ee40e9105e; explicitGET viafetchdefaultGET only: account,productionD1,Workerdeployments/settings/version/recentversions, upto12versiondetails. No otherHTTPmethod, spawn or importswithsideeffects.
Safeoutput: IDs, compatibility, bindingnames/types/DB-R2targets, SHA-shapedsourcehint, platformscriptresourceetag/hashifpresent, up to12recentversions. No rawsettings/annotationtext/code/secretorplaintextvalues emitted. No productiontokenusedinworkerworkspace.
Script rejectsarguments andaccountenvmismatch,validatespinnedaccount/D1. Optional EXPECTED_VERSION supported internally but workflowdoesnotsetit; no userinputs. It inventoriesactualcurrentversion evenifitdiffersfromhistoricalc55.
Standalone scriptderivedfrom testedpreflightGETpath; node--checkPASS. YAML/staticchecks requiredbelow. Readonlyaccount/scopedsafeinventory independentreview required. Productioncapableworkflowa604 isNOTforregistration and its mainregistrationwasautomaticallyrejected; this file removes thatcapability ratherthanalternatebypass.
Appfilesunchanged. Worker doesnotregister/dispatch. Commandregistersonlythisworkflowonmainafterreview thennativeActionsRunworkflow; mainunchangeduntilCommand.
