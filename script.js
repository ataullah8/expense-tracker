'use strict';

const $ = id => document.getElementById(id),
    KEY = 'expenseTracker.pro.v1';

const categoryMap = {
    income: ['Salary', 'Allowance', 'Freelance', 'Other income'],
    expense: [
        'Housing',
        'Food',
        'Transport',
        'Education',
        'Shopping',
        'Health',
        'Entertainment',
        'Other expense'
    ]
};

const palette = [
    '#16865f', '#e4a456', '#6b9bd3', '#967bb7',
    '#e08670', '#4d9da7', '#b3b67b', '#acb7bd'
];

const dateNow = () => {
    const d = new Date();

    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0')
    ].join('-');
};

const monthNow = () => dateNow().slice(0, 7);

const seed = () => [
    ['Salary', 'income', 'Salary', 3000000, '01'],
    ['Room rent', 'expense', 'Housing', 650000, '03'],
    ['Groceries', 'expense', 'Food', 165000, '05'],
    ['Metro and bus', 'expense', 'Transport', 80000, '08'],
    ['Course materials', 'expense', 'Education', 125000, '10'],
    ['Personal shopping', 'expense', 'Shopping', 65000, '12']
].map((x, i) => ({
    id: 'sample-' + i,
    description: x[0],
    type: x[1],
    category: x[2],
    cents: x[3],
    date: monthNow() + '-' + String(Math.min(Number(x[4]), Number(dateNow().slice(-2)))).padStart(2, '0')
}));

let txs = [],
    isSample = false,
    storageOK = true,
    editing = null,
    view = 'overview',
    toastTimer;

let theme = 'light';
let monthlyBudgets = {};
let selectedBudgetMonth = monthNow();
let categoryBudgets = {};
let goals = [];
let recurring = [];

// Save the transaction state in browser Local Storage.
function persist() {
    try {
        localStorage.setItem(KEY, JSON.stringify({
            transactions: txs,
            isSample,
            theme,
            monthlyBudgets,
            categoryBudgets,
            goals,
            recurring
        }));

        storageOK = true;
    } catch (e) {
        storageOK = false;
        notify('Browser storage unavailable. Changes remain only for this session.');
    }
}

// Load all financial data from one local storage record.
// The Pro version uses a separate key so the earlier versions remain independent.
function initialize() {
    try {
        const saved = localStorage.getItem(KEY);

        if (saved) {
            const data = JSON.parse(saved);
            if (!Array.isArray(data.transactions)) throw new Error('Invalid storage');

            txs = data.transactions.filter(t =>
                t && typeof t.id === 'string' && typeof t.description === 'string' &&
                Number.isSafeInteger(t.cents) && t.cents > 0 &&
                categoryMap[t.type]?.includes(t.category) && validDate(t.date)
            );
            isSample = Boolean(data.isSample);
            theme = data.theme === 'dark' ? 'dark' : 'light';
            monthlyBudgets = data.monthlyBudgets || {};
            categoryBudgets = data.categoryBudgets || {};
            goals = Array.isArray(data.goals) ? data.goals.filter(g =>
                g && typeof g.id === 'string' && typeof g.name === 'string' &&
                Number.isSafeInteger(g.target) && g.target > 0 &&
                Number.isSafeInteger(g.saved) && g.saved >= 0 && g.saved <= g.target
            ) : [];
            recurring = Array.isArray(data.recurring) ? data.recurring.filter(r =>
                r && typeof r.id === 'string' && typeof r.name === 'string' &&
                Number.isSafeInteger(r.cents) && r.cents > 0 &&
                categoryMap.expense.includes(r.category) &&
                ['weekly', 'monthly'].includes(r.frequency) &&
                validDate(r.due) && Number.isInteger(r.anchor) && r.anchor >= 1 && r.anchor <= 31
            ) : [];
            return;
        }
    } catch (error) {
        // If storage is unavailable, use the demonstration data in memory.
    }

    txs = [...historicalSeed(), ...seed()];
    isSample = true;
    seedPlans();
    persist();
}

function savePreferences() {
    persist();
    return storageOK;
}

// Switch the dashboard theme and update the toggle.
function applyTheme() {
    const isDark = theme === 'dark';

    document.documentElement.dataset.theme = theme;
    $('themeIcon').textContent = isDark ? '☀' : '☾';
    $('themeText').textContent = isDark ? 'Light mode' : 'Dark mode';
    $('themeToggle').setAttribute('aria-pressed', String(isDark));
}

function changeTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    savePreferences();
}

// Only expenses belonging to the selected calendar month count toward its budget.
function monthlyExpenses(month) {
    return txs
        .filter(t => t.type === 'expense' && t.date.startsWith(month + '-'))
        .reduce((sum, t) => sum + t.cents, 0);
}

