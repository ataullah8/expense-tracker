EXPENSE TRACKER PRO - MINOR PROJECT
Personal Finance Management Website

1. RUN THE PROJECT
   Extract this ZIP into its own folder.
   Keep index.html, style.css and script.js together.
   Open the folder in VS Code, then open index.html in Chrome or Edge.
   The website works without npm, a server, a database, or internet.
   You can also use VS Code's Live Server extension, if installed.

2. SOURCE FILES
   index.html - structure, sidebar navigation, forms, dashboard modules.
   style.css  - responsive layout, themes, charts, progress bars.
   script.js  - calculations, CRUD, Local Storage, charts and forms.

3. ORIGINAL FEATURES
   Dashboard, income and expense transactions, edit and delete,
   search/filter, category distribution, CSV export, monthly total budget
   with warning states, and saved dark/light mode.

4. NEW MODULES
   Monthly Analytics: select the ending month and compare the six
   calendar months of recorded income, expenses and net balance.
   Category Budgets: set separate monthly limits by expense category.
   Spending and warning states update when transactions change.
   Savings Goals: create/edit/delete a target and add savings manually.
   Contributions are tracked independently; they do not debit the
   transaction balance. The goal cannot be funded beyond its target.
   Recurring Expenses: create weekly/monthly schedules. When a payment
   is due, click Record payment and confirm. The app adds an expense
   dated today, then advances the schedule. Monthly dates use the last
   day of shorter months when needed. Upcoming payments are not recorded
   automatically. No actual bank transfer is made.

5. PRESENTATION DEMO
   The Pro version starts with demonstration transactions across six
   months, category limits, three savings goals and three recurring
   schedules. This means dashboard totals cover all recorded months.
   Current month's initial expenses are INR 10,850; monthly budget is
   INR 15,000. Shopping is initially above its INR 500 category limit.
   - Open Monthly Analytics to demonstrate comparison charts.
   - Edit the Shopping budget to INR 1,000 and show its warning changing.
   - Add INR 5,000 savings to New laptop; progress moves from 40% to 50%.
   - Record the due Internet bill (INR 599), then inspect Transactions.
   - Refresh the page to show persistence.
   - Data & settings can restore the original sample data after testing.

6. STORAGE
   All transactions and plans use a dedicated Pro Local Storage key,
   independent from the earlier version. The CSV export includes
   transaction records only. Browser Local Storage is device/browser
   specific, and file-based behaviour can vary. Test the actual browser
   on your presentation laptop. No account or server sync is provided.
