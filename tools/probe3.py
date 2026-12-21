import sys, re
sys.path.insert(0, "collector")
import collect
def show(u, n=1800, rx=None):
    try:
        b = collect.http(u, accept="text/html,application/json").decode("utf-8", "ignore")
    except Exception as e:
        print("ERR", u, str(e)[:100]); return
    print("OK ", u, len(b))
    if rx:
        print("  LINKS", [a for a in dict.fromkeys(re.findall(r'href="([^"]+)"', b)) if re.search(rx, a, re.I)][:25])
    print("  TEXT", collect.html_text(b)[:n])
show("https://www.alda-europe.eu/calls-for-proposals/", 2500, r"call|grant|proposal")
show("https://www.covenantofmayors.eu/en/calls", 2500, r"call")
show("https://interreg-euro-med.eu/en/", 200, r"call|project|open|apply|submit")
show("https://www.alda-europe.eu/wp-json/wp/v2/posts?search=THE:PLACE&per_page=3&_fields=date,link,title", 1200)
