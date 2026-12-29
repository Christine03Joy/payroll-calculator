# Payroll & Wise Invoice Calculator

Weekly payroll for the team. Employees get their full Base Pay. The 3% Wise fee and the bank fee are added on top and paid by the client. No AI and no server: plain HTML/CSS/JS.

## Rules (in `calc.js`)
- Decimal hours = H + M/60 + S/3600 (seconds are never dropped)
- Base Pay = hours x rate, rounded to cents
- Wise Fee = 3% of the rounded Base Pay only, rounded per employee
- Bank Fee = the employee's fee, only if their Base Pay is above $0
- Client Pays = Base Pay + Wise Fee + Bank Fee
- Totals = sums of the rounded employee amounts
- PHP = USD amount x exchange rate
- All money is calculated in whole cents, so there are no rounding errors.

## Weekly use
1. Check the week and the exchange rate at the top ("Get latest rate" or type one).
2. Weekly Timesheet: type hours as HH:MM:SS, or import an Excel/CSV file with columns `Employee, Monday ... Sunday`.
3. Payroll Calculator / Invoice Summary: check the totals.
4. Save Payroll: saves a copy that never changes. Then download the PDF, Excel, or CSV.

## Data
Saved in the browser on each device. Use **Settings > Download backup** regularly. To move to another device, use **Import backup**.
The team list is NOT in this public code. Import it from your private backup file.

## Tests
Open `tests/calc-tests.html` in a browser. It checks all formula test cases.

## Copyright
© 2026 Christine Joy Portuguez. All rights reserved. The code, design and logo may not be copied, reused or redistributed without written permission.
