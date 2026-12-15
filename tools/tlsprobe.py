import ssl, sys, os
sys.path.insert(0, "collector")
os.environ.pop("SUPABASE_URL", None)
import collect as c
print(sys.version.split()[0], ssl.OPENSSL_VERSION)
for u in ["https://www.cfcu.gov.tr/announcements"]:
    try:
        b = c.http(u, accept="text/html", tries=2)
        print("OK", len(b))
    except Exception as e:
        print("FAIL", type(e).__name__, e)
