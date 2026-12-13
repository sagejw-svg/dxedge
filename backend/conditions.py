"""One reading of "which band is open right now".

The home page used to answer that question four different ways:

- The one-hour card searched all 24 hours for the single best score and
  printed that hour. On a CM95 / SFI 110 run both the local and the JA
  paths peak at 00Z (the scan also keeps the earliest hour on a tie), so
  the card said "17m 00:00Z" and "15m 00:00Z" in the middle of the morning.
- The band list was solar flux and K only. At SFI 110 it marked 160m GOOD
  at 18Z, with a footnote almost nobody reads.
- The 24h chart averaged EU, JA, VK, SA and AF and left North America out,
  so the same morning's headline was "now: poor+" while 15m on the local
  path was actually good. Ordinary weak cells were painted red.
- DX spots are the cluster, not a fourth model. A spot on a band the model
  calls closed means the band is in use.

build_conditions is the reading the card, the list and the chart share.
Each cell is the best path among NA, EU, JA, VK, SA and AF at that hour.
The card's band is the best cell of the current hour, not the best hour
of the day. A band with a live spot is not left on "closed".
"""

from voacap_engine import predict_path

# Same order as the band list, top to bottom.
BAND_ORDER = ["160m", "80m", "40m", "30m", "20m", "17m", "15m", "12m", "10m", "6m"]

# NA is included on purpose. The old chart averaged the DX regions only,
# which hid a strong local path.
REGIONS = ["NA", "EU", "JA", "VK", "SA", "AF"]
DX_REGIONS = ["EU", "JA", "VK", "SA", "AF"]

# Ties go to the higher band. 6m is last so a zero-everywhere hour does
# not announce the magic band.
TIE_BREAK = ["10m", "12m", "15m", "17m", "20m", "30m", "40m", "80m", "160m", "6m"]

REGION_NAME = {
    "NA": "North America",
    "EU": "Europe",
    "JA": "Japan",
    "VK": "Australia",
    "SA": "South America",
    "AF": "Africa",
}

# Live spots lift a closed or poor band to this score, which is "fair".
# They do not invent an excellent opening.
SPOT_FLOOR = 0.35


def condition_for(score: float) -> str:
    """Shared cut points. The chart uses these same numbers."""
    if score >= 0.70:
        return "excellent"
    if score >= 0.55:
        return "good"
    if score >= 0.35:
        return "fair"
    if score >= 0.08:
        return "poor"
    return "closed"


def path_phrase(region: str | None) -> str:
    if region == "NA":
        return "on a North America path"
    name = REGION_NAME.get(region or "", "")
    if not name:
        return "on the best path"
    return f"toward {name}"


def _best(scores: dict) -> str:
    return max(TIE_BREAK, key=lambda band: (scores.get(band, 0.0), -TIE_BREAK.index(band)))


def _note(band: str, condition: str, region: str | None, evidence: str | None) -> str:
    if evidence == "spots":
        return "Spots on this band right now"
    if condition == "closed" and band == "6m":
        return "No F-layer path. Sporadic-E is not in this model"
    if condition == "closed":
        return "Closed this hour"
    if region == "NA":
        return "Best path across North America"
    name = REGION_NAME.get(region or "")
    if not name:
        return "Best path this hour"
    return f"Best path toward {name}"


