import sys, re
sys.path.insert(0, "collector")
import collect
URLS = [
 "https://interreg-euro-med.eu/en/calls/",
 "https://interreg-euro-med.eu/en/",
 "https://urbact.eu/get-involved",
 "https://urbact.eu/news/latest-updates-future-urbact-v-programme",
 "https://www.alda-europe.eu/wp-json/wp/v2/posts?search=THE:PLACE&per_page=5",
 "https://www.undp.org/tr/turkiye/calls-for-proposals",
 "https://www.undp.org/turkiye/calls-for-proposals",
 "https://www.undp.org/tr/turkiye/ihaleler",
 "https://www.alda-europe.eu/",
 "https://eurocities.eu/latest/",
 "https://www.c40.org/news/",
 "https://uclg.org/en/resources/opportunities",
 "https://www.covenantofmayors.eu/news-and-events/news.html",
 "https://cbc.ab.gov.tr/en/",
]
for u in URLS:
    try:
        b = collect.http(u, accept="text/html,application/json").decode("utf-8", "ignore")
        t = collect.html_text(b)
        print("OK ", u, len(b), "|", t[:300].replace("\n"," "))
        print("   links:", [a for a,_ in collect.page_links(b, r"call|opportunit|fund|grant|cagri|hibe")][:12])
    except Exception as e:
        print("ERR", u, str(e)[:120])