// Refresh the budget card whenever its month, limit or transactions change.
function renderBudget() {
    const month = selectedBudgetMonth;
    const spent = monthlyExpenses(month);
    const limit = monthlyBudgets[month] || 0;
    const panel = document.querySelector('.budget-panel');

    $('budgetSpent').textContent = currency(spent);
    $('budgetLimit').textContent = limit ? currency(limit) : '—';
    $('editBudget').textContent = limit ? 'Edit budget' : 'Set budget';

    if (!limit) {
        panel.dataset.budgetStatus = 'unset';
        $('budgetRemainingLabel').textContent = 'Budget remaining';
        $('budgetRemaining').textContent = '—';
        $('budgetStatus').textContent = 'Set a spending limit for this month';
        $('budgetPercent').textContent = '—';
        $('budgetFill').style.width = '0%';
        $('budgetProgress').setAttribute('aria-valuetext', 'No budget set');
        $('budgetProgress').removeAttribute('aria-valuenow');
        return;
    }

    const remaining = limit - spent;
    const used = spent / limit * 100;
    const over = spent > limit;

    $('budgetRemainingLabel').textContent = over ? 'Over budget' : 'Budget remaining';
    $('budgetRemaining').textContent = currency(Math.abs(remaining));
    $('budgetPercent').textContent = used.toFixed(1).replace(/\.0$/, '') + '% used';
    $('budgetFill').style.width = Math.min(used, 100) + '%';
    $('budgetProgress').setAttribute('aria-valuenow', String(Math.min(used, 100)));
    $('budgetProgress').setAttribute('aria-valuetext', used.toFixed(1) + '% of budget spent');

    if (over) {
        panel.dataset.budgetStatus = 'over';
        $('budgetStatus').textContent = 'Budget exceeded';
    } else if (used >= 100) {
        panel.dataset.budgetStatus = 'warning';
        $('budgetStatus').textContent = 'Budget limit reached';
    } else if (used >= 80) {
        panel.dataset.budgetStatus = 'warning';
        $('budgetStatus').textContent = 'Approaching budget limit';
    } else {
        panel.dataset.budgetStatus = 'good';
        $('budgetStatus').textContent = 'Within budget';
    }
}

function openBudgetDialog() {
    const limit = monthlyBudgets[selectedBudgetMonth] || 0;

    $('budgetDialogTitle').textContent = limit ? 'Edit monthly budget' : 'Set monthly budget';
    $('budgetDialogMonth').textContent = new Date(selectedBudgetMonth + '-01T00:00:00')
        .toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    $('budgetAmount').value = limit ? (limit / 100).toFixed(2) : '';
    $('budgetError').textContent = '';
    $('removeBudget').classList.toggle('hidden', !limit);
    $('budgetDialog').showModal();
    $('budgetAmount').focus();
}

const currency = cents => new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2
}).format(cents / 100);

const formatDate = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
});

function node(tag, cls, content) {
    const e = document.createElement(tag);

    if (cls) e.className = cls;
    if (content !== undefined) e.textContent = content;

    return e;
}

function notify(msg) {
    $('toast').textContent = msg;
    $('toast').classList.remove('hidden');

    clearTimeout(toastTimer);

    toastTimer = setTimeout(
        () => $('toast').classList.add('hidden'),
        3200
    );
}

// Compute income and expense totals in integer paise.
function totals() {
    return txs.reduce(
        (a, t) => (a[t.type] += t.cents, a),
        { income: 0, expense: 0 }
    );
}

// Update the financial metrics and spending charts.
function renderSummary() {
    const { income, expense } = totals(),
        balance = income - expense;

    $('income').textContent = currency(income);
    $('expenses').textContent = currency(expense);
    $('balance').textContent = currency(balance);
    $('balance').classList.toggle('negative', balance < 0);
    $('donutTotal').textContent = currency(expense);
    $('incomeBarValue').textContent = currency(income);
    $('expenseBarValue').textContent = currency(expense);

    const max = Math.max(income, expense, 1);

    $('incomeBar').style.width = income / max * 100 + '%';
    $('expenseBar').style.width = expense / max * 100 + '%';

    $('balanceNote').textContent = income === 0
        ? (expense
            ? 'Expenses recorded with no income yet.'
            : 'Add a transaction to see your cash flow.')
        : 'Expenses are ' + (expense / income * 100).toFixed(1) + '% of recorded income.';

    const sums = {};

    txs.filter(t => t.type === 'expense')
        .forEach(t => sums[t.category] = (sums[t.category] || 0) + t.cents);

    const data = Object.entries(sums).sort((a, b) => b[1] - a[1]);

    $('legend').replaceChildren();

    let start = 0,
        stops = [];

    data.forEach(([cat, amt], i) => {
        const col = palette[i % palette.length],
            end = start + amt / expense * 100;

        stops.push(col + ' ' + start + '% ' + end + '%');
        start = end;

        const row = node('div', 'legend-row'),
            dot = node('span', 'dot');

        dot.style.background = col;

        row.append(
            dot,
            node('span', '', cat),
            node('strong', '', currency(amt))
        );

        $('legend').append(row);
    });

    $('donut').style.background = stops.length
        ? 'conic-gradient(' + stops.join(',') + ')'
        : 'var(--track)';

    $('donut').setAttribute(
        'aria-label',
        data.length
            ? 'Expense distribution: ' + data.map(([c, v]) => c + ' ' + currency(v)).join(', ')
            : 'No expenses recorded'
    );

    if (!data.length)
        $('legend').append(node('p', 'caption', 'No expenses recorded yet.'));
}

