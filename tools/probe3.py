import sys, re, json
sys.path.insert(0, "collector")
import collect
def get(u):
    try: return collect.http(u, accept="text/html,application/json").decode("utf-8","ignore")
    except Exception as e: print("ERR", u, str(e)[:100]); return ""
b=get("https://www.alda-europe.eu/wp-json/wp/v2/call?per_page=3&_fields=date,link,title,content")
print("ALDA call API:", b[:1500])
t=collect.html_text(get("https://interreg-euro-med.eu/en/get-involved/"))
i=t.find("Calls for proposals"); print("EUROMED:", t[max(0,i-100):i+2500] if i>=0 else t[:1500])
b=get("https://www.covenantofmayors.eu/news-and-events/opportunities.html")
print("COM opp:", collect.html_text(b)[:1500])
print("COM links", [a for a in dict.fromkeys(re.findall(r'href="([^"]+)"', b)) if re.search(r"opportunit|call|funding",a,re.I)][:20])
