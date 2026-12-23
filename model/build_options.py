"""Build data/options.json and data/rules.json from CBO's printed tables plus our tags.

Every dollar figure comes from data/cbo_option_tables.json. Everything typed in this file
(short names, who is affected, tags, overlap sizes) is our reading or our assumption.
"""
import itertools
import json
from pathlib import Path

HERE = Path(__file__).parent
TABLES = json.loads((HERE / "data/cbo_option_tables.json").read_text())
YEARS = TABLES["years"]

# benefit: "cut" = lowers Social Security or Medicare benefits, or raises what enrollees pay
#          "provider" = lowers Medicare payments to hospitals, doctors or schools only
# under100k: "yes" = raises taxes or prices for a broad class of households under ~$100k
#            "partial" = some effect, but indirect, small, or limited to a narrow group
# measured: "dod_plan" = CBO measured savings against DoD's plan, not CBO's baseline
#           "ambiguous" = CBO's text describes the cut relative to DoD's plan
# Fields: option -> (category, affected, [(letter, short name, CBO row label or section, extra)], extra)
M = {
 1: ("Agriculture", "Farmers and landowners who receive price and income support payments", [("", "End the main farm subsidy programs (Title I)")], {"caveat": "Includes $4.4B from ending separate USDA spending authority that is also counted in Option 2."}),
 2: ("Agriculture", "Farmers whose recent planting is lower than their historical base acres", [("", "Update the acres that farm payments are based on")], {"caveat": "Includes $4.4B from ending separate USDA spending authority that is also counted in Option 1."}),
 3: ("Housing", "Homebuyers with larger mortgages, through higher borrowing costs", [("a", "Raise Fannie Mae and Freddie Mac guarantee fees"), ("b", "Lower Fannie Mae and Freddie Mac loan limits"), ("c", "Raise guarantee fees and lower loan limits")], {"caveat": "Excludes possible effects on the Federal Housing Administration and Ginnie Mae. Senate rules do not let guarantee-fee savings offset other bills."}),
 4: ("Health", "Federal employees, federal retirees and postal workers and retirees", [("a", "Voucher for federal employee health plans, growing with CPI-U"), ("b", "Voucher for federal employee health plans, growing with chained CPI-U")], {}),
 5: ("Health", "Military retirees and family members enrolled in TRICARE for Life, mostly 65 and older", [("", "Charge enrollment fees for TRICARE for Life")], {"benefit_note": "Raises costs for people who also have Medicare, but it is a military health benefit, so we do not count it as a Medicare cut."}),
 6: ("Health", "States, people enrolled in Medicaid and the providers who treat them", [("a", "Cap total federal Medicaid spending, growing with CPI-U"), ("b", "Cap federal Medicaid spending per enrollee, growing with CPI-U"), ("c", "Cap federal Medicaid spending per enrollee, growing with CPI-U plus 1 point")], {}),
 7: ("Health", "States, people enrolled in Medicaid and the providers who treat them", [("a", "Pay one matching rate for all Medicaid administrative costs"), ("b", "Remove the minimum federal Medicaid matching rate"), ("c", "Lower the matching rate for people covered by the ACA Medicaid expansion"), ("d", "End the special Medicaid matching rate for the District of Columbia")], {"stackable": True, "affected_by": {"b": "Higher-income states now at the minimum rate, and their Medicaid enrollees and providers", "c": "States that expanded Medicaid, and adults covered by the expansion", "d": "The District of Columbia and its Medicaid enrollees"}}),
 8: ("Health", "Hospitals and skilled nursing facilities whose Medicare patients leave bills unpaid", [("a", "Cover 45% of Medicare providers' bad debt"), ("b", "Cover 25% of Medicare providers' bad debt"), ("c", "Stop covering Medicare providers' bad debt")], {"benefit": "provider"}),
 9: ("Health", "Teaching hospitals and the doctors they train", [("a", "Turn graduate medical education payments into a grant growing with CPI-U"), ("b", "Turn graduate medical education payments into a grant growing with CPI-U minus 1 point")], {"benefit": "provider"}),
 10: ("Health", "Medicare Part B enrollees who pay the standard premium, and states that pay it for low-income enrollees", [("", "Raise the basic Medicare Part B premium from 25% to 35% of costs")], {"benefit": "cut"}),
 11: ("Health", "Doctors and hospitals that give drugs covered by Medicare Part B", [("", "Change add-on payments for Medicare Part B drugs")], {"benefit": "provider"}),
 12: ("Health", "Hospitals in the 340B drug discount program", [("a", "Pay 340B hospitals the average drug price minus 22.5%"), ("b", "Pay 340B hospitals the average drug price")], {"benefit": "provider"}),
 13: ("Health", "Hospitals near the 340B program's eligibility line", [("a", "Raise the 340B hospital eligibility threshold to 15%"), ("b", "Raise the 340B hospital eligibility threshold to 18%")], {"benefit": "provider"}),
 14: ("Health", "Hospitals with outpatient departments", [("", "Pay hospital outpatient departments the same as doctors' offices for more services")], {"benefit": "provider"}),
 15: ("Health", "Medicare Advantage enrollees, through higher costs and fewer extra benefits, and their insurers", [("a", "Cut Medicare Advantage benchmarks by 10%"), ("b", "Raise the Medicare Advantage coding reduction from 5.9% to 8%")], {"benefit": "cut"}),
 16: ("Income security", "Schools, child care centers and children in households above 185% of the poverty line", [("", "End meal subsidies for children in households above 185% of the poverty line")], {}),
 17: ("Social Security", "New Social Security beneficiaries with higher lifetime earnings", [("a", "Lower benefits for new retirees in the top 30% of earners, over 9 years"), ("b", "Lower benefits for new retirees in the top half of earners, over 9 years"), ("c", "Lower benefits for new retirees in the top half of earners, over 5 years")], {"benefit": "cut", "caveat": "Applies only to new beneficiaries, so savings keep growing after 2036."}),
 18: ("Social Security", "New Social Security beneficiaries; CBO finds about a third (150%) or a quarter (125%) would get more than under current law", [("a", "Pay new retirees one flat benefit at 150% of the poverty line"), ("b", "Pay new retirees one flat benefit at 125% of the poverty line")], {"benefit": "cut", "caveat": "Applies only to new beneficiaries, so savings keep growing after 2036."}),
 19: ("Social Security", "People born after 1965, whose full retirement age would rise from 67 in steps, reaching 70 for people born in 1983 or later", [("", "Raise the full retirement age for Social Security")], {"benefit": "cut", "caveat": "Phases in, so savings keep growing after 2036."}),
 20: ("Social Security", "Disability insurance applicants with gaps in recent work", [("", "Require more recent work to qualify for disability insurance")], {"benefit": "cut"}),
 21: ("Veterans", "Veterans who receive disability compensation and have household income of $155,000 or more", [("", "Limit VA disability payments by household income")], {}),
 22: ("Multiple programs", "People who receive Social Security, veterans', military and civil service retirement or other indexed benefits", [("", "Use chained CPI for Social Security and other cost-of-living increases")], {"benefit": "cut"}),
 23: ("Defense", "The military, its civilian workers and defense contractors; Congress would choose the specific cuts", [("", "Cut Department of Defense funding by $2 trillion over 10 years")], {"measured": "ambiguous", "defense": True, "caveat": "CBO calls this about 15% of the $13.1T cost of DoD's own plan. CBO's baseline has about $10.0T of defense outlays, so if DoD's plan would otherwise be funded, this cut would not lower the baseline deficit by the full amount."}),
 24: ("Defense", "Active-duty and reserve service members", [("", "Cap military pay raises")], {"defense": True}),
 25: ("Defense", "Military members in support jobs that would move to civilians", [("", "Replace some military personnel with civilians")], {"defense": True}),
 26: ("Defense", "The Navy and shipbuilders", [("", "Build a new destroyer instead of the battleship")], {"measured": "dod_plan", "defense": True}),
 27: ("Defense", "The Navy and shipbuilders", [("", "Stop building Ford class aircraft carriers")], {"measured": "dod_plan", "defense": True}),
 28: ("Defense", "The Air Force and its contractors", [("", "Cancel the new nuclear cruise missile")], {"measured": "dod_plan", "defense": True}),
 29: ("Defense", "The Army and its contractors", [("", "Cancel the MV-75 tilt-rotor aircraft")], {"measured": "dod_plan", "defense": True}),
 30: ("Defense", "The Air Force and F-22 crews", [("", "Retire the F-22 fighter")], {"measured": "dod_plan", "defense": True}),
 31: ("Defense", "Service members who live off base, and veterans using GI Bill housing payments", [("", "Lower the military housing allowance to 80% of average costs")], {"defense": True}),
 32: ("International affairs", "Diplomatic, global health and foreign and security aid programs and those they serve", [("", "Cut international affairs funding by 25%")], {}),
 33: ("Social services", "AmeriCorps and similar volunteer programs, their members and the communities they serve", [("", "End most funding for national service programs")], {}),
 34: ("Education", "College students with some financial need who now get less than the maximum Pell grant", [("", "Limit Pell grants to students who qualify for the maximum")], {}),
 35: ("Federal civilian employment", "Federal civilian employees", [("a", "Lower annual federal civilian pay adjustments by 0.5 points"), ("b", "Lower annual federal civilian pay adjustments by 1 point")], {"caveat": "Assumes the pay formula in law is otherwise followed. Actual raises have often been lower, which would shrink the savings."}),
 36: ("State and local grants", "State and local governments, transit and highway users, and schools, including those serving low-income and disabled children", [("", "Cut certain education and transportation grants by one-third")], {}),
 37: ("Individual income tax", "Taxpayers in the brackets affected", [("a", "Raise all ordinary income tax rates by 2 points", {"under100k": "yes"}), ("b", "Raise the top four ordinary income tax rates by 2 points", {"under100k": "no", "why": "The fourth-highest bracket starts at about $105,700 of taxable income for single filers in 2026."}), ("c", "Raise the top two ordinary income tax rates by 2 points", {"under100k": "no"})], {}),
 38: ("Individual income tax", "Taxpayers with adjusted gross income above the threshold", [("a", "2% surtax on income above $20,000 single / $40,000 joint", {"under100k": "yes"}), ("b", "2% surtax on income above $100,000 single / $200,000 joint", {"under100k": "no"}), ("c", "2% surtax on income above $300,000 single / $600,000 joint", {"under100k": "no"})], {}),
 39: ("Individual income tax", "Unmarried people who support children or other relatives", [("a", "End head-of-household filing status"), ("b", "Limit head-of-household status to people with a child under 17")], {"under100k": "yes"}),
 40: ("Individual income tax", "Taxpayers who itemize deductions; some alternatives also affect owners of pass-through businesses", [("a", "End itemized deductions", {"under100k": "yes"}), ("b", "End itemized deductions and close the pass-through SALT workaround", {"under100k": "yes"}), ("c", "Limit the value of itemized deductions to 22%", {"under100k": "no", "why": "Only binds for people in brackets above 22%."}), ("d", "Limit the value of itemized deductions to 22% and close the pass-through SALT workaround", {"under100k": "no", "why": "Only binds for people in brackets above 22%, plus owners of some pass-through businesses."})], {}),
 41: ("Individual income tax", "Workers with job-based health plans that cost more than the limit", [("a", "Tax health premiums above the median plan (income and payroll tax)"), ("b", "Tax health premiums above the 75th-percentile plan (income and payroll tax)"), ("c", "Tax health premiums above the median plan (income tax only)")], {"under100k": "yes"}),
 42: ("Individual income tax", "College students, their families and student loan borrowers under income limits", [("a", "End the two main college tax credits"), ("b", "End the two main college tax credits and phase out the student loan interest deduction")], {"under100k": "yes"}),
 43: ("Individual income tax", "Workers who save close to the current retirement contribution limits", [("", "Lower the limits on retirement contributions and pensions")], {"under100k": "no", "why": "The remaining 401(k) limit of $21,000 a year binds mainly on higher earners."}),
 44: ("Individual income tax", "People with more than $10 million in retirement accounts", [("", "2% annual surtax on retirement balances above $10 million")], {"under100k": "no"}),
 45: ("Individual income tax", "People with long-term capital gains or qualified dividends", [("", "Raise capital gains and dividend tax rates by 2 points")], {"under100k": "partial", "why": "The 0% rate becomes 2%, so some lower-income investors would pay."}),
 46: ("Individual income tax", "Investment fund managers and other service partners", [("", "Tax carried interest as ordinary pay")], {"under100k": "no"}),
 47: ("Individual income tax", "Heirs, or estates, that receive assets which have gained value", [("a", "Make heirs keep the original cost basis of inherited assets"), ("b", "Tax unrealized gains at death")], {"under100k": "partial", "why": "CBO's description has no exemption by income, though most of the gains belong to wealthier estates."}),
 48: ("Payroll tax", "All workers, including the self-employed", [("a", "New 2% payroll tax on all earnings"), ("b", "New 2% payroll tax on all compensation, including benefits")], {"under100k": "yes"}),
 49: ("Payroll tax", "Workers who earn more than the Social Security maximum ($192,300 in 2027) and their employers", [("a", "Apply the Social Security tax to all earnings, with no added benefits"), ("b", "Apply the Social Security tax to all earnings, with added benefits")], {"under100k": "no"}),
 50: ("Payroll tax", "Newly hired state and local government workers not now in Social Security, and their employers", [("", "Bring newly hired state and local workers into Social Security")], {"under100k": "partial", "why": "Many of these workers earn under $100k, but only new hires are affected.", "caveat": "CBO leaves out later Social Security benefit costs, which eventually exceed the added revenue."}),
 51: ("Corporate and business tax", "Corporations; economists expect owners and, in part, workers to bear the cost", [("", "Raise the corporate tax rate from 21% to 23%")], {"under100k": "partial", "why": "Part of the cost may reach workers and small shareholders."}),
 52: ("Corporate and business tax", "U.S. corporations with foreign income", [("", "Tax corporations' foreign income at the full rate")], {"under100k": "partial", "why": "Part of the cost may reach workers and small shareholders."}),
 53: ("Corporate and business tax", "Developers and investors in low-income housing, and renters over time", [("", "End the low-income housing tax credit")], {"under100k": "partial", "why": "The tax falls on investors, but fewer subsidized rentals would affect low-income renters."}),
 54: ("Corporate and business tax", "Businesses that carry inventory", [("", "End LIFO and related inventory accounting rules")], {"under100k": "partial", "why": "Falls on businesses; part may reach workers and customers."}),
 55: ("Corporate and business tax", "Investors in private activity bonds, and the housing, hospital and transport projects they fund", [("", "End the tax exemption for new private activity bonds")], {"under100k": "partial", "why": "The tax falls on investors, but project costs would rise.", "caveat": "CBO leaves out interaction with the low-income housing credit."}),
 56: ("Individual income tax", "High-income owners who actively run S corporations and limited partnerships", [("", "Apply the 3.8% investment income tax to active business owners")], {"under100k": "no"}),
 57: ("Excise and consumption tax", "People who buy alcohol, and producers", [("a", "Raise and standardize alcohol taxes"), ("b", "Raise and standardize alcohol taxes, indexed to inflation")], {"under100k": "yes"}),
 58: ("Excise and consumption tax", "People who buy tobacco, and producers", [("a", "Raise tobacco taxes by 50%"), ("b", "Raise tobacco taxes by 50%, indexed to inflation")], {"under100k": "yes"}),
 59: ("Excise and consumption tax", "Drivers, and buyers of shipped goods", [("a", "Raise gas tax 15 cents and diesel tax 20 cents a gallon, indexed"), ("b", "Raise gas tax 30 cents and diesel tax 40 cents a gallon, indexed")], {"under100k": "yes"}),
 60: ("Excise and consumption tax", "All consumers", [("a", "5% value-added tax on most goods and services"), ("b", "5% value-added tax, leaving out food at home, health care, new housing and college")], {"under100k": "yes"}),
 61: ("Excise and consumption tax", "Buyers of energy and energy-heavy goods, and producers", [("a", "Tax greenhouse gases at $25 a ton, rising 5% a year"), ("b", "Tax greenhouse gases at $25 a ton, rising 2% a year"), ("c", "Tax greenhouse gases at $15 a ton, rising 8% a year"), ("d", "Tax greenhouse gases at $25 a ton, rising 5% a year, leaving out gasoline")], {"under100k": "yes"}),
 62: ("Excise and consumption tax", "Investors and traders in stocks, bonds and derivatives", [("", "0.01% tax on financial trades")], {"under100k": "partial", "why": "Reaches small savers through funds and pensions, by small amounts.", "caveat": "Adds to the deficit in the first year because asset values fall."}),
 63: ("Excise and consumption tax", "Buyers and importers of foreign goods", [("", "Raise all tariffs by 2 points")], {"under100k": "yes", "caveat": "Measured against a baseline that already includes tariff changes through July 31, 2026."}),
 64: ("Federal civilian employment", "Federal civilian employees hired before 2014", [("", "Raise retirement contributions for longer-serving federal workers")], {"under100k": "partial", "why": "Affects only part of one workforce."}),
}

