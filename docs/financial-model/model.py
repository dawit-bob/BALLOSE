"""
Ballose 36-month financial model — three scenarios.
All inputs are HYPOTHESES to be validated through pilots; none are market facts.
Run: python3 docs/financial-model/model.py  → writes scenarios.csv and summary.md next to this file.
"""
import csv, os

HERE = os.path.dirname(os.path.abspath(__file__))

SCENARIOS = {
    #                        conservative  base     aggressive
    'start_mau':            (5_000,        15_000,  40_000),
    'mau_growth_m':         (0.08,         0.13,    0.18),   # monthly MAU growth, decays 2%/yr-ish below
    'growth_decay':         (0.97,         0.975,   0.98),   # growth multiplier decays each month
    'dau_mau':              (0.15,         0.20,    0.25),
    'sessions_per_dau':     (3.0,          4.0,     5.0),
    'ad_imps_per_session':  (1.2,          1.5,     1.8),
    'ecpm_usd':             (0.60,         1.00,    1.60),   # blended, emerging-market-heavy traffic
    'premium_conv':         (0.006,        0.012,   0.020),  # share of MAU paying
    'arppu_usd':            (1.60,         2.00,    2.40),   # blended local pricing (ETB/KES lower than USD)
    'biz_clients_m12':      (5,            15,      35),     # business-portal subscribers by month 12
    'biz_mrr_usd':          (120,          180,     230),    # mix of Starter/Growth
    'whitelabel_deals_m36': (1,            3,       6),      # enterprise deals live by month 36
    'whitelabel_mrr_usd':   (2_500,        4_000,   6_000),
    'sponsored_events_m':   (1,            3,       6),      # sponsored tournaments/shows per month from m6
    'sponsored_event_usd':  (400,          900,     1_800),
    # costs
    'team_cost_m_usd':      (18_000,       30_000,  55_000),  # salaries/contractors (Addis-based core + remote)
    'team_growth_y':        (0.25,         0.35,    0.50),
    'infra_per_1k_mau_usd': (0.9,          0.8,     0.7),
    'marketing_share':      (0.15,         0.20,    0.30),   # of revenue, floor below
    'marketing_floor_usd':  (1_500,        4_000,   12_000),
    'payment_fee_pct':      (0.045,        0.04,    0.035),  # blended provider fees on consumer + B2B card payments
    'dev_rev_share_pct':    (0.15,         0.20,    0.25),   # share of ad revenue paid to marketplace developers
    'other_opex_m_usd':     (2_000,        3_500,   6_000),  # legal, tools, office, moderation contractors
}

def run(i, name):
    p = {k: v[i] for k, v in SCENARIOS.items()}
    rows, mau, growth, cum = [], p['start_mau'], p['mau_growth_m'], 0.0
    for m in range(1, 37):
        if m > 1:
            mau *= (1 + growth); growth *= p['growth_decay']
        dau = mau * p['dau_mau']
        sessions = dau * p['sessions_per_dau'] * 30
        ads = sessions * p['ad_imps_per_session'] * (1 - p['premium_conv']) / 1000 * p['ecpm_usd']
        subs = mau * p['premium_conv'] * p['arppu_usd'] if m >= 3 else 0
        biz_clients = p['biz_clients_m12'] * min(1, m / 12) if m >= 4 else 0
        if m > 12: biz_clients = p['biz_clients_m12'] * (1 + (m - 12) / 12 * 1.5)
        biz = biz_clients * p['biz_mrr_usd']
        wl = p['whitelabel_deals_m36'] * max(0, (m - 9) / 27) * p['whitelabel_mrr_usd'] if m >= 10 else 0
        spon = p['sponsored_events_m'] * (1 + m / 24) * p['sponsored_event_usd'] if m >= 6 else 0
        revenue = ads + subs + biz + wl + spon
        team = p['team_cost_m_usd'] * (1 + p['team_growth_y']) ** ((m - 1) // 12)
        infra = mau / 1000 * p['infra_per_1k_mau_usd'] + 400
        mkt = max(p['marketing_floor_usd'], revenue * p['marketing_share'])
        fees = (subs + biz) * p['payment_fee_pct']
        devshare = ads * p['dev_rev_share_pct']
        costs = team + infra + mkt + fees + devshare + p['other_opex_m_usd']
        ebitda = revenue - costs; cum += ebitda
        rows.append({'scenario': name, 'month': m, 'mau': round(mau), 'dau': round(dau), 'ads': round(ads), 'subscriptions': round(subs), 'business': round(biz),
                     'white_label': round(wl), 'sponsorship': round(spon), 'revenue': round(revenue), 'costs': round(costs), 'ebitda': round(ebitda), 'cumulative': round(cum)})
    return rows

all_rows = []
for i, n in enumerate(['conservative', 'base', 'aggressive']):
    all_rows += run(i, n)
with open(os.path.join(HERE, 'scenarios.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(all_rows[0].keys())); w.writeheader(); w.writerows(all_rows)

def fmt(x): return f"${x:,.0f}" if abs(x) >= 0 else str(x)
lines = ['| Scenario | MAU m12 | MAU m36 | Revenue m12 | Revenue m36 | Year-3 revenue | Break-even month | Peak cash need |', '|---|---|---|---|---|---|---|---|']
for n in ['conservative', 'base', 'aggressive']:
    r = [x for x in all_rows if x['scenario'] == n]
    be = next((x['month'] for x in r if x['ebitda'] > 0), None)
    lines.append(f"| {n} | {r[11]['mau']:,} | {r[35]['mau']:,} | {fmt(r[11]['revenue'])}/mo | {fmt(r[35]['revenue'])}/mo | {fmt(sum(x['revenue'] for x in r[24:]))} | {be or 'not within 36 mo'} | {fmt(-min(x['cumulative'] for x in r))} |")
mix = [x for x in all_rows if x['scenario'] == 'base'][35]
lines += ['', f"Base-case revenue mix at month 36: ads {mix['ads']/mix['revenue']:.0%}, subscriptions {mix['subscriptions']/mix['revenue']:.0%}, business portal {mix['business']/mix['revenue']:.0%}, white-label {mix['white_label']/mix['revenue']:.0%}, sponsorship {mix['sponsorship']/mix['revenue']:.0%}."]
open(os.path.join(HERE, 'summary.md'), 'w').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
