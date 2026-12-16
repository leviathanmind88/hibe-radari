import sys, re
sys.path.insert(0, "collector")
import collect
b=collect.http("https://www.ua.gov.tr/anasayfa/icerikler/teklif-cagrilari-ve-rehberler/", accept="text/html").decode("utf-8","replace")
t=re.sub(r"<script.*?</script>|<style.*?</style>","",b,flags=re.S|re.I)
t=re.sub(r"</(tr|p|div|li|h\d)>","\n",t); t=re.sub(r"</t[dh]>"," | ",t); t=re.sub(r"<[^>]+>"," ",t)
import html; t=html.unescape(t); t=re.sub(r"[ \t]+"," ",t); t=re.sub(r"\n\s*\n+","\n",t)
i=t.find("Teklif Çağrısı")
print(len(t)); print(t[i:i+9000])