# CBO's table headings that do not stand on their own once separated from the table.
CBO_LABELS = {
    "6a": "Caps on overall spending, growing with the CPI-U",
    "6b": "Caps on spending per enrollee, growing with the CPI-U",
    "6c": "Caps on spending per enrollee, growing with the CPI-U plus 1 percentage point",
    "35a": "Reduce pay adjustment by an additional 0.5 percentage points",
    "35b": "Reduce pay adjustment by an additional 1.0 percentage point",
}
INCOMPLETE = {4, 24, 25, 31, 34, 35}  # CBO: "Savings do not encompass all budgetary effects"

# ---- How options interact. low / central / high share of the SMALLER option's yearly savings that is lost.
# Where the sizes come from (all are our assumptions except the anchor):
#   MEDIUM  same program or people. Upper end anchored by CBO's Option 3, the one place CBO prints an
#           interaction: doing both housing changes loses 60% of the smaller one over 10 years.
#   LIGHT   related programs, or two taxes on largely the same income or product
#   BASE    any two income or payroll taxes. A 2-point rate rise trims reported income by roughly 1%
#           (income responds 0.25-0.4% per 1% change in take-home share), and the loss runs both ways.
MEDIUM, LIGHT, BASE = (0.10, 0.30, 0.55), (0.0, 0.05, 0.15), (0.0, 0.015, 0.03)
OVERLAPS = []