// Select records matching the current transaction filters.
function filtered() {
    return txs.filter(t => {
        const q = $('search').value.trim().toLowerCase();

        return (!q || (t.description + ' ' + t.category).toLowerCase().includes(q)) &&
            ($('typeFilter').value === 'all' || t.type === $('typeFilter').value) &&
            ($('catFilter').value === 'all' || t.category === $('catFilter').value) &&
            (!$('monthFilter').value || t.date.startsWith($('monthFilter').value));
    }).slice().sort((a, b) => b.date.localeCompare(a.date));
}

// Create rows, including edit and delete controls.
function renderTable() {
    const rows = filtered();

    $('transactionRows').replaceChildren();
    $('resultCount').textContent = rows.length + ' of ' + txs.length + ' transactions';
    $('empty').classList.toggle('hidden', rows.length > 0);

    rows.forEach(t => {
        const tr = node('tr');
        const category = node('td');

        category.append(node('span', 'tag', t.category));

        const actions = node('td');
        const edit = node('button', 'action', 'Edit'),
            del = node('button', 'action delete', 'Delete');

        edit.type = del.type = 'button';

        edit.setAttribute('aria-label', 'Edit ' + t.description);
        del.setAttribute('aria-label', 'Delete ' + t.description);

        edit.onclick = () => openModal(t);

        del.onclick = () => {
            if (confirm('Delete "' + t.description + '"?')) {
                txs = txs.filter(x => x.id !== t.id);
                persist();
                render();

                if (storageOK) notify('Transaction deleted');
            }
        };

        actions.append(edit, del);

        tr.append(
            node('td', '', t.description),
            node('td', '', formatDate(t.date)),
            category,
            node(
                'td',
                t.type === 'income' ? 'positive' : 'negative',
                (t.type === 'income' ? '+' : '−') + currency(t.cents)
            ),
            actions
        );

        $('transactionRows').append(tr);
    });
}

function render() {
    renderSummary();
    renderBudget();
    renderTable();
    renderAnalytics();
    renderCategoryBudgets();
    renderGoals();
    renderRecurring();

    $('sampleNote').textContent = isSample
        ? 'Sample transactions are included for demonstration.'
        : 'Records stay in this browser.';
}

function categories() {
    const sel = $('category');

    sel.replaceChildren();

    categoryMap[$('txType').value].forEach(c => sel.append(new Option(c, c)));
}

// Open the reusable add/edit transaction form.
function openModal(t = null) {
    editing = t?.id || null;

    $('modalTitle').textContent = t ? 'Edit transaction' : 'Add transaction';
    $('saveBtn').textContent = t ? 'Save changes' : 'Save transaction';
    $('desc').value = t?.description || '';
    $('txType').value = t?.type || 'expense';

    categories();

    if (t) $('category').value = t.category;

    $('amt').value = t ? (t.cents / 100).toFixed(2) : '';
    $('date').value = t?.date || dateNow();
    $('formError').textContent = '';

    $('modal').showModal();
    $('desc').focus();
}

// Switch between the overview, history and settings screens.
function changeView(next) {
    view = next;

    const heading = {
        overview: [
            'Overview',
            'Track income, manage expenses and understand your spending.'
        ],
        transactions: [
            'Transactions',
            'Search, filter and manage your financial records.'
        ],
        settings: [
            'Data & settings',
            'Manage your local data and backups.'
        ],
        analytics: ['Monthly Analytics', 'Compare income, expenses and net balance across months.'],
        categoryBudgets: ['Category Budgets', 'Set and monitor a spending limit for each category.'],
        goals: ['Savings Goals', 'Create savings targets and record your progress.'],
        recurring: ['Recurring Expenses', 'Manage repeat payments and record expenses when paid.']
    };

    $('pageTitle').textContent = heading[next][0];
    $('pageSubtitle').textContent = heading[next][1];

    $('summary').classList.toggle('hidden', next !== 'overview');
    $('history').classList.toggle('hidden', !['overview', 'transactions'].includes(next));
    $('settings').classList.toggle('hidden', next !== 'settings');
    $('addBtn').classList.toggle('hidden', !['overview', 'transactions'].includes(next));
    ['analytics', 'categoryBudgets', 'goals', 'recurring'].forEach(id =>
        $(id).classList.toggle('hidden', next !== id)
    );
    render();

    document.querySelectorAll('[data-view]').forEach(b => {
        b.classList.toggle('active', b.dataset.view === next);
        b.setAttribute('aria-current', b.dataset.view === next ? 'page' : 'false');
    });
}

