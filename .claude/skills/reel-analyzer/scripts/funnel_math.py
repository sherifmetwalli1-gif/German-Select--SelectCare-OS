#!/usr/bin/env python3
"""Funnel math for a paid lead-gen plan (clinic: lead -> consultation -> procedure).

Usage:
  python3 funnel_math.py --budget 10000 --cpl 40 --lead-to-consult 0.25 --consult-to-surgery 0.30 \
      --margin 3000 [--target-surgeries 10] [--range 0.5]

  --budget              monthly paid budget (currency units)
  --cpl                 cost per lead (from the account; if unknown, a scenario value)
  --lead-to-consult     share of leads that attend a consultation (0-1)
  --consult-to-surgery  share of consultations that book the procedure (0-1)
  --margin              contribution margin per procedure, after direct costs (not price)
  --target-surgeries    optional goal; prints leads and budget needed
  --range               optional +/- share for a sensitivity table on CPL and conversion (e.g. 0.5 = +/-50%)

Prints CAC, break-even CPL, profit, and a sensitivity grid. Label output as a SCENARIO
whenever any input is an assumption, never as a forecast.
"""
import argparse


def run(budget, cpl, l2c, c2s, margin):
    leads = budget / cpl
    consults = leads * l2c
    surgeries = consults * c2s
    cac = budget / surgeries if surgeries else float("inf")
    breakeven_cpl = margin * l2c * c2s
    profit = surgeries * margin - budget
    return leads, consults, surgeries, cac, breakeven_cpl, profit


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--budget", type=float, required=True)
    ap.add_argument("--cpl", type=float, required=True)
    ap.add_argument("--lead-to-consult", type=float, required=True)
    ap.add_argument("--consult-to-surgery", type=float, required=True)
    ap.add_argument("--margin", type=float, required=True)
    ap.add_argument("--target-surgeries", type=float)
    ap.add_argument("--range", type=float, default=0.0)
    a = ap.parse_args()
    for name in ("lead_to_consult", "consult_to_surgery"):
        v = getattr(a, name)
        if not 0 < v <= 1:
            raise SystemExit(f"--{name.replace('_', '-')} must be between 0 and 1 (got {v})")

    leads, consults, surg, cac, be, profit = run(a.budget, a.cpl, a.lead_to_consult, a.consult_to_surgery, a.margin)
    lead_to_surg = a.lead_to_consult * a.consult_to_surgery
    print(f"Leads {leads:.0f} -> consultations {consults:.1f} -> procedures {surg:.1f}  (lead->procedure {lead_to_surg:.1%})")
    print(f"CAC per procedure {cac:,.0f} | margin {a.margin:,.0f} | {'PROFITABLE' if cac < a.margin else 'LOSS-MAKING'}")
    print(f"Break-even CPL {be:,.2f} (current {a.cpl:,.2f}; headroom {be - a.cpl:+,.2f})")
    print(f"Contribution after ad spend {profit:+,.0f}")
    if a.target_surgeries:
        need_leads = a.target_surgeries / lead_to_surg
        print(f"Target {a.target_surgeries:.0f} procedures needs {need_leads:.0f} leads = budget {need_leads * a.cpl:,.0f} at current CPL")
    if a.range:
        r = a.range
        steps = [1 - r, 1 - r / 2, 1, 1 + r / 2, 1 + r]
        print(f"\nSensitivity: contribution after spend (rows CPL x, cols conversion x), +/-{r:.0%}")
        print("CPL\\conv " + "".join(f"{s:>10.2f}" for s in steps))
        for sc in steps:
            row = []
            for sv in steps:
                l2c = min(1, a.lead_to_consult * sv)
                *_, p = run(a.budget, a.cpl * sc, l2c, a.consult_to_surgery, a.margin)
                row.append(f"{p:>10,.0f}")
            print(f"{sc:>8.2f} " + "".join(row))
    print("\nIf any input is an assumption, present this as a scenario. Speed to lead raises lead->consult: track it.")


if __name__ == "__main__":
    main()