def overlap(a, b, size, reason):
    for x in a if isinstance(a, (list, tuple, set)) else [a]:
        for y in b if isinstance(b, (list, tuple, set)) else [b]:
            OVERLAPS.append((x, y, size, reason))


overlap("23", "35", LIGHT, "Part of the civilian pay saving is DoD payroll, already inside the DoD-wide cut.")
overlap("24", ["25", "31"], LIGHT, "Fewer or cheaper service members shrink the base for the other military pay saving.")
overlap("25", ["31", "35"], LIGHT, "Changing how many people are military or civilian changes the pay base.")
overlap("35", "64", LIGHT, "Retirement contributions are a share of pay, so lower pay brings in less.")
overlap("7b", "7c", MEDIUM, "Both cut federal Medicaid support to many of the same states, and states that drop coverage remove the base for the other.")
overlap("7d", ["7b", "7c"], LIGHT, "All three change the matching rate the District of Columbia gets.")
overlap("7a", ["7b", "7c"], LIGHT, "States that shrink Medicaid also have lower administrative costs.")
overlap("22", "6", LIGHT, "CBO's inflation-index option also lowers some health program spending.")
overlap("8", "14", BASE, "Both lower Medicare payments to the same hospitals.")
overlap("11", "12", LIGHT, "Both cut Medicare payments for some of the same outpatient drugs.")
overlap("12", "13", MEDIUM, "A hospital that loses 340B status is no longer subject to the lower 340B payment rate.")
overlap("11", "13", LIGHT, "Both change what hospitals receive for outpatient drugs.")
overlap("14", ["11", "12"], LIGHT, "All change payments for hospital outpatient care, including drugs.")
overlap("15", ["8", "9", "14"], LIGHT, "Medicare Advantage benchmarks follow traditional Medicare costs, so CBO's estimates share some savings.")
overlap("10", ["11", "12", "14", "15"], (0.05, 0.10, 0.15), "Part B premiums are a share of Part B costs. If costs fall, a higher premium share brings in less.")
overlap("17", "19", (0.05, 0.10, 0.25), "Each cuts a percentage of the same benefits, so the second cut applies to smaller checks.")
overlap("18", "19", MEDIUM, "A flat benefit replaces the formula that a higher retirement age would reduce.")
overlap("20", ["17", "18", "19", "22"], LIGHT, "Fewer disability beneficiaries leaves a smaller base for other benefit cuts.")
overlap("22", ["17", "18", "19", "21"], LIGHT, "Slower cost-of-living growth applies to checks that the other option already made smaller.")
overlap("34", "42", LIGHT, "Students who lose Pell grants could claim more of the tax credits, and the reverse.")
overlap("35", "4", LIGHT, "Both change pay and benefits for the same federal workforce.")
IIT = ["37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47", "56"]
PAY = ["48", "49", "50"]
special = {("37", "38"), ("43", "44"), ("45", "46"), ("45", "47"), ("46", "56"), ("48", "49"), ("49", "50"), ("41", "48")}
overlap("37", "38", LIGHT, "Both tax most of the same income. Each lowers reported income a little, which shrinks the other.")
overlap("43", "44", LIGHT, "Lower contribution limits lead to fewer very large retirement balances.")
overlap("45", "46", LIGHT, "Carried interest taxed as pay would no longer be taxed as a capital gain.")
overlap("45", "47", LIGHT, "Both tax the same capital gains; owners would time sales around both.")
overlap("46", "56", LIGHT, "Both raise taxes on partners who work in the business.")
overlap("48", "49", LIGHT, "Both tax the same high earnings.")
overlap("49", "50", LIGHT, "Both extend the Social Security payroll tax.")
overlap("41", "48", LIGHT, "Limiting the health exclusion moves pay between benefits and wages, which changes the payroll tax base.")
for a, b in itertools.combinations(IIT + PAY, 2):
    if (a, b) not in special:
        overlap(a, b, BASE, "Both draw on household income. A tax increase lowers reported income slightly, which trims the other.")
