"""Create isolated native-test users and a group via HTTP against a disposable development backend.
Requires E2E_ALLOW_SEED=true and E2E_BASE_URL. Never point at production.
Prints shell-compatible fixture values to pass to Maestro. No real user data.
"""
import os, uuid, httpx
from urllib.parse import urlparse

if os.getenv("E2E_ALLOW_SEED")!="true":
    raise SystemExit("Set E2E_ALLOW_SEED=true only for a disposable test environment")
base=os.environ["E2E_BASE_URL"].rstrip("/")
if urlparse(base).scheme not in {"http","https"}:raise SystemExit("Invalid test URL")
suffix=uuid.uuid4().hex[:10]
password="NativeTest-"+uuid.uuid4().hex
with httpx.Client(base_url=base,timeout=20) as client:
    def post(route,data,token=None):
        r=client.post("/api"+route,json=data,headers={"Authorization":"Bearer "+token} if token else {})
        r.raise_for_status();return r.json()
    alice="native-alice-"+suffix+"@example.test"
    bob="native-bob-"+suffix+"@example.test"
    a=post("/auth/signup",{"name":"Native Alice","email":alice,"password":password})
    b=post("/auth/signup",{"name":"Native Bob","email":bob,"password":password})
    if "token" not in a or "token" not in b:raise SystemExit("Use an isolated development backend without email delivery")
    group_name="Native Trip "+suffix
    group=post("/groups",{"name":group_name},a["token"])
    invite=post("/groups/"+group["group_id"]+"/invite-link",{},a["token"])
    for key,value in {"TEST_EMAIL":alice,"INVITEE_EMAIL":bob,"TEST_PASSWORD":password,"GROUP_NAME":group_name,"INVITE_CODE":invite["invite_code"],"EXPENSE_NAME":"Native Expense "+suffix,"EDITED_NAME":"Edited Native Expense "+suffix}.items():
        import shlex
        print("export "+key+"="+shlex.quote(value))