function csvCell(s) {
    let v = String(s);

    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;

    return '"' + v.replaceAll('"', '""') + '"';
}

// Create a CSV file containing all records.
function exportCsv() {
    const csv = [
        'Description,Type,Category,Amount (INR),Date',
        ...txs.map(t => [
            csvCell(t.description),
            csvCell(t.type),
            csvCell(t.category),
            (t.cents / 100).toFixed(2),
            t.date
        ].join(','))
    ].join('\r\n');

    const url = URL.createObjectURL(new Blob(
        ['\ufeff' + csv],
        { type: 'text/csv;charset=utf-8' }
    ));

    const a = document.createElement('a');

    a.href = url;
    a.download = 'expense-tracker-' + dateNow() + '.csv';
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('CSV export prepared');
}

// ---------- Financial planning helpers ----------

function moneyInput(id, allowZero = false) {
    const input = $(id);
    if (input.value.trim() === '') return null;

    const amount = Math.round(Number(input.value) * 100);
    return Number.isSafeInteger(amount) &&
        amount >= (allowZero ? 0 : 1) &&
        amount <= 100000000000 ? amount : null;
}

function newId() {
    return globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
}

function shiftMonth(month, offset) {
    const [year, number] = month.split('-').map(Number);
    const date = new Date(year, number - 1 + offset, 1);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function monthLabel(month, short = false) {
    return new Date(month + '-01T12:00:00').toLocaleDateString('en-IN', {
        month: short ? 'short' : 'long',
        year: short ? '2-digit' : 'numeric'
    });
}

function addDays(date, days) {
    const d = new Date(date + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return [
        d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0')
    ].join('-');
}

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const d = new Date(year, month - 1, day, 12);
    return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function statCard(label, value, tone = '') {
    const card = node('div', 'analytics-stat');
    card.append(node('span', 'stat-label', label), node('strong', tone, value));
    return card;
}

function actionButton(label, handler, className = 'action') {
    const button = node('button', className, label);
    button.type = 'button';
    button.onclick = handler;
    return button;
}

function progressBar(percent, label) {
    const track = node('div', 'budget-track');
    const fill = node('div', 'budget-fill');
    const capped = Math.max(0, Math.min(percent, 100));
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(capped));
    track.setAttribute('aria-valuetext', percent.toFixed(1) + '%');
    fill.style.width = capped + '%';
    track.append(fill);
    return track;
}

function badge(text, status) {
    return node('span', 'plan-badge ' + status, text);
}

// Demonstration records make the analytics page meaningful on the first run.
function historicalSeed() {
    const history = [
        [22000, 6000, 5500],
        [25000, 6500, 6100],
        [22500, 6500, 7200],
        [28000, 6500, 4500],
        [26500, 6500, 6800]
    ];

    return history.flatMap((record, i) => {
        const month = shiftMonth(monthNow(), i - 5);
        return [
            ['Salary', 'income', 'Salary', record[0], '01'],
            ['Room rent', 'expense', 'Housing', record[1], '03'],
            ['Monthly groceries and essentials', 'expense', 'Food', record[2], '15']
        ].map((t, j) => ({
            id: 'history-' + i + '-' + j,
            description: t[0],
            type: t[1],
            category: t[2],
            cents: t[3] * 100,
            date: month + '-' + t[4]
        }));
    });
}

function seedPlans() {
    monthlyBudgets = { [monthNow()]: 1500000 };
    categoryBudgets = {
        [monthNow()]: {
            Housing: 800000, Food: 400000, Transport: 200000,
            Shopping: 50000
        }
    };
    goals = [
        { id: 'goal-laptop', name: 'New laptop', target: 5000000, saved: 2000000 },
        { id: 'goal-emergency', name: 'Emergency fund', target: 2000000, saved: 450000 },
        { id: 'goal-trip', name: 'College trip', target: 800000, saved: 800000 }
    ];
    recurring = [
        { id: 'rec-internet', name: 'Internet bill', cents: 59900, category: 'Other expense',
            frequency: 'monthly', due: dateNow(), anchor: Number(dateNow().slice(-2)) },
        { id: 'rec-rent', name: 'Room rent', cents: 650000, category: 'Housing',
            frequency: 'monthly', due: shiftMonth(monthNow(), 1) + '-03', anchor: 3 },
        { id: 'rec-travel', name: 'Weekly travel pass', cents: 25000, category: 'Transport',
            frequency: 'weekly', due: addDays(dateNow(), 3), anchor: 1 }
    ];
}

// ---------- Monthly analytics ----------

function monthTotals(month) {
    return txs.filter(t => t.date.startsWith(month + '-')).reduce((sum, t) => {
        sum[t.type] += t.cents;
        return sum;
    }, { income: 0, expense: 0 });
}

function renderAnalytics() {
    const end = $('analyticsMonth').value || monthNow();
    const months = Array.from({ length: 6 }, (_, i) => {
        const month = shiftMonth(end, i - 5);
        return { month, ...monthTotals(month) };
    });

    const income = months.reduce((sum, m) => sum + m.income, 0);
    const expense = months.reduce((sum, m) => sum + m.expense, 0);
    $('analyticsSummary').replaceChildren(
        statCard('Six-month income', currency(income), 'positive'),
        statCard('Six-month expenses', currency(expense), 'negative'),
        statCard('Net balance', currency(income - expense), income >= expense ? 'positive' : 'negative')
    );

    const peak = Math.max(10000, ...months.flatMap(m => [m.income, m.expense]));
    // A rounded maximum gives the chart readable, comparable scales.
    const unit = Math.pow(10, Math.floor(Math.log10(peak)));
    const maximum = Math.ceil(peak / unit) * unit;
    const axis = node('div', 'chart-axis');
    for (let i = 4; i >= 0; i--) {
        axis.append(node('span', '', currency(Math.round(maximum * i / 4))));
    }

    const groups = node('div', 'month-groups');
    $('analyticsRows').replaceChildren();
    months.forEach(m => {
        const label = monthLabel(m.month, true);
        const group = node('div', 'month-group');
        const bars = node('div', 'month-bars');

        ['income', 'expense'].forEach(type => {
            const bar = node('div', 'monthly-bar ' + type);
            bar.style.height = m[type] / maximum * 100 + '%';
            bar.title = label + ' ' + type + ': ' + currency(m[type]);
            bar.setAttribute('role', 'img');
            bar.setAttribute('aria-label', bar.title);
            bars.append(bar);
        });

        group.append(bars, node('span', '', label));
        groups.append(group);
        const row = node('tr');
        const net = m.income - m.expense;
        row.append(
            node('td', '', monthLabel(m.month)),
            node('td', 'positive', currency(m.income)),
            node('td', 'negative', currency(m.expense)),
            node('td', net >= 0 ? 'positive' : 'negative', currency(net))
        );
        $('analyticsRows').append(row);
    });

    $('monthlyChart').replaceChildren(axis, groups);
}

// ---------- Category-wise budgets ----------

function categoryStatus(used, limit) {
    if (!limit) return ['No limit', 'unset'];
    if (used > limit) return ['Over budget', 'over'];
    if (used >= limit) return ['Limit reached', 'warning'];
    if (used >= limit * .8) return ['Near limit', 'warning'];
    return ['Within budget', 'good'];
}

function renderCategoryBudgets() {
    const month = $('categoryMonth').value || monthNow();
    const limits = categoryBudgets[month] || {};
    const spending = {};
    txs.filter(t => t.type === 'expense' && t.date.startsWith(month + '-'))
        .forEach(t => spending[t.category] = (spending[t.category] || 0) + t.cents);

    const totalLimits = Object.values(limits).reduce((sum, amount) => sum + amount, 0);
    const trackedSpend = Object.keys(limits).reduce((sum, c) => sum + (spending[c] || 0), 0);
    const overCount = Object.keys(limits).filter(c => (spending[c] || 0) > limits[c]).length;

    $('categorySummary').replaceChildren(
        statCard('Categories with limits', Object.keys(limits).length + ' / ' + categoryMap.expense.length),
        statCard('Spent in limited categories', currency(trackedSpend) + ' / ' + currency(totalLimits)),
        statCard('Over budget', String(overCount), overCount ? 'negative' : 'positive')
    );

    $('categoryCards').replaceChildren();
    categoryMap.expense.forEach(category => {
        const spent = spending[category] || 0;
        const limit = limits[category] || 0;
        const [message, status] = categoryStatus(spent, limit);
        const card = node('article', 'panel plan-card');
        card.dataset.status = status;
        const head = node('div', 'plan-head');
        head.append(node('h3', '', category), badge(message, status));
        const detail = node('div', 'plan-details');
        detail.append(
            node('span', '', limit ? 'Limit: ' + currency(limit) : 'No spending limit set'),
            node('span', status === 'over' ? 'negative' : '',
                limit ? (spent > limit ? 'Over by ' : 'Remaining: ') + currency(Math.abs(limit - spent)) : '')
        );
        const actions = node('div', 'plan-actions');
        actions.append(actionButton(limit ? 'Edit limit' : 'Set limit', () => openCategoryDialog(category)));
        card.append(head, node('div', 'plan-amount', currency(spent)), detail,
            progressBar(limit ? spent / limit * 100 : 0, category + ' spending limit'), actions);
        $('categoryCards').append(card);
    });
}

let editingCategory = null;

function openCategoryDialog(category) {
    editingCategory = category;
    const month = $('categoryMonth').value || monthNow();
    const limit = categoryBudgets[month]?.[category];
    $('categoryDialogTitle').textContent = (limit ? 'Edit ' : 'Set ') + category + ' budget';
    $('categoryDialogMonth').textContent = monthLabel(month);
    $('categoryLimit').value = limit ? (limit / 100).toFixed(2) : '';
    $('removeCategoryLimit').classList.toggle('hidden', !limit);
    $('categoryError').textContent = '';
    $('categoryDialog').showModal();
}

function saveCategoryLimit(event) {
    event.preventDefault();
    const limit = moneyInput('categoryLimit');
    if (limit === null) {
        $('categoryError').textContent = 'Enter a positive spending limit.';
        return;
    }
    const month = $('categoryMonth').value || monthNow();
    categoryBudgets[month] ||= {};
    categoryBudgets[month][editingCategory] = limit;
    $('categoryDialog').close();
    if (savePreferences()) notify('Category budget saved');
    renderCategoryBudgets();
}

// ---------- Savings goals ----------

let editingGoal = null;
let contributingGoal = null;

function renderGoals() {
    const target = goals.reduce((sum, g) => sum + g.target, 0);
    const saved = goals.reduce((sum, g) => sum + g.saved, 0);
    const completed = goals.filter(g => g.saved >= g.target).length;
    $('goalSummary').replaceChildren(
        statCard('Total targets', currency(target)),
        statCard('Total saved', currency(saved), 'positive'),
        statCard('Completed goals', completed + ' / ' + goals.length)
    );
    $('goalCards').replaceChildren();
    $('goalsEmpty').classList.toggle('hidden', goals.length > 0);

    goals.forEach(goal => {
        const done = goal.saved >= goal.target;
        const percent = goal.saved / goal.target * 100;
        const card = node('article', 'panel plan-card');
        const head = node('div', 'plan-head');
        head.append(node('h3', '', goal.name), badge(done ? 'Completed' : percent.toFixed(1) + '% saved', done ? 'good' : 'unset'));
        const detail = node('div', 'plan-details');
        detail.append(node('span', '', 'Target: ' + currency(goal.target)),
            node('span', '', 'Remaining: ' + currency(goal.target - goal.saved)));
        const actions = node('div', 'plan-actions');
        const add = actionButton('+ Add savings', () => openContribution(goal), 'primary');
        add.disabled = done;
        actions.append(add, actionButton('Edit', () => openGoal(goal)),
            actionButton('Delete', () => {
                if (!confirm('Delete this savings goal?')) return;
                goals = goals.filter(g => g.id !== goal.id);
                if (savePreferences()) notify('Goal deleted');
                renderGoals();
            }, 'action delete'));
        card.append(head, node('div', 'plan-amount positive', currency(goal.saved)), detail,
            progressBar(percent, goal.name + ' savings progress'), actions);
        $('goalCards').append(card);
    });
}

function openGoal(goal = null) {
    editingGoal = goal?.id || null;
    $('goalDialogTitle').textContent = goal ? 'Edit savings goal' : 'New savings goal';
    $('goalName').value = goal?.name || '';
    $('goalTarget').value = goal ? (goal.target / 100).toFixed(2) : '';
    $('goalSaved').value = goal ? (goal.saved / 100).toFixed(2) : '0';
    $('goalError').textContent = '';
    $('goalDialog').showModal();
}

function saveGoal(event) {
    event.preventDefault();
    const name = $('goalName').value.trim();
    const target = moneyInput('goalTarget');
    const saved = moneyInput('goalSaved', true);
    if (!name || target === null || saved === null || saved > target) {
        $('goalError').textContent = 'Enter a goal name, a positive target, and savings within that target.';
        return;
    }
    const goal = { id: editingGoal || newId(), name, target, saved };
    if (editingGoal) goals = goals.map(g => g.id === editingGoal ? goal : g);
    else goals.push(goal);
    $('goalDialog').close();
    if (savePreferences()) notify('Savings goal saved');
    renderGoals();
}

function openContribution(goal) {
    contributingGoal = goal.id;
    $('contributeGoalName').textContent = goal.name + ' · Remaining ' + currency(goal.target - goal.saved);
    $('contributeAmount').value = '';
    $('contributeAmount').max = String((goal.target - goal.saved) / 100);
    $('contributeError').textContent = '';
    $('contributeDialog').showModal();
}

function addContribution(event) {
    event.preventDefault();
    const amount = moneyInput('contributeAmount');
    const goal = goals.find(g => g.id === contributingGoal);
    if (!goal || amount === null || goal.saved + amount > goal.target) {
        $('contributeError').textContent = 'Enter an amount up to the remaining savings target.';
        return;
    }
    goal.saved += amount;
    $('contributeDialog').close();
    if (savePreferences()) notify('Savings added');
    renderGoals();
}

// ---------- Recurring expenses ----------

let editingRecurring = null;

function nextDueDate(schedule) {
    if (schedule.frequency === 'weekly') return addDays(schedule.due, 7);
    const month = shiftMonth(schedule.due.slice(0, 7), 1);
    const [year, number] = month.split('-').map(Number);
    const lastDay = new Date(year, number, 0).getDate();
    // A monthly payment scheduled on day 31 moves to the last day of shorter months.
    return month + '-' + String(Math.min(schedule.anchor, lastDay)).padStart(2, '0');
}

function renderRecurring() {
    const now = dateNow();
    const due = recurring.filter(r => r.due <= now);
    const dueTotal = due.reduce((sum, r) => sum + r.cents, 0);
    const estimate = recurring.reduce((sum, r) => sum +
        (r.frequency === 'weekly' ? Math.round(r.cents * 52 / 12) : r.cents), 0);
    $('recurringSummary').replaceChildren(
        statCard('Active schedules', String(recurring.length)),
        statCard('Due now (next payments)', currency(dueTotal), dueTotal ? 'negative' : ''),
        statCard('Estimated monthly cost', currency(estimate))
    );
    $('recurringList').replaceChildren();
    $('recurringEmpty').classList.toggle('hidden', recurring.length > 0);

    recurring.slice().sort((a, b) => a.due.localeCompare(b.due)).forEach(schedule => {
        const item = node('article', 'recurring-item');
        const name = node('div', 'recurring-name');
        name.append(node('h3', '', schedule.name),
            node('p', '', schedule.category + ' · ' + (schedule.frequency === 'weekly' ? 'Weekly' : 'Monthly')),
            node('strong', 'plan-amount', currency(schedule.cents)));
        const date = node('div', 'recurring-date');
        date.append(node('span', '', 'Next payment'), node('strong', '', formatDate(schedule.due)),
            badge(schedule.due < now ? 'Overdue' : schedule.due === now ? 'Due today' : 'Upcoming',
                schedule.due < now ? 'over' : schedule.due === now ? 'warning' : 'good'));
        const actions = node('div', 'plan-actions recurring-actions');
        const pay = actionButton('Record payment', () => recordPayment(schedule.id), 'primary');
        pay.disabled = schedule.due > now;
        actions.append(pay,
            actionButton('Edit', () => openRecurring(schedule)),
            actionButton('Delete', () => {
                if (!confirm('Remove this recurring schedule? Recorded payments will remain.')) return;
                recurring = recurring.filter(r => r.id !== schedule.id);
                if (savePreferences()) notify('Schedule removed');
                renderRecurring();
            }, 'action delete'));
        item.append(name, date, actions);
        $('recurringList').append(item);
    });
}

function openRecurring(schedule = null) {
    editingRecurring = schedule?.id || null;
    $('recurringDialogTitle').textContent = schedule ? 'Edit recurring expense' : 'Add recurring expense';
    $('recurringName').value = schedule?.name || '';
    $('recurringAmount').value = schedule ? (schedule.cents / 100).toFixed(2) : '';
    $('recurringCategory').value = schedule?.category || 'Other expense';
    $('recurringFrequency').value = schedule?.frequency || 'monthly';
    $('recurringDue').value = schedule?.due || dateNow();
    $('recurringError').textContent = '';
    $('recurringDialog').showModal();
}

function saveRecurring(event) {
    event.preventDefault();
    const name = $('recurringName').value.trim();
    const cents = moneyInput('recurringAmount');
    const category = $('recurringCategory').value;
    const frequency = $('recurringFrequency').value;
    const due = $('recurringDue').value;
    if (!name || cents === null || !categoryMap.expense.includes(category) ||
        !['weekly', 'monthly'].includes(frequency) || !validDate(due)) {
        $('recurringError').textContent = 'Enter a name, positive amount, category, frequency and valid due date.';
        return;
    }

    const old = recurring.find(r => r.id === editingRecurring);
    const schedule = {
        id: editingRecurring || newId(), name, cents, category, frequency, due,
        anchor: old && old.due === due && old.frequency === frequency ? old.anchor : Number(due.slice(-2))
    };
    if (editingRecurring) recurring = recurring.map(r => r.id === editingRecurring ? schedule : r);
    else recurring.push(schedule);
    $('recurringDialog').close();
    if (savePreferences()) notify('Recurring expense saved');
    renderRecurring();
}

function recordPayment(id) {
    const schedule = recurring.find(r => r.id === id);
    if (!schedule || schedule.due > dateNow()) return;
    if (!confirm('Record ' + currency(schedule.cents) + ' for ' + schedule.name +
        ' as paid today and advance the schedule?')) return;

    // The occurrence-specific identifier prevents a due date being recorded twice.
    const paymentId = 'payment-' + schedule.id + '-' + schedule.due;
    if (!txs.some(t => t.id === paymentId)) {
        txs.push({
            id: paymentId, description: schedule.name, type: 'expense',
            category: schedule.category, cents: schedule.cents, date: dateNow()
        });
    }
    schedule.due = nextDueDate(schedule);
    // Transactions and the new due date are stored together in a single record.
    persist();
    render();
    if (storageOK) notify('Payment recorded and next due date updated');
}

function bindPlanningControls() {
    $('analyticsMonth').value = monthNow();
    $('categoryMonth').value = monthNow();
    $('analyticsMonth').onchange = () => {
        $('analyticsMonth').value ||= monthNow();
        renderAnalytics();
    };
    $('categoryMonth').onchange = () => {
        $('categoryMonth').value ||= monthNow();
        renderCategoryBudgets();
    };
    $('categoryForm').onsubmit = saveCategoryLimit;
    $('removeCategoryLimit').onclick = () => {
        const month = $('categoryMonth').value || monthNow();
        if (categoryBudgets[month]) delete categoryBudgets[month][editingCategory];
        $('categoryDialog').close();
        if (savePreferences()) notify('Category limit removed');
        renderCategoryBudgets();
    };
    $('newGoal').onclick = () => openGoal();
    $('goalForm').onsubmit = saveGoal;
    $('contributeForm').onsubmit = addContribution;
    categoryMap.expense.forEach(c => $('recurringCategory').append(new Option(c, c)));
    $('newRecurring').onclick = () => openRecurring();
    $('recurringForm').onsubmit = saveRecurring;
    document.querySelectorAll('[data-close]').forEach(button =>
        button.onclick = () => $(button.dataset.close).close());
}


// Start the app and register its event listeners.
initialize();
applyTheme();
bindPlanningControls();
$('budgetMonth').value = selectedBudgetMonth;

$('themeToggle').addEventListener('click', changeTheme);

$('budgetMonth').addEventListener('change', () => {
    selectedBudgetMonth = $('budgetMonth').value || monthNow();
    $('budgetMonth').value = selectedBudgetMonth;
    renderBudget();
});

$('editBudget').onclick = openBudgetDialog;
$('closeBudget').onclick = () => $('budgetDialog').close();

$('budgetForm').addEventListener('submit', event => {
    event.preventDefault();

    const amount = Math.round(Number($('budgetAmount').value) * 100);

    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100000000000) {
        $('budgetError').textContent = 'Enter a valid positive budget amount.';
        return;
    }

    monthlyBudgets[selectedBudgetMonth] = amount;
    $('budgetDialog').close();
    renderBudget();

    if (savePreferences()) notify('Monthly budget saved');
});