overlap("60", IIT + PAY, (0.0, 0.03, 0.08), "A value-added tax lowers wages and profits measured before tax, which are the base for income and payroll taxes.")
overlap("60", ["57", "58", "59", "61", "63"], LIGHT, "All tax spending on some of the same goods, so buyers cut back once for both.")
overlap("59", "61", (0.0, 0.10, 0.25), "Both raise fuel prices. Fuel not bought because of one is not taxed by the other.")
overlap(["61", "63"], ["37", "38", "48", "49"], BASE, "Taxes on goods lower real wages and profits, the base for income and payroll taxes.")
overlap("57", "58", BASE, "Some of the same buyers, and both estimates count health savings.")
overlap("51", "52", LIGHT, "Both raise tax on the same companies, which could shift income in response.")
overlap("51", "54", BASE, "Both raise taxable corporate income or its rate.")
overlap("53", "55", MEDIUM, "Many low-income housing projects need private activity bonds to get credits. CBO says its estimate leaves this out.")
overlap("62", ["45", "47"], LIGHT, "A trading tax lowers asset prices and trading, which lowers taxable gains.")

EXCLUSIVE_PAIRS = [
    *[("23", x, "The DoD-wide cut does not say what is cut, so a specific DoD saving is one way to reach it, not an addition. Counting both would double count.") for x in ("24", "25", "26", "27", "28", "29", "30", "31")],
    *[("6", x, "Both lower the same federal Medicaid payments. Once total or per-person payments are capped, a lower matching rate saves little more.") for x in ("7a", "7b", "7c", "7d")],
    ("1", "2", "Option 1 ends the programs that Option 2 would change."),
    ("17", "18", "A flat benefit replaces the formula that Option 17 would change."),
    ("18", "49b", "A flat benefit cannot also pay more for higher taxed earnings."),
]