def build_conditions(grid: str, sfi: float, kp: float, ssn: float,
                     hour: int, spot_bands=None, doy: int | None = None) -> dict:
    """Current-hour bands, the 24h grid, and the one-hour recommendation.

    hour is the UTC hour the whole payload describes. Pass it in so a test
    can pin the clock. spot_bands is the set of bands heard on the cluster.
    """
    hour = int(hour) % 24
    heard = {b for b in (spot_bands or ()) if b}
    sfi = float(sfi)
    kp = float(kp)
    ssn = float(ssn)

    preds = {
        region: predict_path(grid, region, sfi, kp, ssn, doy=doy)
        for region in REGIONS
    }

    def cell(h: int, band: str):
        best_score = -1.0
        best_region = REGIONS[0]
        for region in REGIONS:
            score = preds[region]["hours"][h]["bands"].get(band, 0.0)
            if score > best_score:
                best_score = score
                best_region = region
        return round(best_score, 2), best_region

    summary = []
    for h in range(24):
        bands = {}
        regions = {}
        for band in BAND_ORDER:
            score, region = cell(h, band)
            bands[band] = score
            regions[band] = region
        leader = _best(bands)
        summary.append({
            "utc": h,
            "score": bands[leader],
            "best_band": leader,
            "bands": bands,
            "regions": regions,
        })

    # Spots change the current hour only, then the headline is recomputed
    # from those same numbers so the list and the highlighted column match.
    now = summary[hour]
    band_rows = []
    for band in BAND_ORDER:
        score = now["bands"][band]
        region = now["regions"][band]
        evidence = None
        if band in heard:
            evidence = "spots"
            if score < SPOT_FLOOR:
                score = SPOT_FLOOR
                now["bands"][band] = score
        condition = condition_for(score)
        band_rows.append({
            "band": band,
            "score": score,
            "condition": condition,
            "region": region,
            "evidence": evidence,
            "note": _note(band, condition, region, evidence),
        })
    leader = _best(now["bands"])
    now["best_band"] = leader
    now["score"] = now["bands"][leader]

    by_band = {row["band"]: row for row in band_rows}

    def side(regions):
        scores = {}
        origins = {}
        for band in BAND_ORDER:
            best_score = -1.0
            best_region = regions[0]
            for region in regions:
                score = preds[region]["hours"][hour]["bands"].get(band, 0.0)
                if score > best_score:
                    best_score = score
                    best_region = region
            # Keep the spot floor, so a spotted band is not "closed" here either.
            score = round(best_score, 2)
            if band in heard and score < SPOT_FLOOR:
                score = SPOT_FLOOR
            scores[band] = score
            origins[band] = best_region
        band = _best(scores)
        score = scores[band]
        return {
            "band": band,
            "hour": hour,
            "score": score,
            "region": origins[band],
            "condition": condition_for(score),
        }

    local = side(["NA"])
    dx = side(DX_REGIONS)
    top = by_band[leader]
    recommendation = {
        "band": top["band"],
        "hour": hour,
        "score": top["score"],
        "region": top["region"],
        "condition": top["condition"],
        "evidence": top["evidence"],
        "sentence": _sentence(top),
        "next": _next_opening(summary, hour, top["band"]),
        "local": local,
        "dx": dx,
    }

    return {
        "grid": grid.upper(),
        "hour": hour,
        "sfi": round(sfi),
        "kp": round(kp, 1),
        "ssn": round(ssn),
        "storm": kp >= 5,
        "band_order": list(BAND_ORDER),
        "bands": band_rows,
        "summary": summary,
        "recommendation": recommendation,
    }


def _sentence(row: dict) -> str:
    band = row["band"]
    where = path_phrase(row["region"])
    if row["score"] < 0.08 and row["evidence"] != "spots":
        return "No band is open this hour."
    if row["evidence"] == "spots" and row["condition"] in ("fair", "poor"):
        return f"{band} is on the air right now ({row['condition']}), {where}."
    if row["condition"] == "poor":
        return f"Nothing strong this hour. {band} is the best of a weak set, {where}."
    return f"{band} is your best band this hour: {row['condition']}, {where}."


def _next_opening(summary: list, hour: int, now_band: str):
    """Soonest later hour whose leading band is a different, usable opening."""
    for ahead in range(1, 19):
        h = (hour + ahead) % 24
        row = summary[h]
        leader = row["best_band"]
        score = row["bands"][leader]
        if leader == now_band or score < 0.35:
            continue
        region = row["regions"][leader]
        return {
            "band": leader,
            "hour": h,
            "score": score,
            "region": region,
            "condition": condition_for(score),
            "sentence": f"Next: {leader} {path_phrase(region)} from {h:02d}Z.",
        }
    return None
