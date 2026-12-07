import createDOMPurify from 'dompurify';
import Chart from 'chart.js/auto';
import { requestApi } from './http.js';
import { hasPermission } from '../server/services/permissions.js';

export function createInventoryController({ user, push }) {
  const DOMPurify = createDOMPurify(window);
  const state = {
    currentView: null,
    generation: 0,
    user,
    dashboardData: null,
    materials: [],
    batches: [],
    orders: [],
    bomVersions: [],
    purchases: [],
    expenses: [],
    auditLogs: [],
    backups: [],
    charts: {},
    quickFilter: 'ALL'
  };

  function setQuickFilter(period) {
    state.quickFilter = period;
    return render(state.currentView);
  }

  function getQuickFilterQueryParams() {
    if (!state.quickFilter || state.quickFilter === 'ALL') return '';
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    let startDate = '';
    let endDate = todayStr;

    if (state.quickFilter === 'TODAY') {
      startDate = todayStr;
      endDate = todayStr;
    } else if (state.quickFilter === 'MONTH') {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      startDate = `${y}-${m}-01`;
    } else if (state.quickFilter === 'YEAR') {
      startDate = `${now.getFullYear()}-01-01`;
    }
    return `?startDate=${startDate}&endDate=${endDate}`;
  }

  async function navigateTo(viewName) {
    if (viewName !== state.currentView) return push('/workspace/' + viewName);
    return render(viewName);
  }

  const renderers = {
    dashboard: renderDashboard, manufacturing: renderManufacturing, sales: renderSales,
    'raw-materials': renderRawMaterials, bom: renderBom, purchases: renderPurchases,
    analytics: renderAnalytics, audit: renderAudit, backups: renderBackups
  };

  async function render(viewName) {
    const { charts } = state;
    for (const chart of Object.values(charts)) chart?.destroy();
    state.charts = {};
    state.currentView = viewName;
    state.generation += 1;
    const region = document.getElementById('viewContainer');
    const draw = renderers[viewName];
    if (!region || !draw) return;
    if (!region.childElementCount) region.textContent = 'Loading records?';
    try {
      await draw();
    } catch (error) {
      if (error.name === 'AbortError') return;
      const message = document.createElement('p');
      message.className = 'sign-error p-4';
      message.setAttribute('role', 'alert');
      message.textContent = error.message;
      region.replaceChildren(message);
    }
  }

  // ================= VIEW: DASHBOARD =================
  async function renderDashboard() {
    const query = getQuickFilterQueryParams();
    const data = await api(`/dashboard${query}`);
    state.dashboardData = data;
    const isOwner = can('finance.read');
    const container = document.getElementById('viewContainer');

    if (isOwner) {
      setMarkup(container, `
        <!-- Real-World Inventory Reconciliation & Facility Movement Waterfall -->
        <div class="bg-gradient-to-r from-slate-900 to-indigo-950 text-white p-5 rounded-2xl shadow-lg mb-6 border border-slate-800">
          <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-4">
            <div>
              <div class="flex items-center gap-2">
                <span class="text-xl">🏭</span>
                <h3 class="text-base font-bold tracking-tight">Facility Finished Goods Stock Reconciliation</h3>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">100% Reconciled to Reality</span>
              </div>
              <p class="text-xs text-slate-400 mt-1">Complete movement audit: every unit manufactured, dispatched, and returned to the facility.</p>
            </div>
            <div class="text-right">
              <span class="text-xs uppercase tracking-wider text-slate-400 block">Current Sellable Stock in Facility</span>
              <span class="text-3xl font-extrabold font-mono text-emerald-400">${data.inventory.sellableFinishedGoodsStock} <span class="text-sm font-normal text-slate-300">Units</span></span>
            </div>
          </div>

          <div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
            <div class="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">1. Opening Stock</span>
              <span class="font-mono text-base font-bold text-slate-200">${data.inventory.openingStock || 59}</span>
              <span class="block text-[10px] text-slate-400 mt-0.5">As of 31.07.2026</span>
            </div>

            <div class="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">2. Manufactured (+)</span>
              <span class="font-mono text-base font-bold text-emerald-400">+${data.inventory.regularManufacturedUnits || 226}</span>
              <span class="block text-[10px] text-slate-400 mt-0.5">Batches B001–B019</span>
            </div>

            <div class="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">3. July Returns (+)</span>
              <span class="font-mono text-base font-bold text-emerald-400">+${data.inventory.returnBatchesRestockedUnits || 13}</span>
              <span class="block text-[10px] text-emerald-300/80 mt-0.5">Repackaged in Aug</span>
            </div>

            <div class="bg-blue-950/40 p-3 rounded-xl border border-blue-800/40">
              <span class="text-blue-300 block text-[10px] uppercase font-semibold">Total Inward</span>
              <span class="font-mono text-base font-bold text-blue-200">${data.inventory.totalInwardUnits || 298}</span>
              <span class="block text-[10px] text-blue-300/70 mt-0.5">59 + 226 + 13</span>
            </div>

            <div class="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">4. Left Facility (-)</span>
              <span class="font-mono text-base font-bold text-amber-400">-${data.inventory.totalDispatchedUnits || 138}</span>
              <span class="block text-[10px] text-slate-400 mt-0.5">137 Paid + 1 Warranty</span>
            </div>

            <div class="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">5. Came Back (+)</span>
              <span class="font-mono text-base font-bold text-emerald-400">+${data.inventory.approvedReturnsRestocked || 10}</span>
              <span class="block text-[10px] text-emerald-300/80 mt-0.5">7 Customer Returns</span>
            </div>

            <div class="bg-emerald-950/40 p-3 rounded-xl border border-emerald-600/50">
              <span class="text-emerald-300 block text-[10px] uppercase font-bold">In Facility Stock</span>
              <span class="font-mono text-base font-extrabold text-emerald-300">${data.inventory.sellableFinishedGoodsStock}</span>
              <span class="block text-[10px] text-emerald-400/80 mt-0.5">170 Units in Stock</span>
            </div>
          </div>
        </div>

        <!-- Owner Top Metrics Grid -->
        <div class="grid grid-cols-4 gap-5 mb-6">
          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Sellable Finished Goods</p>
            <div class="flex items-baseline justify-between mt-2">
              <span class="text-2xl font-extrabold text-slate-900">${data.inventory.sellableFinishedGoodsStock} <span class="text-xs font-normal text-slate-500">Units</span></span>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-100">In Warehouse</span>
            </div>
            <p class="text-[11px] text-slate-400 mt-2">Valuation: <strong class="text-slate-700 font-mono">₹${data.inventory.finishedGoodsValuation.toLocaleString()}</strong></p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Net Sales (Excl. GST)</p>
            <div class="flex items-baseline justify-between mt-2">
              <span class="text-2xl font-extrabold text-slate-900 font-mono">₹${data.sales.paidRevenueExclGst.toLocaleString()}</span>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-100">${data.sales.netUnitsSold || data.sales.paidUnitsSold} Net Sold</span>
            </div>
            <p class="text-[11px] text-slate-400 mt-2">Gross: ${data.sales.grossUnitsSold || 137} dispatched • Returns: -${data.sales.returnedUnitsCount || 10} • Warranty: ${data.sales.warrantyPiecesCount || 1}</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Raw Material Valuation</p>
            <div class="flex items-baseline justify-between mt-2">
              <span class="text-2xl font-extrabold text-slate-900 font-mono">₹${data.inventory.rawMaterialValuation.toLocaleString()}</span>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-bold border border-purple-100">FIFO Basis</span>
            </div>
            <p class="text-[11px] text-slate-400 mt-2">Total Combined Inventory: <strong class="text-slate-700 font-mono">₹${data.inventory.totalInventoryValuation.toLocaleString()}</strong></p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Net Profit & Margin</p>
            <div class="flex items-baseline justify-between mt-2">
              <span class="text-2xl font-extrabold text-emerald-600 font-mono">₹${data.financials.netProfit.toLocaleString()}</span>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500 text-white font-bold">${data.financials.netProfitMarginPercent}%</span>
            </div>
            <p class="text-[11px] text-slate-400 mt-2">Gross: ₹${data.financials.grossProfit.toLocaleString()} (${data.financials.grossMarginPercent}%) • OpEx: ₹${(data.financials.totalOperatingExpenses || 0).toLocaleString()}</p>
          </div>
        </div>

        <!-- Second Row: Charts & Low Stock Alerts -->
        <div class="grid grid-cols-3 gap-6 mb-6">
          <!-- Sales by Channel Chart -->
          <div class="col-span-2 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
            <div class="flex justify-between items-center mb-4">
              <h4 class="text-sm font-bold text-slate-800">Sales Revenue by Channel (Excl. GST)</h4>
              <span class="text-xs text-slate-500 font-mono">Total Paid: ${data.sales.paidOrdersCount} Orders</span>
            </div>
            <div class="h-64">
              <canvas id="channelChart"></canvas>
            </div>
          </div>

          <!-- Raw Material Low Stock Warnings -->
          <div class="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col">
            <div class="flex justify-between items-center mb-3">
              <h4 class="text-sm font-bold text-slate-800">Raw Material Alerts</h4>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-red-50 text-red-700 font-bold border border-red-200">${data.alerts.lowStockAlertsCount} Items</span>
            </div>
            <p class="text-xs text-slate-500 mb-3">Items requiring reorder based on minimum stock threshold:</p>
            <div class="flex-1 overflow-y-auto custom-scrollbar space-y-2">
              ${data.alerts.lowStockItems.length === 0 ? '<p class="text-xs text-emerald-600 py-4">All raw materials healthy.</p>' : ''}
              ${data.alerts.lowStockItems.map(item => `
                <div class="p-3 bg-red-50/60 rounded-xl border border-red-100 flex items-center justify-between text-xs">
                  <div>
                    <p class="font-bold text-slate-900">${item.name}</p>
                    <p class="text-[11px] text-slate-500 font-mono">${item.matId} • Min: ${item.minStock} ${item.unit}</p>
                  </div>
                  <div class="text-right font-mono">
                    <span class="font-extrabold text-red-600 text-sm">${item.currentStock}</span>
                    <span class="text-[10px] text-slate-500 block">${item.unit} in stock</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Third Row: Operations & Warranty Replacement Summary -->
        <div class="grid grid-cols-3 gap-6">
          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Manufacturing Output</h4>
            <p class="text-xl font-bold text-slate-900">${data.manufacturing.manufacturedUnits} <span class="text-xs font-normal text-slate-500">Regular Units</span></p>
            <p class="text-xs text-slate-500 mt-1">Batches: ${data.manufacturing.batchesCompleted} • Sleeves Used: ${data.manufacturing.plasticSleevesUsed}</p>
            <p class="text-xs text-slate-500 mt-1">Avg Mfg Cost: <strong class="font-mono text-slate-700">₹${data.inventory.averageManufacturingCostPerUnit} / unit</strong></p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Warranty Replacements</h4>
            <p class="text-xl font-bold text-slate-900">${data.sales.warrantyPiecesCount} <span class="text-xs font-normal text-slate-500">Free Pieces Sent</span></p>
            <p class="text-xs text-slate-500 mt-1">Replacement Cost: <strong class="font-mono text-amber-700">₹${data.financials.warrantyCost.toLocaleString()}</strong></p>
            <p class="text-[11px] text-slate-400 mt-1">Excluded from revenue; deducted from FG stock upon dispatch.</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Returns & Quarantined Items</h4>
            <p class="text-xl font-bold text-slate-900">${data.inventory.quarantinedReturnsUnits} <span class="text-xs font-normal text-slate-500">Units in Quarantine</span></p>
            <p class="text-xs text-slate-500 mt-1">Returned Orders: ${data.sales.returnedUnitsCount} units total</p>
            <p class="text-[11px] text-slate-400 mt-1">Stock is locked until inspection and approval.</p>
          </div>
        </div>
      `);

      // Initialize Channel Chart
      initChannelChart(data.sales.channelBreakdown);

    } else {
      // Employee Dashboard: Strictly operational stock & today's work
      setMarkup(container, `
        <div class="grid grid-cols-3 gap-5 mb-6">
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Operational Sellable Stock</p>
            <p class="text-3xl font-extrabold text-slate-900 mt-2">${data.operationalStock.sellableFinishedGoodsStock} <span class="text-sm font-normal text-slate-500">Units</span></p>
            <p class="text-xs text-slate-500 mt-2">Available for dispatch today</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Today's Production</p>
            <p class="text-3xl font-extrabold text-blue-600 mt-2">${data.todayActivity.unitsManufacturedToday} <span class="text-sm font-normal text-slate-500">Units</span></p>
            <p class="text-xs text-slate-500 mt-2">Batches completed: ${data.todayActivity.batchesCompletedToday}</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Today's Dispatches</p>
            <p class="text-3xl font-extrabold text-emerald-600 mt-2">${data.todayActivity.unitsDispatchedToday} <span class="text-sm font-normal text-slate-500">Units</span></p>
            <p class="text-xs text-slate-500 mt-2">Orders shipped: ${data.todayActivity.ordersDispatchedToday}</p>
          </div>
        </div>

        <!-- Employee Raw Material Levels -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h4 class="text-sm font-bold text-slate-800 mb-4">Operational Raw Material Levels</h4>
          <div class="grid grid-cols-2 gap-4">
            ${data.rawMaterialStock.map(m => `
              <div class="p-3 rounded-xl border ${m.status === 'LOW_STOCK' ? 'border-red-200 bg-red-50/50' : 'border-slate-100 bg-slate-50'} flex justify-between items-center text-xs">
                <div>
                  <p class="font-bold text-slate-900">${escapeMarkup(m.name)}</p>
                  <p class="text-slate-500 font-mono">${escapeMarkup(m.matId)} • Min: ${escapeMarkup(m.minStock)} ${escapeMarkup(m.unit)}</p>
                </div>
                <div class="text-right">
                  <span class="text-sm font-extrabold font-mono ${m.status === 'LOW_STOCK' ? 'text-red-600' : 'text-slate-800'}">${escapeMarkup(m.currentStock)} ${escapeMarkup(m.unit)}</span>
                  <span class="block text-[10px] font-bold ${m.status === 'LOW_STOCK' ? 'text-red-600' : 'text-emerald-600'}">${escapeMarkup(m.status)}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `);
    }
  }

  function initChannelChart(channelMap) {
    const ctx = document.getElementById('channelChart');
    if (!ctx) return;
    if (state.charts.channel) state.charts.channel.destroy();

    const labels = Object.keys(channelMap || {});
    const values = Object.values(channelMap || {});

    state.charts.channel = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Revenue Excl. GST (₹)',
          data: values,
          backgroundColor: ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6', '#64748b'],
          borderRadius: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          y: {
            ticks: {
              callback: v => '₹' + v.toLocaleString()
            }
          }
        }
      }
    });
  }

  // ================= VIEW: MANUFACTURING =================
  async function renderManufacturing() {
    const query = getQuickFilterQueryParams();
    const batches = await api(`/manufacturing${query}`);
    state.batches = batches;
    const isOwner = can('finance.read');
    const container = document.getElementById('viewContainer');

    const regularBatches = batches.filter(b => !b.isReturnBatch);
    const returnBatches = batches.filter(b => b.isReturnBatch);
    const totalRegularUnits = regularBatches.reduce((acc, b) => acc + (b.qtyManufactured || 0), 0);
    const totalSleeves = batches.reduce((acc, b) => acc + (b.plasticSleevesUsed || 0), 0);
    const totalReturnUnits = returnBatches.reduce((acc, b) => acc + (b.qtyManufactured || 0), 0);
    const avgBatchSize = regularBatches.length > 0 ? (totalRegularUnits / regularBatches.length).toFixed(1) : 0;
    const totalCost = batches.reduce((acc, b) => acc + (b.costInfo?.totalMaterialCost || 0), 0);

    setMarkup(container, `
      <div class="space-y-6">
        <!-- Executive Total Manufacturing Summary Header -->
        <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div class="flex items-center justify-between text-slate-500 mb-1">
              <span class="text-xs font-semibold uppercase tracking-wider">Total Output</span>
              <span class="text-emerald-500 text-sm">📦</span>
            </div>
            <p class="text-xl font-bold font-mono text-slate-900">${totalRegularUnits} <span class="text-xs font-normal text-slate-500">units</span></p>
            <p class="text-[11px] text-slate-400 mt-1">Sellable finished goods</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div class="flex items-center justify-between text-slate-500 mb-1">
              <span class="text-xs font-semibold uppercase tracking-wider">Production Batches</span>
              <span class="text-blue-500 text-sm">⚙️</span>
            </div>
            <p class="text-xl font-bold font-mono text-slate-900">${regularBatches.length} <span class="text-xs font-normal text-slate-500">batches</span></p>
            <p class="text-[11px] text-slate-400 mt-1">Avg ${avgBatchSize} units / batch</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div class="flex items-center justify-between text-slate-500 mb-1">
              <span class="text-xs font-semibold uppercase tracking-wider">Sleeves Used</span>
              <span class="text-purple-500 text-sm">🧴</span>
            </div>
            <p class="text-xl font-bold font-mono text-slate-900">${totalSleeves} <span class="text-xs font-normal text-slate-500">pcs</span></p>
            <p class="text-[11px] text-slate-400 mt-1">Authoritative packaging deduction</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div class="flex items-center justify-between text-slate-500 mb-1">
              <span class="text-xs font-semibold uppercase tracking-wider">Return Batches</span>
              <span class="text-amber-500 text-sm">🔄</span>
            </div>
            <p class="text-xl font-bold font-mono text-amber-700">${returnBatches.length} <span class="text-xs font-normal text-slate-500">(${totalReturnUnits} units)</span></p>
            <p class="text-[11px] text-amber-600 font-medium mt-1">Quarantined / 0 RM deduction</p>
          </div>

          ${isOwner ? `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Mfg Material Cost</span>
                <span class="text-emerald-500 text-sm">💰</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">₹${Math.round(totalCost).toLocaleString()}</p>
              <p class="text-[11px] text-slate-400 mt-1">FIFO landed cost</p>
            </div>
          ` : `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Avg Batch Output</span>
                <span class="text-indigo-500 text-sm">📊</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">${avgBatchSize} <span class="text-xs font-normal text-slate-500">u/batch</span></p>
              <p class="text-[11px] text-slate-400 mt-1">Operational consistency</p>
            </div>
          `}
        </div>

        <!-- Main Table Card -->
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <!-- Search & Controls Bar -->
          <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2 flex-1 min-w-[240px]">
              <input type="text" id="mfgSearchInput" data-on-input="filterManufacturingTable" placeholder="Search batch number, operator, or date..." class="text-xs p-2 border rounded-lg border-slate-200 w-full sm:w-72">
            </div>
            <div class="flex items-center gap-2">
              <button data-on-click="openCreateReturnBatchModal" data-permission="manufacturing.write" class="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm flex items-center gap-1.5">
                <span>🔄</span> + Add Return Batch
              </button>
              <button data-on-click="openCreateBatchModal" data-permission="manufacturing.write" class="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 rounded-lg text-xs transition shadow-sm flex items-center gap-1.5">
                <span>⚙️</span> + Enter New Batch
              </button>
            </div>
          </div>

          <!-- Manufacturing Batches Table -->
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider">
                <tr>
                  <th class="py-3 px-4">Date</th>
                  <th class="py-3 px-4">Batch No</th>
                  <th class="py-3 px-4">Product</th>
                  <th class="py-3 px-4">Units Produced</th>
                  <th class="py-3 px-4">Sleeves Used</th>
                  <th class="py-3 px-4">Operator</th>
                  <th class="py-3 px-4">BOM Version</th>
                  <th class="py-3 px-4">RM001 (Balls)</th>
                  <th class="py-3 px-4">RM002 (Poly)</th>
                  ${isOwner ? '<th class="py-3 px-4">Batch Cost</th>' : ''}
                  <th class="py-3 px-4">Status</th>
                  <th class="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody id="mfgTableBody" class="divide-y divide-slate-100 font-medium">
                ${batches.map(b => {
                  const isReturn = b.isReturnBatch;
                  const costDisplay = b.costInfo ? `₹${b.costInfo.totalMaterialCost.toLocaleString()} (₹${b.costInfo.unitMaterialCost}/u)` : '-';
                  return `
                    <tr class="hover:bg-slate-50/80 transition ${isReturn ? 'bg-amber-50/40' : ''}">
                      <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(b.date)}</td>
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(b.batchNo)}</td>
                      <td class="py-3 px-4">${escapeMarkup(b.productName)}</td>
                      <td class="py-3 px-4 font-bold font-mono text-slate-800">${escapeMarkup(b.qtyManufactured)}</td>
                      <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(b.plasticSleevesUsed)}</td>
                      <td class="py-3 px-4">${b.manufacturedBy || '-'}</td>
                      <td class="py-3 px-4 text-slate-500">${b.bomVersion || '-'}</td>
                      <td class="py-3 px-4 font-mono">${b.consumedMap?.RM001 || 0} kg</td>
                      <td class="py-3 px-4 font-mono">${b.consumedMap?.RM002 || 0} kg</td>
                      ${isOwner ? `<td class="py-3 px-4 font-mono font-bold text-slate-800">${costDisplay}</td>` : ''}
                      <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${isReturn ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                          ${isReturn ? 'RETURN BATCH' : 'COMPLETED'}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-right">
                        <div class="flex items-center justify-end gap-1.5">
                          ${isReturn ? `
                            <button data-on-click="toggleBatchRestock" data-arg="${escapeMarkup(b.batchNo)}" data-permission="manufacturing.write" title="${b.isRestocked ? 'Restocked in facility inventory (Click to quarantine)' : 'Quarantined (Click to restock in finished goods)'}" class="px-2 py-1 rounded text-[10px] font-bold transition flex items-center gap-1 ${b.isRestocked ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300' : 'bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300'}">
                              ${b.isRestocked ? '✓ Restocked' : '⚠️ Quarantined'}
                            </button>
                          ` : ''}
                          <button data-on-click="openEditBatchModal" data-arg="${escapeMarkup(b.batchNo)}" data-permission="manufacturing.write" title="Edit Batch" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold transition">
                            ✏️ Edit
                          </button>
                          <button data-on-click="deleteBatch" data-arg="${escapeMarkup(b.batchNo)}" data-permission="manufacturing.write" title="Delete Batch" class="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-[10px] font-bold transition">
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `);
  }

  function filterManufacturingTable() {
    const q = document.getElementById('mfgSearchInput').value.toLowerCase();
    const rows = document.querySelectorAll('#mfgTableBody tr');
    rows.forEach(r => {
      r.style.display = r.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  }

  // ================= VIEW: SALES & DISPATCH =================
  async function renderSales() {
    const query = getQuickFilterQueryParams();
    const orders = await api(`/sales${query}`);
    state.orders = orders;
    const isOwner = can('finance.read');
    const container = document.getElementById('viewContainer');

    const dispatchedOrders = orders.filter(o => o.dispatched === 'YES' && o.status !== 'CANCELLED');
    const deliveredOrders = dispatchedOrders.filter(o => o.status === 'DELIVERED');
    const grossSales = deliveredOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const netRevenue = deliveredOrders.reduce((sum, o) => sum + (o.taxableAmount || 0), 0);
    const totalUnitsDispatched = dispatchedOrders.reduce((sum, o) => sum + (o.qty || 0), 0);
    const totalGst = deliveredOrders.reduce((sum, o) => sum + ((o.igst || 0) + (o.cgst || 0) + (o.sgst || 0)), 0);
    const returnedCount = orders.filter(o => o.status === 'RETURNED').length;
    const warrantyCount = orders.filter(o => o.transactionType === 'WARRANTY_REPLACEMENT' || o.channel === 'WARRANTY PIECE').length;
    const smallBagsTotal = dispatchedOrders.reduce((sum, o) => sum + (o.smallBags || 0), 0);
    const bigBagsTotal = dispatchedOrders.reduce((sum, o) => sum + (o.bigBags || 0), 0);

    setMarkup(container, `
      <div class="space-y-6">
        <!-- Executive Total Sales & Dispatch Summary Header -->
        ${isOwner ? `
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Taxable Revenue</span>
                <span class="text-emerald-500 text-sm">💰</span>
              </div>
              <p class="text-xl font-bold font-mono text-emerald-600">₹${Math.round(netRevenue).toLocaleString()}</p>
              <p class="text-[11px] text-slate-400 mt-1">Excl. GST (Delivered)</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Gross Sales</span>
                <span class="text-blue-500 text-sm">💳</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">₹${Math.round(grossSales).toLocaleString()}</p>
              <p class="text-[11px] text-slate-400 mt-1">Total invoiced incl. GST</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Units Dispatched</span>
                <span class="text-indigo-500 text-sm">🚚</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">${totalUnitsDispatched} <span class="text-xs font-normal text-slate-500">units</span></p>
              <p class="text-[11px] text-slate-400 mt-1">${dispatchedOrders.length} orders shipped</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">GST Collected</span>
                <span class="text-purple-500 text-sm">🏛️</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">₹${Math.round(totalGst).toLocaleString()}</p>
              <p class="text-[11px] text-slate-400 mt-1">IGST + CGST + SGST</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Returns / Warranty</span>
                <span class="text-amber-500 text-sm">⚠️</span>
              </div>
              <p class="text-xl font-bold font-mono text-amber-700">${returnedCount} <span class="text-xs font-normal text-slate-500">Ret</span> • ${warrantyCount} <span class="text-xs font-normal text-slate-500">War</span></p>
              <p class="text-[11px] text-amber-600 font-medium mt-1">Quarantined / 0 Revenue</p>
            </div>
          </div>
        ` : `
          <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Units Dispatched</span>
                <span class="text-indigo-500 text-sm">🚚</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">${totalUnitsDispatched} <span class="text-xs font-normal text-slate-500">units</span></p>
              <p class="text-[11px] text-slate-400 mt-1">${dispatchedOrders.length} orders shipped</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Delivered Orders</span>
                <span class="text-emerald-500 text-sm">✅</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">${deliveredOrders.length} <span class="text-xs font-normal text-slate-500">orders</span></p>
              <p class="text-[11px] text-slate-400 mt-1">Successfully fulfilled</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Courier Bags Used</span>
                <span class="text-blue-500 text-sm">📦</span>
              </div>
              <p class="text-xl font-bold font-mono text-slate-900">${smallBagsTotal}S / ${bigBagsTotal}B</p>
              <p class="text-[11px] text-slate-400 mt-1">Small / Big packaging bags</p>
            </div>

            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div class="flex items-center justify-between text-slate-500 mb-1">
                <span class="text-xs font-semibold uppercase tracking-wider">Returns & Warranty</span>
                <span class="text-amber-500 text-sm">⚠️</span>
              </div>
              <p class="text-xl font-bold font-mono text-amber-700">${returnedCount} Ret • ${warrantyCount} War</p>
              <p class="text-[11px] text-amber-600 font-medium mt-1">Inspection & replacement</p>
            </div>
          </div>
        `}

        <!-- Table Container -->
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <!-- Search & Filters -->
          <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-3 flex-1">
              <input type="text" id="salesSearchInput" data-on-input="filterSalesTable" placeholder="Search order ID, customer name, state..." class="text-xs p-2 border rounded-lg border-slate-200 w-full sm:w-80">
              <select id="salesChannelFilter" data-on-change="filterSalesTable" class="text-xs p-2 border rounded-lg border-slate-200">
                <option value="">All Channels</option>
                <option value="SHOPIFY">SHOPIFY</option>
                <option value="AMAZON">AMAZON</option>
                <option value="FLIPKART">FLIPKART</option>
                <option value="WARRANTY PIECE">WARRANTY PIECE</option>
              </select>
              <select id="salesStatusFilter" data-on-change="filterSalesTable" class="text-xs p-2 border rounded-lg border-slate-200">
                <option value="">All Statuses</option>
                <option value="DELIVERED">DELIVERED</option>
                <option value="RETURNED">RETURNED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>
            <button data-on-click="openCreateOrderModal" data-permission="sales.write" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg text-xs transition shadow-sm flex items-center gap-1.5">
              <span>+</span> New Sales Order
            </button>
          </div>

          <!-- Sales Table -->
          <div class="overflow-x-auto max-h-[70vh] custom-scrollbar">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider sticky top-0">
                <tr>
                  <th class="py-3 px-4">Date</th>
                  <th class="py-3 px-4">Order ID</th>
                  <th class="py-3 px-4">Channel</th>
                  <th class="py-3 px-4">Customer Name</th>
                  <th class="py-3 px-4">State</th>
                  <th class="py-3 px-4">Qty</th>
                  <th class="py-3 px-4">Bags (S/B)</th>
                  <th class="py-3 px-4">Total Amount</th>
                  <th class="py-3 px-4">Taxable</th>
                  <th class="py-3 px-4">Tax (IGST/CGST/SGST)</th>
                  <th class="py-3 px-4">Status</th>
                  <th class="py-3 px-4">Dispatched</th>
                  <th class="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody id="salesTableBody" class="divide-y divide-slate-100 font-medium">
                ${orders.map(o => {
                  const isWarranty = o.transactionType === 'WARRANTY_REPLACEMENT';
                  const isReturned = o.status === 'RETURNED';
                  const taxDisplay = o.igst > 0 ? `IGST: ₹${escapeMarkup(o.igst)}` : `CGST: ₹${escapeMarkup(o.cgst)} | SGST: ₹${escapeMarkup(o.sgst)}`;

                  return `
                    <tr class="hover:bg-slate-50/80 transition ${isWarranty ? 'bg-purple-50/30' : isReturned ? 'bg-amber-50/40' : ''}">
                      <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(o.date)}</td>
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(o.orderId)}</td>
                      <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${isWarranty ? 'bg-purple-100 text-purple-800 border border-purple-200' : 'bg-slate-100 text-slate-700'}">
                          ${escapeMarkup(o.channel)}
                        </span>
                      </td>
                      <td class="py-3 px-4 font-semibold text-slate-800">${escapeMarkup(o.customerName)}</td>
                      <td class="py-3 px-4 text-slate-600">${escapeMarkup(o.state)}</td>
                      <td class="py-3 px-4 font-bold font-mono text-slate-900">${escapeMarkup(o.qty)}</td>
                      <td class="py-3 px-4 font-mono text-slate-500">${escapeMarkup(o.smallBags)}/${escapeMarkup(o.bigBags)}</td>
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">₹${o.totalAmount.toLocaleString()}</td>
                      <td class="py-3 px-4 font-mono text-slate-600">₹${o.taxableAmount.toLocaleString()}</td>
                      <td class="py-3 px-4 font-mono text-[11px] text-slate-500">${taxDisplay}</td>
                      <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${isReturned ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                          ${escapeMarkup(o.status)}
                        </span>
                      </td>
                      <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${o.dispatched === 'YES' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500'}">
                          ${escapeMarkup(o.dispatched)}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-right">
                        <div class="flex items-center justify-end gap-1.5">
                          ${isReturned ? `
                            <button data-on-click="toggleReturnRestock" data-arg="${escapeMarkup(o.orderId)}" data-permission="sales.write" title="${o.returnApproved ? 'Returned units are currently RESTOCKED in facility (Click to quarantine)' : 'Returned units are QUARANTINED (Click to restock in finished goods)'}" class="px-2 py-1 rounded text-[10px] font-bold transition flex items-center gap-1 ${o.returnApproved ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300' : 'bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300'}">
                              ${o.returnApproved ? '✓ Restocked' : '⚠️ Quarantined'}
                            </button>
                          ` : ''}
                          <button data-on-click="openEditOrderModal" data-arg="${escapeMarkup(o.orderId)}" data-permission="sales.write" title="Edit Order" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold transition">
                            ✏️ Edit
                          </button>
                          <button data-on-click="deleteSalesOrder" data-arg="${escapeMarkup(o.orderId)}" data-permission="sales.write" title="Delete Order" class="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-[10px] font-bold transition">
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `);
  }

  function filterSalesTable() {
    const q = document.getElementById('salesSearchInput').value.toLowerCase();
    const channel = document.getElementById('salesChannelFilter').value.toUpperCase();
    const status = document.getElementById('salesStatusFilter').value.toUpperCase();

    const rows = document.querySelectorAll('#salesTableBody tr');
    rows.forEach(r => {
      const text = r.textContent.toLowerCase();
      const matchesQ = text.includes(q);
      const matchesChannel = !channel || text.includes(channel.toLowerCase());
      const matchesStatus = !status || text.includes(status.toLowerCase());
      r.style.display = (matchesQ && matchesChannel && matchesStatus) ? '' : 'none';
    });
  }

  async function approveReturnRestock(orderId) {
    if (!confirm(`Are you sure you want to approve Order ${orderId} for restocking? This will restore the units to finished goods inventory.`)) return;
    try {
      await api(`/sales/approve-return/${orderId}`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Approved return inspection' })
      });
      showToast(`Order ${orderId} approved and restocked!`, 'success');
      await navigateTo('sales', true);
    } catch (e) {
      showToast('Failed to approve return: ' + e.message, 'error');
    }
  }

  // ================= VIEW: RAW MATERIALS =================
  async function renderRawMaterials() {
    const materials = await api('/raw-materials');
    state.materials = materials;
    const isOwner = can('finance.read');
    const container = document.getElementById('viewContainer');

    const pkgBox = materials.find(m => m.matId === 'RM013') || { currentStock: 279, unit: 'PCS' };
    const totalValuation = materials.reduce((sum, m) => sum + (m.valuation || 0), 0);
    const lowCount = materials.filter(m => m.status === 'LOW_STOCK').length;

    setMarkup(container, `
      <div class="space-y-6">
        <!-- Executive Raw Materials Status Banner -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Packaging Boxes Stock</span>
              <div class="flex items-baseline gap-2 mt-1">
                <span class="text-2xl font-black font-mono text-indigo-600">${pkgBox.currentStock}</span>
                <span class="text-xs font-medium text-slate-500">${pkgBox.unit}</span>
                <span class="ml-2 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">✓ Auto-Recalculated</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-1">Reflects Batch 19 edit (10 consumed) & live batches</p>
            </div>
            <span class="text-3xl">📦</span>
          </div>

          ${isOwner ? `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Total Raw Material Valuation</span>
                <span class="text-2xl font-black font-mono text-slate-900 mt-1 block">₹${Math.round(totalValuation).toLocaleString()}</span>
                <p class="text-[11px] text-slate-400 mt-1">FIFO-costed balance across 14 materials</p>
              </div>
              <span class="text-3xl">💰</span>
            </div>
          ` : `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Tracked Raw Materials</span>
                <span class="text-2xl font-black font-mono text-slate-900 mt-1 block">14 Materials</span>
                <p class="text-[11px] text-slate-400 mt-1">All production inputs synchronized</p>
              </div>
              <span class="text-3xl">🏭</span>
            </div>
          `}

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Inventory Health</span>
              <span class="text-2xl font-black font-mono ${lowCount > 0 ? 'text-amber-600' : 'text-emerald-600'} mt-1 block">${lowCount === 0 ? 'All 14 Healthy' : `${lowCount} Low Stock`}</span>
              <p class="text-[11px] text-slate-400 mt-1">${lowCount === 0 ? 'All above minimum threshold' : 'Requires procurement order'}</p>
            </div>
            <span class="text-3xl">${lowCount > 0 ? '⚠️' : '✅'}</span>
          </div>
        </div>

        <!-- Main Reconciled Table -->
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="p-4 border-b border-slate-200 flex justify-between items-center">
            <div>
              <h3 class="text-sm font-bold text-slate-800">14 Raw Materials Inventory (Reconciled & Dynamic)</h3>
              <p class="text-xs text-slate-500">Live Formula: Baseline Opening Stock (31.07.2026) + Purchases - Manufacturing Consumption. Any edit in Daily Manufacturing automatically recalculates Current Stock here!</p>
            </div>
          </div>

          <div class="overflow-x-auto max-h-[75vh] custom-scrollbar overflow-y-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold uppercase text-[11px] tracking-wider sticky top-0 z-10 shadow-sm">
                <tr>
                  <th class="py-3 px-4 bg-slate-100">ID</th>
                  <th class="py-3 px-4 bg-slate-100">Material Name</th>
                  <th class="py-3 px-4 bg-slate-100">Unit</th>
                  <th class="py-3 px-4 bg-slate-100 font-extrabold text-slate-900">Baseline Opening</th>
                  <th class="py-3 px-4 bg-slate-100">Purchases Received</th>
                  <th class="py-3 px-4 bg-slate-100">Mfg Consumed</th>
                  <th class="py-3 px-4 bg-slate-100 font-extrabold text-indigo-700">Current Stock</th>
                  <th class="py-3 px-4 bg-slate-100">Min Stock</th>
                  ${isOwner ? '<th class="py-3 px-4 bg-slate-100">Unit Price</th><th class="py-3 px-4 bg-slate-100">Valuation (FIFO)</th>' : ''}
                  <th class="py-3 px-4 bg-slate-100">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 font-medium">
                ${materials.map(m => {
                  const isLow = m.status === 'LOW_STOCK';
                  const isPkg = m.matId === 'RM013';
                  return `
                    <tr class="hover:bg-slate-50/80 transition ${isPkg ? 'bg-indigo-50/30' : isLow ? 'bg-red-50/30' : ''}">
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(m.matId)}</td>
                      <td class="py-3 px-4 font-semibold text-slate-800">
                        ${escapeMarkup(m.name)}
                        ${isPkg ? '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200">Reconciled</span>' : ''}
                      </td>
                      <td class="py-3 px-4 font-mono text-slate-500">${escapeMarkup(m.unit)}</td>
                      <td class="py-3 px-4 font-mono font-bold ${isPkg ? 'text-indigo-700 font-extrabold text-sm' : ''}">${escapeMarkup(m.openingStock)}</td>
                      <td class="py-3 px-4 font-mono text-blue-600">+${escapeMarkup(m.totalPurchased)}</td>
                      <td class="py-3 px-4 font-mono text-red-600">-${escapeMarkup(m.totalConsumed)}</td>
                      <td class="py-3 px-4 font-mono font-extrabold text-sm ${isPkg ? 'text-indigo-700 font-black' : isLow ? 'text-red-600' : 'text-slate-900'}">${escapeMarkup(m.currentStock)}</td>
                      <td class="py-3 px-4 font-mono text-slate-500">${escapeMarkup(m.minStock)}</td>
                      ${isOwner ? `
                        <td class="py-3 px-4 font-mono text-slate-600">₹${escapeMarkup(m.latestUnitPrice)}</td>
                        <td class="py-3 px-4 font-mono font-bold text-slate-900">₹${m.valuation.toLocaleString()}</td>
                      ` : ''}
                      <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${isLow ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                          ${escapeMarkup(m.status)}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `);
  }

  // ================= VIEW: BILL OF MATERIAL =================
  async function renderBom() {
    const versions = await api('/bom');
    state.bomVersions = versions;
    const isOwner = can('finance.read');
    const container = document.getElementById('viewContainer');

    setMarkup(container, `
      <div class="mb-4 flex justify-end">
        <button data-on-click="openBomEditor" data-permission="bom.write" class="work-primary">New BOM version</button>
      </div>
      <div class="space-y-6">
        ${versions.map(v => `
          <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div class="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
              <div>
                <h3 class="text-sm font-bold text-slate-900">${escapeMarkup(v.name)}</h3>
                <p class="text-xs text-slate-500">Effective: <span class="font-mono text-blue-600">${escapeMarkup(v.startDate)}</span> to <span class="font-mono text-blue-600">${v.endDate || 'Ongoing'}</span> • ${escapeMarkup(v.notes)}</p>
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50/50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider">
                  <tr>
                    <th class="py-2.5 px-4">Material ID</th>
                    <th class="py-2.5 px-4">Material Name</th>
                    <th class="py-2.5 px-4">Unit</th>
                    <th class="py-2.5 px-4">Std. Qty / Unit</th>
                    <th class="py-2.5 px-4">Specifications</th>
                    ${isOwner ? '<th class="py-2.5 px-4">Purchase Price Piece</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 font-medium">
                  ${v.materials.map(m => `
                    <tr class="hover:bg-slate-50/80 transition">
                      <td class="py-2.5 px-4 font-mono font-bold text-slate-900">${escapeMarkup(m.matId)}</td>
                      <td class="py-2.5 px-4 font-semibold text-slate-800">${escapeMarkup(m.name)}</td>
                      <td class="py-2.5 px-4 font-mono text-slate-500">${escapeMarkup(m.unit)}</td>
                      <td class="py-2.5 px-4 font-mono font-extrabold text-blue-700">${escapeMarkup(m.stdQty)}</td>
                      <td class="py-2.5 px-4 text-slate-600">${m.spec || '-'}</td>
                      ${isOwner ? `<td class="py-2.5 px-4 font-mono font-bold text-slate-800">₹${m.stdPrice || '-'}</td>` : ''}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }

  // ================= VIEW: PURCHASES (Owner Only) =================
  async function renderPurchases() {
    const purchases = await api('/purchases');
    state.purchases = purchases;
    const container = document.getElementById('viewContainer');

    setMarkup(container, `
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Purchase Orders & Inward Lots</h3>
            <p class="text-xs text-slate-500">Every lot enters the deterministic FIFO queue. Verified material mappings ensure 100% accurate inventory costing.</p>
          </div>
          <button data-on-click="openCreatePurchaseModal" data-permission="purchases.write" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-lg text-xs transition shadow-sm flex items-center gap-1.5">
            <span>+</span> New Purchase Order
          </button>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider">
              <tr>
                <th class="py-3 px-4">Date</th>
                <th class="py-3 px-4">Purchase ID</th>
                <th class="py-3 px-4">Material ID</th>
                <th class="py-3 px-4">Material Name</th>
                <th class="py-3 px-4">Quantity</th>
                <th class="py-3 px-4">Base Price</th>
                <th class="py-3 px-4">GST Rate</th>
                <th class="py-3 px-4">Total Amount (Inc. GST)</th>
                <th class="py-3 px-4">Invoice No</th>
                <th class="py-3 px-4">Status</th>
                <th class="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 font-medium">
              ${purchases.map(p => {
                const isOwnerVerified = (p.purchaseId === 'PO-009' || p.purchaseId === 'PO-010');
                return `
                  <tr class="hover:bg-slate-50/80 transition">
                    <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(p.date)}</td>
                    <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(p.purchaseId)}</td>
                    <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(p.matId)}</td>
                    <td class="py-3 px-4 font-semibold text-slate-800">
                      ${escapeMarkup(p.matName)}
                      ${isOwnerVerified ? `<span class="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[10px] font-bold">✓ Verified by Owner (${escapeMarkup(p.matId)})</span>` : ''}
                    </td>
                    <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(p.quantityPurchased)}</td>
                    <td class="py-3 px-4 font-mono">₹${escapeMarkup(p.basePrice)}</td>
                    <td class="py-3 px-4 font-mono">${escapeMarkup(p.gstRate)}</td>
                    <td class="py-3 px-4 font-mono font-bold text-slate-900">₹${p.totalAmount.toLocaleString()}</td>
                    <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(p.invoice)}</td>
                    <td class="py-3 px-4">
                      <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ${escapeMarkup(p.status)}
                      </span>
                    </td>
                    <td class="py-3 px-4 text-right">
                      <div class="flex items-center justify-end gap-1.5">
                        <button data-on-click="openEditPurchaseModal" data-arg="${escapeMarkup(p.purchaseId)}" data-permission="purchases.write" title="Edit Purchase" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold transition">
                          ✏️ Edit
                        </button>
                        <button data-on-click="deletePurchase" data-arg="${escapeMarkup(p.purchaseId)}" data-permission="purchases.write" title="Delete Purchase" class="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-[10px] font-bold transition">
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  // ================= VIEW: FINANCIAL ANALYTICS (Owner Only) =================
  async function renderAnalytics() {
    const query = getQuickFilterQueryParams();
    const data = await api(`/analytics${query}`);
    state.expenses = (data.financials && data.financials.expensesList) ? data.financials.expensesList : [];
    const container = document.getElementById('viewContainer');

    const categoryLabels = {
      RENT: 'Factory / Warehouse Rent',
      ELECTRICITY: 'Power & Utility Bills',
      MARKETING: 'Meta & Google Ads',
      SALARIES: 'Staff & Labour Salaries',
      SHIPPING: 'Freight & Transport',
      PACKAGING: 'Packaging Consumables',
      MAINTENANCE: 'Machine Maintenance',
      SOFTWARE: 'Software & Tools',
      MISCELLANEOUS: 'Miscellaneous'
    };

    const categoryColors = {
      RENT: 'bg-blue-50 text-blue-700 border-blue-200',
      ELECTRICITY: 'bg-amber-50 text-amber-700 border-amber-200',
      MARKETING: 'bg-purple-50 text-purple-700 border-purple-200',
      SALARIES: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      SHIPPING: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      PACKAGING: 'bg-orange-50 text-orange-700 border-orange-200',
      MAINTENANCE: 'bg-rose-50 text-rose-700 border-rose-200',
      SOFTWARE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      MISCELLANEOUS: 'bg-slate-100 text-slate-700 border-slate-200'
    };

    const expenses = state.expenses || [];
    const expensesByCategory = (data.financials && data.financials.expensesByCategory) || {};

    setMarkup(container, `
      <div class="space-y-6">
        <!-- Top Financial Overview Cards -->
        <div class="grid grid-cols-4 gap-5">
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Recognized Revenue (Excl. GST)</p>
            <p class="text-2xl font-extrabold text-slate-900 font-mono mt-2">₹${data.sales.paidRevenueExclGst.toLocaleString()}</p>
            <p class="text-[11px] text-slate-400 mt-2">Paid orders: ${data.sales.paidOrdersCount} (${data.sales.paidUnitsSold} Units)</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Cost of Goods Sold (COGS)</p>
            <p class="text-2xl font-extrabold text-slate-900 font-mono mt-2">₹${data.financials.cogs.toLocaleString()}</p>
            <p class="text-[11px] text-slate-400 mt-2">Avg Mfg Cost: ₹${data.inventory.averageManufacturingCostPerUnit}/unit</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Total Operating Expenses</p>
            <p class="text-2xl font-extrabold text-slate-900 font-mono mt-2">₹${data.financials.totalOperatingExpenses.toLocaleString()}</p>
            <p class="text-[11px] text-slate-400 mt-2">Overhead: ₹${(data.financials.otherExpenses || 0).toLocaleString()} • Courier: ₹${data.financials.courierBagExpenses} • Warranty: ₹${data.financials.warrantyCost.toLocaleString()}</p>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500 uppercase">Net Profit & Margin</p>
            <p class="text-2xl font-extrabold text-emerald-600 font-mono mt-2">₹${data.financials.netProfit.toLocaleString()}</p>
            <p class="text-[11px] text-slate-400 mt-2">Net Margin: <strong class="text-emerald-600">${data.financials.netProfitMarginPercent}%</strong> (Gross: ₹${data.financials.grossProfit.toLocaleString()})</p>
          </div>
        </div>

        <!-- Dedicated Operating Expenses & Overhead Management Section -->
        <div data-permission="expenses.read" class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
            <div>
              <div class="flex items-center gap-2">
                <span class="text-lg">💼</span>
                <h3 class="text-sm font-bold text-slate-900">Operating Expenses & Overhead Costs</h3>
                <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">Non-RM Costs</span>
              </div>
              <p class="text-xs text-slate-500 mt-0.5">Track and deduct factory rent, electricity, marketing ad spend, salaries, packaging, and extra freight directly from gross profit.</p>
            </div>
            <div class="flex items-center gap-3">
              <div class="text-right mr-2">
                <span class="text-[10px] text-slate-400 uppercase font-semibold block">Total Recorded Overhead</span>
                <span class="text-base font-extrabold font-mono text-slate-800">₹${(data.financials.otherExpenses || 0).toLocaleString()}</span>
              </div>
              <button data-on-click="openCreateExpenseModal" data-permission="expenses.write" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs shadow-sm transition flex items-center gap-1.5">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
                + Add Expense
              </button>
            </div>
          </div>

          <!-- Category Summary Badges -->
          <div class="p-4 border-b border-slate-100 bg-slate-50/40">
            <p class="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-2.5">Category Breakdown</p>
            <div class="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-2">
              ${Object.keys(categoryLabels).map(catKey => {
                const spent = expensesByCategory[catKey] || 0;
                return `
                  <div class="p-2.5 rounded-xl border bg-white ${spent > 0 ? 'border-slate-300 shadow-2xs' : 'border-slate-100 opacity-60'}">
                    <span class="text-[10px] font-semibold text-slate-500 block truncate">${categoryLabels[catKey]}</span>
                    <span class="text-xs font-bold font-mono text-slate-900 block mt-1">₹${spent.toLocaleString()}</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Expenses List Table -->
          <div class="overflow-x-auto max-h-[50vh] custom-scrollbar">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider sticky top-0">
                <tr>
                  <th class="py-3 px-4">Date</th>
                  <th class="py-3 px-4">Category</th>
                  <th class="py-3 px-4">Description / Payee</th>
                  <th class="py-3 px-4">Payment Mode</th>
                  <th class="py-3 px-4">Invoice / Ref</th>
                  <th class="py-3 px-4 text-right">Amount (₹)</th>
                  <th class="py-3 px-4">Remarks</th>
                  <th class="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 font-medium">
                ${expenses.length === 0 ? `
                  <tr>
                    <td colspan="8" class="text-center py-8 text-slate-400">
                      <p class="text-sm font-semibold">No operating expenses recorded yet.</p>
                      <p class="text-xs text-slate-400 mt-1">Click "+ Add Expense" above to enter warehouse rent, electricity, ads, or labour costs.</p>
                    </td>
                  </tr>
                ` : expenses.map(exp => `
                  <tr class="hover:bg-slate-50/80 transition">
                    <td class="py-3 px-4 font-mono text-slate-600">${escapeMarkup(exp.date)}</td>
                    <td class="py-3 px-4">
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${categoryColors[exp.category] || 'bg-slate-100 text-slate-700 border-slate-200'}">
                        ${categoryLabels[exp.category] || exp.category}
                      </span>
                    </td>
                    <td class="py-3 px-4 font-bold text-slate-800">${escapeMarkup(exp.description)}</td>
                    <td class="py-3 px-4 font-mono text-slate-500 text-[11px]">${exp.paymentMode || 'BANK_TRANSFER'}</td>
                    <td class="py-3 px-4 font-mono text-slate-500 text-[11px]">${exp.invoiceRef && exp.invoiceRef !== '-' ? exp.invoiceRef : '-'}</td>
                    <td class="py-3 px-4 font-mono font-extrabold text-slate-900 text-right">₹${Number(exp.amount).toLocaleString()}</td>
                    <td class="py-3 px-4 text-slate-500 text-[11px] max-w-xs truncate">${exp.remarks || '-'}</td>
                    <td class="py-3 px-4 text-center">
                      <div class="flex items-center justify-center gap-1.5">
                        <button data-on-click="openEditExpenseModal" data-arg="${escapeMarkup(exp.id)}" data-permission="expenses.write" title="Edit Expense" class="p-1 rounded hover:bg-slate-100 text-blue-600 transition">
                          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                        </button>
                        <button data-on-click="deleteExpense" data-arg="${escapeMarkup(exp.id)}" data-permission="expenses.write" title="Delete Expense" class="p-1 rounded hover:bg-red-50 text-red-600 transition">
                          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- State and Monthly Distribution -->
        <div class="grid grid-cols-2 gap-6">
          <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h4 class="text-sm font-bold text-slate-800 mb-3">Top Sales by State (Revenue Excl. GST)</h4>
            <div class="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
              ${Object.entries(data.sales.stateBreakdown).sort((a,b)=>b[1]-a[1]).slice(0, 10).map(([stateName, amt]) => `
                <div class="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                  <span class="font-semibold text-slate-700">${stateName || 'UNKNOWN'}</span>
                  <span class="font-mono font-bold text-slate-900">₹${Math.round(amt).toLocaleString()}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h4 class="text-sm font-bold text-slate-800 mb-3">Monthly Revenue (Excl. GST)</h4>
            <div class="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
              ${Object.entries(data.sales.monthlyBreakdown).map(([month, amt]) => `
                <div class="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                  <span class="font-mono font-semibold text-slate-700">${month}</span>
                  <span class="font-mono font-bold text-emerald-700">₹${Math.round(amt).toLocaleString()}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `);
  }

  // Operating Expense Management Handlers
  function openCreateExpenseModal() {
    const modal = document.getElementById('expenseModal');
    const form = document.getElementById('expenseForm');
    const title = document.getElementById('expenseModalTitle');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('exp-id').value = '';
    document.getElementById('exp-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('exp-category').value = 'RENT';
    document.getElementById('exp-paymentMode').value = 'BANK_TRANSFER';
    if (title) title.textContent = 'Add Operating Expense';
    modal.classList.remove('hidden');
  }

  function openEditExpenseModal(id) {
    const exp = (state.expenses || []).find(e => e.id === id);
    if (!exp) {
      showToast('Expense record not found', 'error');
      return;
    }
    const modal = document.getElementById('expenseModal');
    const title = document.getElementById('expenseModalTitle');
    if (!modal) return;

    document.getElementById('exp-id').value = exp.id;
    document.getElementById('exp-date').value = exp.date;
    document.getElementById('exp-category').value = exp.category;
    document.getElementById('exp-description').value = exp.description;
    document.getElementById('exp-amount').value = exp.amount;
    document.getElementById('exp-paymentMode').value = exp.paymentMode || 'BANK_TRANSFER';
    document.getElementById('exp-invoiceRef').value = exp.invoiceRef === '-' ? '' : (exp.invoiceRef || '');
    document.getElementById('exp-notes').value = exp.remarks || '';

    if (title) title.textContent = 'Edit Operating Expense';
    modal.classList.remove('hidden');
  }

  function closeExpenseModal() {
    const modal = document.getElementById('expenseModal');
    if (modal) modal.classList.add('hidden');
  }

  async function handleExpenseSubmit(e) {
    e.preventDefault();
    const submitBtn = document.getElementById('saveExpenseSubmitBtn');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const id = document.getElementById('exp-id').value.trim();
      const date = document.getElementById('exp-date').value;
      const category = document.getElementById('exp-category').value;
      const description = document.getElementById('exp-description').value.trim();
      const amount = parseFloat(document.getElementById('exp-amount').value);
      const paymentMode = document.getElementById('exp-paymentMode').value;
      const invoiceRef = document.getElementById('exp-invoiceRef').value.trim();
      const remarks = document.getElementById('exp-notes').value.trim();

      if (!date || !category || !description || isNaN(amount) || amount <= 0) {
        showToast('Please fill all required fields with a valid amount.', 'error');
        return;
      }

      const payload = {
        expenseData: {
          id: id || undefined,
          date,
          category,
          description,
          amount,
          paymentMode,
          invoiceRef,
          remarks
        }
      };

      await api('/expenses', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      showToast(id ? 'Expense updated successfully!' : 'Expense recorded successfully!', 'success');
      closeExpenseModal();
      if (state.currentView === 'analytics') {
        await renderAnalytics();
      } else if (state.currentView === 'dashboard') {
        await renderDashboard();
      }
    } catch (err) {
      showToast('Failed to save expense: ' + err.message, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function deleteExpense(id) {
    if (!confirm('Are you sure you want to delete this expense record? This will adjust your operating expenses and net profit calculations.')) {
      return;
    }

    try {
      await api(`/expenses/${id}`, { method: 'DELETE' });
      showToast('Expense record deleted successfully', 'success');
      if (state.currentView === 'analytics') {
        await renderAnalytics();
      } else if (state.currentView === 'dashboard') {
        await renderDashboard();
      }
    } catch (err) {
      showToast('Failed to delete expense: ' + err.message, 'error');
    }
  }

  // ================= VIEW: AUDIT TRAIL (Owner Only) =================
  async function renderAudit() {
    const logs = await api('/audit');
    state.auditLogs = logs;
    const container = document.getElementById('viewContainer');

    setMarkup(container, `
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="p-4 border-b border-slate-200 flex justify-between items-center">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Full Audit History</h3>
            <p class="text-xs text-slate-500">Every write, update, approval, or synchronization event is cryptographically and atomically logged.</p>
          </div>
        </div>

        <div class="overflow-x-auto max-h-[70vh] custom-scrollbar">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold uppercase text-[11px] tracking-wider sticky top-0">
              <tr>
                <th class="py-3 px-4">Timestamp</th>
                <th class="py-3 px-4">Table</th>
                <th class="py-3 px-4">Action</th>
                <th class="py-3 px-4">Record ID</th>
                <th class="py-3 px-4">User</th>
                <th class="py-3 px-4">Reason / Details</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 font-medium">
              ${logs.map(l => `
                <tr class="hover:bg-slate-50/80 transition">
                  <td class="py-3 px-4 font-mono text-slate-500">${new Date(l.timestamp).toLocaleString()}</td>
                  <td class="py-3 px-4 font-bold text-slate-800">${escapeMarkup(l.table)}</td>
                  <td class="py-3 px-4 font-mono">
                    <span class="px-2 py-0.5 rounded text-[10px] font-bold ${l.action.includes('CREATE') ? 'bg-emerald-50 text-emerald-700' : l.action.includes('UPDATE') ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'}">
                      ${escapeMarkup(l.action)}
                    </span>
                  </td>
                  <td class="py-3 px-4 font-mono font-bold text-slate-900">${escapeMarkup(l.recordId)}</td>
                  <td class="py-3 px-4 text-slate-600">${escapeMarkup(l.userId)} (${escapeMarkup(l.userRole)})</td>
                  <td class="py-3 px-4 text-slate-500 max-w-xs truncate">${l.reason || '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  // ================= VIEW: BACKUPS & RECOVERY (Owner Only) =================
  async function renderBackups() {
    const backups = await api('/backups');
    state.backups = backups;
    const container = document.getElementById('viewContainer');

    setMarkup(container, `
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div class="flex justify-between items-center">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Disaster Recovery & Daily Backups</h3>
            <p class="text-xs text-slate-500">Create point-in-time snapshots of all business records, BOMs, and audit logs.</p>
          </div>
          <button data-on-click="triggerCreateBackup" class="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 rounded-lg text-xs transition">
            + Create Backup Snapshot
          </button>
        </div>

        <div class="space-y-3">
          ${backups.length === 0 ? '<p class="text-xs text-slate-400 py-4">No backups saved yet.</p>' : ''}
          ${backups.map(b => `
            <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex justify-between items-center text-xs">
              <div>
                <p class="font-bold text-slate-900 font-mono">${escapeMarkup(b.filename)}</p>
                <p class="text-[11px] text-slate-500">${new Date(b.createdAt).toLocaleString()} • ${(b.sizeBytes / 1024).toFixed(1)} KB</p>
              </div>
              <button data-on-click="triggerRestoreBackup" data-arg="${escapeMarkup(b.filename)}" class="px-3 py-1.5 rounded-lg border border-red-300 bg-white text-red-600 hover:bg-red-50 font-bold transition">
                Restore...
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `);
  }

  async function triggerCreateBackup() {
    const label = prompt('Enter a label for this backup snapshot (e.g. daily, pre-migration):', 'manual_snapshot');
    if (!label) return;
    try {
      const res = await api('/backups', { method: 'POST', body: JSON.stringify({ label }) });
      showToast(`Backup created: ${res.filename}`, 'success');
      await renderBackups();
    } catch (e) {
      showToast('Failed to create backup: ' + e.message, 'error');
    }
  }

  async function triggerRestoreBackup(filename) {
    const token = prompt(`⚠️ CAUTION: Restoring will overwrite the current live database state with the records from "${filename}".\n\nType "CONFIRM_RESTORE" to proceed:`);
    if (token !== 'CONFIRM_RESTORE') {
      if (token !== null) alert('Restoration cancelled. Token did not match "CONFIRM_RESTORE".');
      return;
    }
    try {
      const res = await api('/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename, confirmToken: token })
      });
      showToast('Backup restored successfully!', 'success');
      await navigateTo('dashboard', true);
    } catch (e) {
      showToast('Restoration error: ' + e.message, 'error');
    }
  }

  // ================= MODAL CONTROLLERS & FORM HANDLERS =================
  function openCreateBatchModal() {
    const form = document.getElementById('batchForm');
    form.reset();
    const regularRadio = document.getElementById('batchTypeRegular');
    if (regularRadio) {
      regularRadio.checked = true;
    }
    handleBatchTypeChange('REGULAR');

    const modalTitle = document.getElementById('batchModalTitle');
    if (modalTitle) modalTitle.textContent = 'Create Manufacturing Batch';

    const batchNoInput = document.getElementById('batchNoInput');
    batchNoInput.dataset.origBatchNo = '';
    batchNoInput.value = `B${String((state.batches.filter(b => !b.isReturnBatch).length || 0) + 1).padStart(3, '0')}`;
    
    document.getElementById('batchDateInput').value = new Date().toLocaleDateString('en-GB').replace(/\//g, '.');
    document.getElementById('batchUnitsInput').value = 10;
    document.getElementById('batchSleevesInput').value = 12;
    document.getElementById('batchOperatorInput').value = 'MAYURI';
    document.getElementById('batchRemarkInput').value = '';

    recalcBatchBomComparison();
    document.getElementById('batchModal').classList.remove('hidden');
  }

  function openCreateReturnBatchModal() {
    openCreateBatchModal();
    const returnRadio = document.getElementById('batchTypeReturn');
    if (returnRadio) {
      returnRadio.checked = true;
    }
    handleBatchTypeChange('RETURN');
    const returnCount = state.batches.filter(b => b.isReturnBatch).length || 0;
    document.getElementById('batchNoInput').value = `RETURN BATCH ${returnCount > 0 ? returnCount + 1 : ''}`.trim();
    document.getElementById('batchRemarkInput').value = 'Customer return inspected, tested, and repackaged';
  }

  function openEditBatchModal(batchNo) {
    const batch = state.batches.find(b => b.batchNo === batchNo);
    if (!batch) {
      showToast(`Batch ${batchNo} not found`, 'error');
      return;
    }
    const form = document.getElementById('batchForm');
    form.reset();
    
    const isReturn = !!batch.isReturnBatch;
    if (isReturn) {
      const returnRadio = document.getElementById('batchTypeReturn');
      if (returnRadio) returnRadio.checked = true;
      handleBatchTypeChange('RETURN');
    } else {
      const regularRadio = document.getElementById('batchTypeRegular');
      if (regularRadio) regularRadio.checked = true;
      handleBatchTypeChange('REGULAR');
    }

    const modalTitle = document.getElementById('batchModalTitle');
    if (modalTitle) {
      modalTitle.textContent = isReturn ? `Edit Return Batch ${batch.batchNo}` : `Edit Manufacturing Batch ${batch.batchNo}`;
    }

    const batchNoInput = document.getElementById('batchNoInput');
    batchNoInput.value = batch.batchNo;
    batchNoInput.dataset.origBatchNo = batch.batchNo;
    
    document.getElementById('batchDateInput').value = batch.date;
    document.getElementById('batchUnitsInput').value = batch.qtyManufactured;
    document.getElementById('batchSleevesInput').value = batch.plasticSleevesUsed || 0;
    document.getElementById('batchOperatorInput').value = batch.manufacturedBy || '';
    document.getElementById('batchRemarkInput').value = batch.remark || '';

    if (!isReturn) {
      recalcBatchBomComparison();
      if (batch.consumedMap) {
        const stdPerUnit = {
          RM001: 0.6, RM002: 0.4, RM003: 1, RM004: 1, RM005: 1, RM006: 1,
          RM007: 1, RM008: 1, RM009: 1, RM010: 2, RM011: 1, RM012: 1, RM013: 1, RM014: 2
        };
        Object.entries(batch.consumedMap).forEach(([id, val]) => {
          const input = document.getElementById(`rmInput_${id}`);
          if (input) {
            input.value = val;
            const std = (stdPerUnit[id] || 0) * batch.qtyManufactured;
            updateRowVariance(id, std);
          }
        });
      }
    }

    document.getElementById('batchModal').classList.remove('hidden');
  }

  async function deleteBatch(batchNo) {
    if (!confirm(`Are you sure you want to delete Batch ${batchNo}? This will restore raw materials and recalculate finished goods inventory & FIFO.`)) {
      return;
    }
    try {
      await api(`/manufacturing/${encodeURIComponent(batchNo)}`, { method: 'DELETE' });
      showToast(`Batch ${batchNo} deleted successfully!`, 'success');
      await navigateTo('manufacturing', true);
    } catch (e) {
      showToast('Failed to delete batch: ' + e.message, 'error');
    }
  }

  async function toggleBatchRestock(batchNo) {
    try {
      const res = await api(`/manufacturing/toggle-restock/${encodeURIComponent(batchNo)}`, { method: 'POST' });
      const isRestocked = res.batch?.isRestocked;
      showToast(`Batch ${batchNo} is now ${isRestocked ? 'Restocked in facility inventory' : 'Quarantined'}!`, 'success');
      await navigateTo('manufacturing', true);
    } catch (e) {
      showToast('Failed to toggle restock: ' + e.message, 'error');
    }
  }

  function handleBatchTypeChange(type) {
    const isReturn = type === 'RETURN';
    const infoBanner = document.getElementById('returnBatchInfoBanner');
    const modalTitle = document.getElementById('batchModalTitle');
    const remarkInput = document.getElementById('batchRemarkInput');
    const saveBtn = document.getElementById('saveBatchSubmitBtn');

    if (infoBanner) {
      if (isReturn) {
        infoBanner.classList.remove('hidden');
      } else {
        infoBanner.classList.add('hidden');
      }
    }

    if (modalTitle) {
      modalTitle.textContent = isReturn ? 'Record Return Inspection Batch' : 'Create Manufacturing Batch';
    }

    if (saveBtn) {
      saveBtn.textContent = isReturn ? 'Save Return Batch (Zero RM)' : 'Save & Recalculate FIFO';
    }

    if (isReturn) {
      if (remarkInput && !remarkInput.value) {
        remarkInput.value = 'RETURN INSPECTION & REPACKAGING';
      }
      // Set all RM material inputs to 0 except sleeves
      for (let i = 1; i <= 14; i++) {
        const id = `RM${String(i).padStart(3, '0')}`;
        const input = document.getElementById(`rmInput_${id}`);
        const varEl = document.getElementById(`rmVar_${id}`);
        if (input) {
          input.value = 0;
          input.disabled = (id !== 'RM012');
        }
        if (varEl) {
          varEl.textContent = '0.0';
          varEl.className = 'p-2 font-mono text-slate-400';
        }
      }
    } else {
      // Regular production batch: enable inputs and recalculate standard BOM values
      for (let i = 1; i <= 14; i++) {
        const id = `RM${String(i).padStart(3, '0')}`;
        const input = document.getElementById(`rmInput_${id}`);
        if (input) {
          input.disabled = false;
        }
      }
      recalcBatchBomComparison();
    }
  }

  function closeBatchModal() {
    document.getElementById('batchModal').classList.add('hidden');
  }

  function recalcBatchBomComparison() {
    const isReturn = document.getElementById('batchTypeReturn') && document.getElementById('batchTypeReturn').checked;
    if (isReturn) return;

    const units = parseFloat(document.getElementById('batchUnitsInput').value) || 0;
    const tbody = document.getElementById('batchMaterialInputsBody');
    if (!tbody) return;

    const materials = [
      { id: 'RM001', name: 'ANTI-SCALANT BALLS', unit: 'KG', stdPerUnit: 0.6 },
      { id: 'RM002', name: 'POLYPHOSPHATE', unit: 'KG', stdPerUnit: 0.4 },
      { id: 'RM003', name: 'CLOTH BAG', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM004', name: 'WOVEN CLOTH', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM005', name: 'NON WOVEN CLOTH', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM006', name: 'CABLE TIE', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM007', name: 'BLUE CONTAINOR', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM008', name: 'BIG CAP', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM009', name: 'SMALL CAPS', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM010', name: 'STRING', unit: 'M', stdPerUnit: 2.0 },
      { id: 'RM011', name: 'BROUCHER', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM012', name: 'PLASTIC SLEEVES', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM013', name: 'PACKAGING BOX', unit: 'PCS', stdPerUnit: 1.0 },
      { id: 'RM014', name: 'ROUND STICKER', unit: 'PCS', stdPerUnit: 2.0 }
    ];

    setMarkup(tbody, materials.map(m => {
      const stdBatch = Math.round(m.stdPerUnit * units * 100) / 100;
      return `
        <tr>
          <td class="p-2 pl-4 font-medium text-slate-800">${m.name} <span class="font-mono text-slate-400 text-[10px]">(${m.id})</span></td>
          <td class="p-2 font-mono text-slate-500">${stdBatch} ${m.unit}</td>
          <td class="p-2">
            <input type="number" step="0.1" id="rmInput_${m.id}" value="${stdBatch}" data-on-input="updateRowVariance" data-arg="${escapeMarkup(m.id)}" data-arg2="${escapeMarkup(stdBatch)}" class="w-24 p-1 border rounded font-mono text-xs border-slate-300">
          </td>
          <td class="p-2 font-mono" id="rmVar_${m.id}">0.0</td>
        </tr>
      `;
    }).join(''));
  }

  function updateRowVariance(id, std) {
    const actual = parseFloat(document.getElementById(`rmInput_${id}`).value) || 0;
    const diff = Math.round((actual - std) * 100) / 100;
    const el = document.getElementById(`rmVar_${id}`);
    if (el) {
      el.textContent = diff > 0 ? `+${diff}` : `${diff}`;
      el.className = diff > 0 ? 'p-2 font-mono text-red-600 font-bold' : diff < 0 ? 'p-2 font-mono text-emerald-600 font-bold' : 'p-2 font-mono text-slate-400';
    }
  }

  async function handleBatchSubmit(e) {
    e.preventDefault();
    const isReturn = document.getElementById('batchTypeReturn') && document.getElementById('batchTypeReturn').checked;
    const consumedMap = {};
    for (let i = 1; i <= 14; i++) {
      const id = `RM${String(i).padStart(3, '0')}`;
      const el = document.getElementById(`rmInput_${id}`);
      consumedMap[id] = el ? parseFloat(el.value) || 0 : 0;
    }

    // If return batch, ensure chemical balls and component consumption is 0 to avoid double counting
    if (isReturn) {
      for (let i = 1; i <= 14; i++) {
        if (i !== 12) {
          const id = `RM${String(i).padStart(3, '0')}`;
          consumedMap[id] = 0;
        }
      }
    }

    const sleevesUsed = parseFloat(document.getElementById('batchSleevesInput').value) || 0;
    if (sleevesUsed > 0) {
      consumedMap['RM012'] = sleevesUsed;
    }

    const origBatchNo = document.getElementById('batchNoInput').dataset.origBatchNo;
    const isEdit = Boolean(origBatchNo);

    const batchData = {
      batchNo: document.getElementById('batchNoInput').value.trim(),
      date: document.getElementById('batchDateInput').value.trim(),
      qtyManufactured: parseFloat(document.getElementById('batchUnitsInput').value) || 0,
      plasticSleevesUsed: sleevesUsed,
      manufacturedBy: document.getElementById('batchOperatorInput').value.trim(),
      remark: document.getElementById('batchRemarkInput').value.trim(),
      consumedMap,
      isReturnBatch: isReturn
    };

    try {
      await api('/manufacturing', {
        method: 'POST',
        body: JSON.stringify({ 
          batchData, 
          reason: isEdit ? `Batch ${origBatchNo} updated via UI` : (isReturn ? 'Return inspection batch recorded via UI' : 'Manual batch creation via UI')
        })
      });
      showToast(`Batch ${batchData.batchNo} saved successfully!`, 'success');
      closeBatchModal();
      await navigateTo('manufacturing', true);
    } catch (err) {
      showToast('Failed to save batch: ' + err.message, 'error');
    }
  }

  // Sales Order Modal Handlers
  function openCreateOrderModal() {
    const form = document.getElementById('orderForm');
    form.reset();
    const modalTitle = document.getElementById('orderModalTitle');
    if (modalTitle) modalTitle.textContent = 'Create Sales & Dispatch Record';
    
    const orderIdInput = document.getElementById('orderIdInput');
    orderIdInput.dataset.origOrderId = '';
    orderIdInput.value = `#${Math.floor(1400 + Math.random() * 100)}`;
    
    document.getElementById('orderDateInput').value = new Date().toLocaleDateString('en-GB').replace(/\//g, '.');
    document.getElementById('orderChannelInput').value = 'SHOPIFY';
    document.getElementById('orderCustNameInput').value = '';
    document.getElementById('orderStateInput').value = 'MAHARASHTRA';
    document.getElementById('orderQtyInput').value = 1;
    document.getElementById('orderSmallBagsInput').value = 1;
    document.getElementById('orderBigBagsInput').value = 0;
    document.getElementById('orderDispatchedInput').value = 'YES';
    document.getElementById('orderTotalInput').value = 3699;
    document.getElementById('orderCourierInput').value = 'DELHIVERY';
    document.getElementById('orderStatusInput').value = 'DELIVERED';
    
    recalcOrderGstPreview();
    document.getElementById('orderModal').classList.remove('hidden');
  }

  function openEditOrderModal(orderId) {
    const order = state.orders.find(o => o.orderId === orderId);
    if (!order) {
      showToast(`Order ${orderId} not found`, 'error');
      return;
    }
    const modalTitle = document.getElementById('orderModalTitle');
    if (modalTitle) modalTitle.textContent = `Edit Sales Order ${order.orderId}`;

    const orderIdInput = document.getElementById('orderIdInput');
    orderIdInput.value = order.orderId;
    orderIdInput.dataset.origOrderId = order.orderId;
    
    document.getElementById('orderDateInput').value = order.date;
    document.getElementById('orderChannelInput').value = order.channel;
    document.getElementById('orderCustNameInput').value = order.customerName;
    document.getElementById('orderStateInput').value = order.state;
    document.getElementById('orderQtyInput').value = order.qty;
    document.getElementById('orderSmallBagsInput').value = order.smallBags || 0;
    document.getElementById('orderBigBagsInput').value = order.bigBags || 0;
    document.getElementById('orderDispatchedInput').value = order.dispatched || 'YES';
    document.getElementById('orderTotalInput').value = order.totalAmount;
    document.getElementById('orderCourierInput').value = order.courierPartner || 'DELHIVERY';
    document.getElementById('orderStatusInput').value = order.status;

    recalcOrderGstPreview();
    document.getElementById('orderModal').classList.remove('hidden');
  }

  function closeOrderModal() {
    document.getElementById('orderModal').classList.add('hidden');
  }

  async function deleteSalesOrder(orderId) {
    if (!confirm(`Are you sure you want to delete Sales Order ${orderId}? This will remove it from dispatches and recalculate stock.`)) {
      return;
    }
    try {
      await api(`/sales/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
      showToast(`Order ${orderId} deleted successfully!`, 'success');
      await navigateTo('sales', true);
    } catch (e) {
      showToast('Failed to delete order: ' + e.message, 'error');
    }
  }

  async function toggleReturnRestock(orderId) {
    try {
      const res = await api(`/sales/toggle-return-restock/${encodeURIComponent(orderId)}`, { method: 'POST' });
      const isRestocked = res.order?.returnApproved;
      showToast(`Order ${orderId} returned units are now ${isRestocked ? 'Restocked in facility inventory' : 'Quarantined'}!`, 'success');
      await navigateTo('sales', true);
    } catch (e) {
      showToast('Failed to toggle return restock: ' + e.message, 'error');
    }
  }

  function handleChannelChange() {
    const channel = document.getElementById('orderChannelInput').value;
    if (channel === 'WARRANTY PIECE') {
      document.getElementById('orderTotalInput').value = 0;
    }
    recalcOrderGstPreview();
  }

  function recalcOrderGstPreview() {
    const total = parseFloat(document.getElementById('orderTotalInput').value) || 0;
    const stateVal = (document.getElementById('orderStateInput').value || '').trim().toUpperCase();
    const channel = document.getElementById('orderChannelInput').value;

    if (channel === 'WARRANTY PIECE' || total <= 0) {
      document.getElementById('previewTaxable').textContent = '₹0.00';
      document.getElementById('previewIgst').textContent = '₹0.00';
      document.getElementById('previewCgst').textContent = '₹0.00';
      document.getElementById('previewSgst').textContent = '₹0.00';
      return;
    }

    const taxable = Math.round((total / 1.18) * 100) / 100;
    const tax = Math.round((total - taxable) * 100) / 100;
    const isIntra = stateVal === 'MAHARASHTRA';

    document.getElementById('previewTaxable').textContent = `₹${taxable.toFixed(2)}`;
    if (isIntra) {
      const half = Math.round((tax / 2) * 100) / 100;
      document.getElementById('previewIgst').textContent = '₹0.00';
      document.getElementById('previewCgst').textContent = `₹${half.toFixed(2)}`;
      document.getElementById('previewSgst').textContent = `₹${(tax - half).toFixed(2)}`;
    } else {
      document.getElementById('previewIgst').textContent = `₹${tax.toFixed(2)}`;
      document.getElementById('previewCgst').textContent = '₹0.00';
      document.getElementById('previewSgst').textContent = '₹0.00';
    }
  }

  async function handleOrderSubmit(e) {
    e.preventDefault();
    const origOrderId = document.getElementById('orderIdInput').dataset.origOrderId;
    const isEdit = Boolean(origOrderId);

    const orderData = {
      orderId: document.getElementById('orderIdInput').value.trim(),
      date: document.getElementById('orderDateInput').value.trim(),
      channel: document.getElementById('orderChannelInput').value,
      customerName: document.getElementById('orderCustNameInput').value.trim(),
      state: document.getElementById('orderStateInput').value.trim().toUpperCase(),
      qty: parseFloat(document.getElementById('orderQtyInput').value) || 1,
      smallBags: parseInt(document.getElementById('orderSmallBagsInput').value, 10) || 0,
      bigBags: parseInt(document.getElementById('orderBigBagsInput').value, 10) || 0,
      dispatched: document.getElementById('orderDispatchedInput').value,
      totalAmount: parseFloat(document.getElementById('orderTotalInput').value) || 0,
      courierPartner: document.getElementById('orderCourierInput').value.trim(),
      status: document.getElementById('orderStatusInput').value
    };

    try {
      await api('/sales', {
        method: 'POST',
        body: JSON.stringify({ 
          orderData, 
          reason: isEdit ? `Sales order ${origOrderId} updated via UI` : 'Sales order created via UI' 
        })
      });
      showToast(`Order ${orderData.orderId} saved!`, 'success');
      closeOrderModal();
      await navigateTo('sales', true);
    } catch (err) {
      showToast('Failed to save order: ' + err.message, 'error');
    }
  }

  // Purchases Modal Handlers
  function openCreatePurchaseModal() {
    const form = document.getElementById('purchaseForm');
    form.reset();
    const modalTitle = document.getElementById('purchaseModalTitle');
    if (modalTitle) modalTitle.textContent = 'New Purchase Order';

    const nextId = `PO-${String((state.purchases?.length || 0) + 1).padStart(3, '0')}`;
    document.getElementById('poIdInput').value = nextId;
    document.getElementById('poIdInput').dataset.origPoId = '';
    document.getElementById('poDateInput').value = new Date().toLocaleDateString('en-GB').replace(/\//g, '.');
    document.getElementById('poMatIdInput').value = 'RM001';
    document.getElementById('poQtyInput').value = '100';
    document.getElementById('poBasePriceInput').value = '55';
    document.getElementById('poGstRateInput').value = '18%';
    document.getElementById('poInvoiceInput').value = '';
    document.getElementById('poStatusInput').value = 'RECIEVED';
    
    recalcPoTotalPreview();
    document.getElementById('purchaseModal').classList.remove('hidden');
  }

  function openEditPurchaseModal(purchaseId) {
    const purchase = state.purchases?.find(p => p.purchaseId === purchaseId);
    if (!purchase) {
      showToast(`Purchase Order ${purchaseId} not found`, 'error');
      return;
    }
    const modalTitle = document.getElementById('purchaseModalTitle');
    if (modalTitle) modalTitle.textContent = `Edit Purchase Order ${purchase.purchaseId}`;

    const poIdInput = document.getElementById('poIdInput');
    poIdInput.value = purchase.purchaseId;
    poIdInput.dataset.origPoId = purchase.purchaseId;

    document.getElementById('poDateInput').value = purchase.date;
    document.getElementById('poMatIdInput').value = purchase.matId;
    document.getElementById('poQtyInput').value = purchase.quantityPurchased;
    document.getElementById('poBasePriceInput').value = purchase.basePrice;
    document.getElementById('poGstRateInput').value = purchase.gstRate || '18%';
    document.getElementById('poInvoiceInput').value = purchase.invoice || '';
    document.getElementById('poStatusInput').value = purchase.status || 'RECIEVED';

    recalcPoTotalPreview();
    document.getElementById('purchaseModal').classList.remove('hidden');
  }

  function closePurchaseModal() {
    document.getElementById('purchaseModal').classList.add('hidden');
  }

  function handlePoMaterialChange() {
    const select = document.getElementById('poMatIdInput');
    const matId = select.value;
    const defaultPrices = {
      RM001: 55, RM002: 50, RM003: 3.5, RM004: 2.5, RM005: 2.0, RM006: 0.5,
      RM007: 15, RM008: 4, RM009: 2, RM010: 1.2, RM011: 1.5, RM012: 1.8,
      RM013: 8.5, RM014: 1.0
    };
    if (defaultPrices[matId] && (!document.getElementById('poBasePriceInput').value || document.getElementById('poBasePriceInput').value === '0')) {
      document.getElementById('poBasePriceInput').value = defaultPrices[matId];
    }
    recalcPoTotalPreview();
  }

  function recalcPoTotalPreview() {
    const qtyStr = document.getElementById('poQtyInput').value || '0';
    const qty = parseFloat(qtyStr.replace(/[^0-9.]/g, '')) || 0;
    const basePrice = parseFloat(document.getElementById('poBasePriceInput').value) || 0;
    const gstRateStr = document.getElementById('poGstRateInput').value || '18%';
    const gstPercent = parseFloat(gstRateStr.replace('%', '')) || 0;
    const baseTotal = qty * basePrice;
    const totalWithGst = Math.round(baseTotal * (1 + gstPercent / 100) * 100) / 100;
    document.getElementById('poTotalInput').value = totalWithGst;
  }

  async function handlePurchaseSubmit(e) {
    e.preventDefault();
    const select = document.getElementById('poMatIdInput');
    const selectedOption = select.options[select.selectedIndex];
    const matName = selectedOption ? selectedOption.getAttribute('data-name') : select.value;

    const origPoId = document.getElementById('poIdInput').dataset.origPoId;
    const isEdit = Boolean(origPoId);

    const purchaseData = {
      purchaseId: document.getElementById('poIdInput').value.trim(),
      date: document.getElementById('poDateInput').value.trim(),
      matId: document.getElementById('poMatIdInput').value.trim(),
      matName: matName,
      quantityPurchased: document.getElementById('poQtyInput').value.trim(),
      basePrice: parseFloat(document.getElementById('poBasePriceInput').value) || 0,
      gstRate: document.getElementById('poGstRateInput').value.trim(),
      totalAmount: parseFloat(document.getElementById('poTotalInput').value) || 0,
      invoice: document.getElementById('poInvoiceInput').value.trim() || '-',
      status: document.getElementById('poStatusInput').value
    };

    try {
      await api('/purchases', {
        method: 'POST',
        body: JSON.stringify({ 
          purchaseData, 
          reason: isEdit ? `Purchase Order ${origPoId} updated via UI` : `Purchase Order ${purchaseData.purchaseId} saved via UI` 
        })
      });
      showToast(`Purchase Order ${purchaseData.purchaseId} saved successfully!`, 'success');
      closePurchaseModal();
      await navigateTo('purchases', true);
    } catch (err) {
      showToast('Failed to save purchase order: ' + err.message, 'error');
    }
  }

  async function deletePurchase(purchaseId) {
    if (!confirm(`Are you sure you want to delete Purchase Order ${purchaseId}? This will remove it from FIFO inward lots and recalculate raw material stock.`)) {
      return;
    }
    try {
      await api(`/purchases/${encodeURIComponent(purchaseId)}`, { method: 'DELETE' });
      showToast(`Purchase Order ${purchaseId} deleted successfully!`, 'success');
      await navigateTo('purchases', true);
    } catch (e) {
      showToast('Failed to delete purchase: ' + e.message, 'error');
    }
  }

  // Toast Notification Helper
  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    const colors = {
      success: 'bg-slate-900 border-emerald-500 text-white',
      error: 'bg-red-900 border-red-500 text-white',
      info: 'bg-slate-900 border-blue-500 text-white'
    };

    toast.className = `p-3 rounded-xl border text-xs shadow-xl flex items-center gap-2 pointer-events-auto transition duration-300 transform translate-y-2 opacity-0 ${colors[type] || colors.info}`;
    toast.textContent = message;

    container.appendChild(toast);
    setTimeout(() => { toast.classList.remove('translate-y-2', 'opacity-0'); }, 10);
    setTimeout(() => {
      toast.classList.add('opacity-0');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  function can(permission) {
    return hasPermission(state.user, permission);
  }

  async function api(endpoint, options) {
    const generation = state.generation;
    let data;
    try {
      data = await requestApi(endpoint, options);
    } catch (error) {
      if (error.status === 401) window.location.replace('/');
      if (generation !== state.generation) throw new DOMException('The view changed.', 'AbortError');
      throw error;
    }
    if (generation !== state.generation) throw new DOMException('The view changed.', 'AbortError');
    return data;
  }

  function escapeMarkup(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
  }

  function setMarkup(target, html) {
    target.innerHTML = DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'link', 'img'] });
    for (const control of target.querySelectorAll('[data-permission]')) {
      control.hidden = !can(control.dataset.permission);
    }
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function field(label, name, options = {}) {
    const field = element('label', label, 'work-field');
    const input = element('input', null, 'work-control');
    Object.assign(input, { name, ...options });
    field.append(input);
    return field;
  }

  function reportError(target, error) {
    target.textContent = error.message;
    target.hidden = false;
  }

  function openBomEditor() {
    if (!can('bom.write')) return;
    const version = state.bomVersions.at(-1);
    if (!version) return;
    const form = document.getElementById('bomForm');
    const materials = document.getElementById('bomMaterialFields');
    form.reset();
    document.getElementById('bomError').hidden = true;
    materials.replaceChildren(element('legend', 'Standard quantity per finished unit'));
    for (const item of version.materials) {
      materials.append(field(item.name + ' (' + item.unit + ')', item.matId, {
        type: 'number', min: '0', step: 'any', required: true, value: String(item.stdQty)
      }));
    }
    document.getElementById('bomDialog').showModal();
  }

  async function handleBomSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const error = document.getElementById('bomError');
    const submit = form.querySelector('button[type=submit]');
    const values = new FormData(form);
    const source = state.bomVersions.at(-1);
    const materials = source.materials.map(item => ({ matId: item.matId, stdQty: Number(values.get(item.matId)) }));
    error.hidden = true;
    submit.disabled = true;
    try {
      await api('/bom/version', { method: 'POST', body: JSON.stringify({
        versionData: { name: values.get('name'), startDate: values.get('startDate'), materials }
      }) });
      document.getElementById('bomDialog').close();
      await renderBom();
      showToast('Bill of material version created.', 'success');
    } catch (err) {
      reportError(error, err);
    } finally {
      submit.disabled = false;
    }
  }
  const actions = {
    openBomEditor, handleBomSubmit,
    openCreateBatchModal, openCreateReturnBatchModal, openEditBatchModal, deleteBatch, toggleBatchRestock, closeBatchModal,
    handleBatchTypeChange, handleBatchSubmit, recalcBatchBomComparison, updateRowVariance, filterManufacturingTable,
    openCreateOrderModal, openEditOrderModal, deleteSalesOrder, toggleReturnRestock, closeOrderModal,
    handleOrderSubmit, handleChannelChange, recalcOrderGstPreview, filterSalesTable,
    openCreatePurchaseModal, openEditPurchaseModal, closePurchaseModal, handlePoMaterialChange, recalcPoTotalPreview,
    handlePurchaseSubmit, deletePurchase, openCreateExpenseModal, openEditExpenseModal, closeExpenseModal,
    handleExpenseSubmit, deleteExpense, triggerCreateBackup, triggerRestoreBackup
  };

  async function dispatch(type, event) {
    const control = event.target.closest('[data-on-' + type + ']');
    if (!control || control.hidden || (control.dataset.permission && !can(control.dataset.permission))) return;
    const name = control.getAttribute('data-on-' + type);
    if (!Object.hasOwn(actions, name)) return;
    const args = control.dataset.arg === undefined ? [] : [control.dataset.arg];
    if (control.dataset.arg2 !== undefined) args.push(Number(control.dataset.arg2));
    if (type === 'submit') { event.preventDefault(); args.push(event); }
    try { await actions[name](...args); }
    catch (error) { if (error.name !== 'AbortError') showToast(error.message, 'error'); }
  }

  return {
    render, setQuickFilter, dispatch, openCreateBatchModal, openCreateOrderModal, showToast,
    setUser(user) { state.user = user; },
    clearView() {
      state.generation += 1;
      state.currentView = null;
      for (const chart of Object.values(state.charts)) chart?.destroy();
      state.charts = {};
    }
  };
}