CBO_RANGES = {1:(99,99),2:(22,22),3:(8,23),4:(27,30),5:(15,15),6:(289,729),7:(12,651),8:(16,51),9:(129,140),10:(575,575),11:(14,14),12:(21,101),13:(26,42),14:(183,183),15:(136,524),16:(10,10),17:(53,212),18:(324,664),19:(127,127),20:(59,59),21:(511,511),22:(301,301),23:(1751,1751),24:(23,23),25:(20,20),26:(66,66),27:(24,24),28:(15,15),29:(21,21),30:(44,44),31:(17,17),32:(106,106),33:(10,10),34:(23,23),35:(64,126),36:(353,353),37:(353,2933),38:(455,3158),39:(121,324),40:(711,1484),41:(677,1206),42:(114,125),43:(203,203),44:(71,71),45:(129,129),46:(197,197),47:(280,758),48:(2733,3690),49:(1827,1893),50:(158,158),51:(310,310),52:(468,468),53:(95,95),54:(95,95),55:(45,45),56:(342,342),57:(81,95),58:(43,50),59:(284,534),60:(2750,4400),61:(689,981),62:(340,340),63:(471,471),64:(35,35)}

# Social Security options: CBO's own estimate of the change in 2056 as a share of GDP (appendix to the report).
GDP_2056 = {"17a": 0.4, "17b": 0.8, "17c": 0.8, "18a": 1.5, "18b": 2.1, "19": 0.6, "49a": 0.9, "49b": 0.7}