$('removeBudget').onclick = () => {
    delete monthlyBudgets[selectedBudgetMonth];
    $('budgetDialog').close();
    renderBudget();

    if (savePreferences()) notify('Budget removed');
};

$('todayLabel').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
});

Object.values(categoryMap).flat().forEach(c =>
    $('catFilter').append(new Option(c, c))
);

categories();
render();

$('txType').addEventListener('change', categories);
$('addBtn').onclick = () => openModal();

$('closeModal').onclick = $('cancelModal').onclick = () => $('modal').close();

$('txForm').addEventListener('submit', e => {
    e.preventDefault();

    const description = $('desc').value.trim(),
        type = $('txType').value,
        category = $('category').value,
        date = $('date').value,
        cents = Math.round(Number($('amt').value) * 100);

    if (
        !description ||
        !Number.isSafeInteger(cents) ||
        cents <= 0 ||
        cents > 100000000000 ||
        !date ||
        !categoryMap[type]?.includes(category)
    ) {
        $('formError').textContent =
            'Enter a description, valid date, category and positive amount.';

        return;
    }

    const t = {
        id: editing || globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random(),
        description,
        type,
        category,
        cents,
        date
    };

    if (editing) txs = txs.map(x => x.id === editing ? t : x);
    else txs.push(t);

    persist();
    $('modal').close();
    render();

    if (storageOK) notify(editing ? 'Transaction updated' : 'Transaction added');
});

['search', 'typeFilter', 'catFilter', 'monthFilter'].forEach(id =>
    $(id).addEventListener('input', renderTable)
);

document.querySelectorAll('[data-view]').forEach(b =>
    b.onclick = () => changeView(b.dataset.view)
);

$('exportBtn').onclick = $('settingsExport').onclick = exportCsv;

$('restoreDemo').onclick = () => {
    if (confirm('Replace all transactions and plans with demonstration data?')) {
        txs = [...historicalSeed(), ...seed()];
        seedPlans();
        isSample = true;
        persist();
        render();

        if (storageOK) notify('Sample data restored');
    }
};

$('clearData').onclick = () => {
    if (confirm('Permanently remove transactions, budgets, savings goals and schedules?')) {
        txs = [];
        monthlyBudgets = {};
        categoryBudgets = {};
        goals = [];
        recurring = [];
        isSample = false;
        persist();
        render();

        if (storageOK) notify('All transactions cleared');
    }
};
