#!/usr/bin/env python3
"""Validate The Daily Class lesson JSONs for schema completeness, depth, and HTTP 200 image links."""
import glob, json, os, sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STRICT_FROM = sys.argv[1] if len(sys.argv) > 1 else None  # e.g. --check-images

def count_words_blocks(lede, sections):
    parts = [lede or ""]
    for s in sections or []:
        if isinstance(s, dict):
            parts.append(s.get("h", ""))
            parts.extend(s.get("p", []))
        else:
            parts.append(str(s))
    return len(" ".join(parts).split())

def country_total_words(K):
    w = count_words_blocks(K.get("lede"), K.get("sections", K.get("body")))
    w += len(" ".join(K.get("surprises", [])).split())
    w += len(" ".join(K.get("niche", [])).split())
    w += len(" ".join(K.get("flagMeaning", [])).split())
    if K.get("food"):
        w += len(" ".join(str(v) for v in K["food"].values()).split())
    if K.get("languageBite"):
        for p in K["languageBite"].get("phrases", []):
            w += len((p.get("phrase", "") + " " + p.get("meaning", "")).split())
        if K["languageBite"].get("proverb"):
            w += len(" ".join(K["languageBite"]["proverb"].values()).split())
    return w

files = sorted(glob.glob(f"{ROOT}/lessons/*.json"))
urls = []
errors = []

for p in files:
    d = json.load(open(p))
    dt = d["date"]
    K, M = d["country"], d["main"]
    cw = country_total_words(K)
    mw = count_words_blocks(M.get("lede"), M.get("sections", M.get("body")))
    mw += sum(len((x.get("myth", "") + " " + x.get("reality", "")).split()) for x in M.get("myths", []))
    total = cw + mw + len((d["onthisday"].get("text", "") + " " + d["tryIt"].get("prompt", "")).split())
    c_photos = len(K.get("photos", [])) or (1 if K.get("photo") else 0)
    has_country_doc = any(m.get("kind") == "Country" for m in d.get("media", []))

    flag = "DEEP" if (cw >= 1000 and mw >= 1000 and K.get("niche") and K.get("languageBite") and K.get("food") and K.get("flagMeaning") and c_photos >= 3 and has_country_doc) else "LITE"
    print(f"Day {d['day']:2d} | {dt} | {K['cca2']} | [{flag}] C:{cw:4d}w M:{mw:4d}w Tot:{total:4d}w | Photos:{c_photos}+{len(d.get('gallery',[]))} | Docs:{'Y' if has_country_doc else 'N'} | Q:{len(d['quiz'])}")

    if len(d.get("quiz", [])) != 10:
        errors.append(f"{dt}: expected 10 quiz questions, got {len(d.get('quiz', []))}")
    for ph in (K.get("photos") or ([K["photo"]] if K.get("photo") else [])) + d.get("gallery", []):
        if ph.get("url"):
            urls.append((dt, ph["url"]))

if "--check-images" in sys.argv:
    import time
    def head(item):
        dt, u = item
        last_status = 0
        for attempt in range(2):
            try:
                req = urllib.request.Request(u, method="HEAD", headers={"User-Agent": "TheDailyClassValidator/1.0 (https://the-daily-class.duh5323.workers.dev)"})
                with urllib.request.urlopen(req, timeout=12) as r:
                    return (dt, u, r.status)
            except Exception:
                last_status = 0
                time.sleep(0.6)
        return (dt, u, last_status)
    with ThreadPoolExecutor(max_workers=6) as ex:
        bad = [r for r in ex.map(head, urls) if r[2] != 200]
    print(f"\nImage HTTP checks: {len(urls) - len(bad)}/{len(urls)} OK")
    for b in bad:
        print("  BAD:", b)
        errors.append(f"{b[0]}: bad image {b[1]} ({b[2]})")

if errors:
    print("\nERRORS:", errors)
    sys.exit(1)
print("\nAll checks passed.")