def is_(label, *starts):
    return label.lower().startswith(starts)


def groups(option):
    """Split an option's printed rows into one list of rows per alternative."""
    rows = option["rows"]
    n = len(M[option["option"]][2])
    if n == 1:
        return [rows]
    if len(rows) == n:
        return [[r] for r in rows]
    size = {4: 5, 6: 3, 13: 3, 35: 3, 41: 3, 57: 3, 58: 3}.get(option["option"])
    if size:
        return [rows[i : i + size] for i in range(0, len(rows), size)]
    if option["option"] == 7:
        return [rows[:1], rows[1:4], rows[4:7], rows[7:10]]
    raise ValueError(option["option"])


def pick(rows, *starts):
    found = [r for r in rows if is_(r["label"], *starts)]
    return found[-1] if found else None


def neg(values):
    return [round(-v, 1) + 0.0 for v in values]


def convert(number, rows):
    """Return yearly savings (positive = smaller deficit) split into parts."""
    zero = [0.0] * 10
    deficit = pick(rows, "decrease (-)", "increase or decrease (-)")
    disc = pick(rows, "outlays")
    total = pick(rows, "total")
    mand = total or pick(rows, "change in mandatory outlays")
    rev = pick(rows, "change in revenue")
    if number <= 22:
        row = deficit or total or rows[0]
        headline = neg(row["values"])
        savings = list(headline)
        disc_part = zero
        if number == 4:
            disc_part = neg(disc["values"])
            savings = [round(a + b, 1) for a, b in zip(headline, disc_part)]
        rev_part = rev["values"] if rev else zero
        mand_part = [round(s - d - r, 1) for s, d, r in zip(savings, disc_part, rev_part)]
        printed = -row["total_2027_2036"]
        extra = -disc["total_2027_2036"] if number == 4 else 0
    elif number <= 36:
        headline = neg(disc["values"])
        disc_part = headline
        mand_part = neg(mand["values"]) if mand else zero
        savings = [round(a + b, 1) for a, b in zip(disc_part, mand_part)]
        rev_part = zero
        printed = -disc["total_2027_2036"]
        extra = -mand["total_2027_2036"] if mand else 0
    else:
        row = deficit or rows[0]
        headline = neg(row["values"])
        savings = headline
        disc_part = zero
        mand_part = neg(mand["values"]) if mand else zero
        rev_part = [round(s - m, 1) for s, m in zip(savings, mand_part)]
        printed, extra = -row["total_2027_2036"], 0
    return savings, mand_part, disc_part, rev_part, printed, round(printed + extra, 1)


def main():
    options = []
    for table in TABLES["options"]:
        n = table["option"]
        category, affected, alternatives, extra = M[n]
        for spec, rows in zip(alternatives, groups(table), strict=True):
            letter, name = spec[0], spec[1]
            tags = {**extra, **(spec[2] if len(spec) > 2 else {})}
            savings, mand, disc, rev, headline10, total10 = convert(n, rows)
            single_row = len(alternatives) == len(table["rows"]) and len(alternatives) > 1
            measured = tags.get("measured", "baseline")
            options.append({
                "id": f"{n}{letter}",
                "option": n,
                "alternative": letter or None,
                "name": name,
                "cbo_title": table["title"],
                "cbo_alternative": CBO_LABELS.get(f"{n}{letter}") or (rows[0]["label"] if single_row else rows[0]["section"] or None) if letter else None,
                "url": f"https://www.cbo.gov/budget-options/{62947 + n}",
                "chapter": "mandatory" if n <= 22 else "discretionary" if n <= 36 else "revenue",
                "side": "spending" if n <= 36 else "tax",
                "category": category,
                "effective": table["effective"],
                "affected": tags.get("affected_by", {}).get(letter, affected),
                "savings": savings,
                "parts": {"mandatory_outlays": mand, "discretionary_outlays": disc, "revenue": rev},
                "savings_10yr": total10,
                "savings_2036": savings[-1],
                "cbo_headline_10yr": headline10,
                "revenue_outlay_split_published": n <= 36 or len(rows) == 3,
                "headline_leaves_out_effects": n in INCOMPLETE,
                "caveat": tags.get("caveat"),
                "tags": {
                    "ss_medicare": tags.get("benefit", "none"),
                    "under_100k_tax": tags.get("under100k", "no") if n >= 37 else "no",
                    "under_100k_reason": tags.get("why"),
                    "defense": bool(tags.get("defense")),
                    "measured_against": measured,
                    "needs_appropriations": 23 <= n <= 36 or n == 4,
                },
                "share_of_gdp_2056": GDP_2056.get(f"{n}{letter}"),
            })
    ids = [o["id"] for o in options]
    assert len(ids) == len(set(ids))

    def expand(key):
        """'37' means every alternative of option 37; '7b' means only that one."""
        return [key] if key in ids else [i for i in ids if i.rstrip("abcd") == key]

    exclusive = []
    by_option = {}
    for o in options:
        by_option.setdefault(o["option"], []).append(o["id"])
    for n, members in by_option.items():
        if len(members) > 1 and not M[n][3].get("stackable"):
            exclusive.append({"ids": members, "reason": f"Alternatives within Option {n} are different versions of the same change; choose one."})
    for a, b, reason in EXCLUSIVE_PAIRS:
        for x in expand(a):
            for y in expand(b):
                exclusive.append({"ids": [x, y], "reason": reason})
    banned = {frozenset(p) for e in exclusive for p in itertools.combinations(e["ids"], 2)}

    pairs, rules = {}, []
    for a, b, size, reason in OVERLAPS:
        members = [(x, y) for x in expand(a) for y in expand(b) if frozenset((x, y)) not in banned]
        assert members, (a, b)
        rules.append({"a": a, "b": b, "low": size[0], "central": size[1], "high": size[2], "reason": reason})
        for x, y in members:
            key = frozenset((x, y))
            assert key not in pairs, (x, y)
            pairs[key] = [x, y, *size]
    write = lambda name, data: (HERE / "data" / name).write_text(compact(data) + "\n")
    write("options.json", {
        "source": "https://www.cbo.gov/publication/62259",
        "unit": "billions of nominal dollars; positive = smaller deficit",
        "years": YEARS,
        "savings_note": "Net effect on the deficit before interest. For options 4, 24, 25, 31, 34 and 35 this adds the side effects CBO prints separately, so it differs from cbo_headline_10yr.",
        "tag_note": "names, affected and tags are ours, based on CBO's descriptions.",
        "options": options,
    })
    write("rules.json", {
        "note": "Exclusivity and overlap sizes are our assumptions, except where a reason cites CBO. An overlap loses the given share of the smaller option's savings each year.",
        "stackable": {"7": "CBO's four Medicaid matching-rate alternatives change different rates, so we let them be combined, with overlaps."},
        "exclusive": exclusive,
        "overlaps": rules,
        "pairs": [pairs[k] for k in sorted(pairs, key=lambda k: sorted((ids.index(i) for i in k)))],
    })
    print(len(options), "alternatives,", len(exclusive), "exclusive sets,", len(rules), "overlap rules,", len(pairs), "pairs")


def compact(data):
    """JSON with number lists on one line, so diffs stay readable."""
    import re
    text = json.dumps(data, ensure_ascii=False, indent=1)
    return re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m.group(1)) + "]", text)


if __name__ == "__main__":
    main()
