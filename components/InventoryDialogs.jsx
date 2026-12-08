export default function InventoryDialogs() {
  function waitForSave(event) {
    if (event.currentTarget.querySelector('button[type=submit]:disabled')) event.preventDefault();
  }

  return <>
  <dialog aria-labelledby="bom-dialog-title" id="bomDialog" className="work-card w-full max-w-xl max-h-[90vh] overflow-auto">
    <div className="work-lead"><h3 id="bom-dialog-title">New bill of material version</h3><form method="dialog"><button type="submit" className="work-button">Close</button></form></div>
    <form id="bomForm" data-on-submit="handleBomSubmit" className="work-form">
      <label className="work-field">Version name<input className="work-control" name="name" required maxLength="100" /></label>
      <label className="work-field">Effective date<input className="work-control" name="startDate" type="date" required /></label>
      <fieldset id="bomMaterialFields" className="permission-list"></fieldset>
      <p id="bomError" className="sign-error" role="alert" hidden></p>
      <button type="submit" className="work-primary">Create version</button>
    </form>
  </dialog>

  {/*  2. Create / Edit Manufacturing Batch Modal  */}
  <dialog id="batchModal" className="record-dialog" aria-labelledby="batchModalTitle" onCancel={waitForSave}>
    <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
        <div>
          <h3 id="batchModalTitle" className="text-base font-bold text-slate-800">Create Manufacturing Batch</h3>
          <p className="text-xs text-slate-500">Record actual material consumption driven by physical usage.</p>
        </div>
        <button type="button" aria-label="Close dialog" data-on-click="closeBatchModal" className="text-slate-400 hover:text-slate-600 text-lg">&times;</button>
      </div>

      <form id="batchForm" data-on-submit="handleBatchSubmit" className="p-6 overflow-y-auto custom-scrollbar space-y-4">
        {/*  Batch Type Selector  */}
        <div className="flex items-center gap-6 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
          <span className="font-bold text-slate-700">Batch Type:</span>
          <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
            <input type="radio" name="batchTypeOption" id="batchTypeRegular" defaultValue="REGULAR" defaultChecked data-on-change="handleBatchTypeChange" data-arg="REGULAR" className="text-blue-600 focus:ring-blue-500" />
            <span>Regular Production Batch (Consumes Raw Materials)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-medium text-amber-800">
            <input type="radio" name="batchTypeOption" id="batchTypeReturn" defaultValue="RETURN" data-on-change="handleBatchTypeChange" data-arg="RETURN" className="text-amber-600 focus:ring-amber-500" />
            <span className="font-bold">Return Inspection Batch (Zero Raw Materials)</span>
          </label>
        </div>

        <div id="returnBatchInfoBanner" className="hidden p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
          <strong>ℹ️ Return Inspection Batch:</strong> Records returned finished goods that have been inspected, tested, and repackaged. Raw material consumption is set to 0 so chemical balls and components are not deducted twice. Only plastic sleeves used for repackaging are deducted.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label htmlFor="batchNoInput" className="block text-xs font-semibold text-slate-700 mb-1">Batch Number *</label>
            <input type="text" id="batchNoInput" required placeholder="e.g. B020" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="batchDateInput" className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
            <input type="text" id="batchDateInput" required placeholder="DD.MM.YYYY" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="batchUnitsInput" className="block text-xs font-semibold text-slate-700 mb-1">Units Produced *</label>
            <input type="number" id="batchUnitsInput" required min="1" step="1" data-on-input="recalcBatchBomComparison" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="batchSleevesInput" className="block text-xs font-semibold text-slate-700 mb-1" title="Separate field htmlFor plastic sleeves used">Plastic Sleeves Used *</label>
            <input type="number" id="batchSleevesInput" required min="0" step="1" placeholder="e.g. 15" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="batchOperatorInput" className="block text-xs font-semibold text-slate-700 mb-1">Operator Name</label>
            <input type="text" id="batchOperatorInput" placeholder="e.g. MAYURI" className="w-full text-xs p-2 border rounded-lg border-slate-300" />
          </div>
          <div>
            <label htmlFor="batchRemarkInput" className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input type="text" id="batchRemarkInput" placeholder="Optional notes" className="w-full text-xs p-2 border rounded-lg border-slate-300" />
          </div>
        </div>

        {/*  BOM vs Actual Consumption Comparison Table  */}
        <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden">
          <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex justify-between items-center">
            <span className="text-xs font-bold text-slate-700">Raw Material Consumption (14 Materials)</span>
            <span id="effectiveBomLabel" className="text-[11px] text-blue-600 font-medium">BOM: Table 2 (Anti-Scalant 0.6 kg, Polyphosphate 0.4 kg)</span>
          </div>
          <div className="max-h-56 overflow-y-auto custom-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 sticky top-0 border-b">
                <tr>
                  <th className="p-2 pl-4">Material</th>
                  <th className="p-2">Standard Qty</th>
                  <th className="p-2">Actual Consumed *</th>
                  <th className="p-2">Variance</th>
                </tr>
              </thead>
              <tbody id="batchMaterialInputsBody" className="divide-y divide-slate-100">
                {/*  Dynamically populated  */}
              </tbody>
            </table>
          </div>
        </div>

        <p className="sign-error" data-record-error role="alert" hidden></p>
        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <button type="button" data-on-click="closeBatchModal" className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button type="submit" id="saveBatchSubmitBtn" className="px-5 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-sm">Save & Recalculate FIFO</button>
        </div>
      </form>
    </div>
  </dialog>

  {/*  3. Create / Edit Sales Order Modal  */}
  <dialog id="orderModal" className="record-dialog" aria-labelledby="orderModalTitle" onCancel={waitForSave}>
    <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
        <h3 id="orderModalTitle" className="text-base font-bold text-slate-800">Create Sales & Dispatch Record</h3>
        <button type="button" aria-label="Close dialog" data-on-click="closeOrderModal" className="text-slate-400 hover:text-slate-600 text-lg">&times;</button>
      </div>

      <form id="orderForm" data-on-submit="handleOrderSubmit" className="p-6 overflow-y-auto custom-scrollbar space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="orderIdInput" className="block text-xs font-semibold text-slate-700 mb-1">Order ID *</label>
            <input type="text" id="orderIdInput" required placeholder="#1415 or Amazon ID" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderDateInput" className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
            <input type="text" id="orderDateInput" required placeholder="DD.MM.YYYY" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderChannelInput" className="block text-xs font-semibold text-slate-700 mb-1">Channel *</label>
            <select id="orderChannelInput" data-on-change="handleChannelChange" className="w-full text-xs p-2 border rounded-lg border-slate-300">
              <option value="SHOPIFY">SHOPIFY</option>
              <option value="AMAZON">AMAZON</option>
              <option value="FLIPKART">FLIPKART</option>
              <option value="WARRANTY PIECE">WARRANTY PIECE (Free Replacement)</option>
              <option value="DIRECT">DIRECT</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="orderCustNameInput" className="block text-xs font-semibold text-slate-700 mb-1">Customer Name *</label>
            <input type="text" id="orderCustNameInput" required placeholder="Full Name" className="w-full text-xs p-2 border rounded-lg border-slate-300" />
          </div>
          <div>
            <label htmlFor="orderStateInput" className="block text-xs font-semibold text-slate-700 mb-1">State *</label>
            <input type="text" id="orderStateInput" required data-on-input="recalcOrderGstPreview" placeholder="e.g. MAHARASHTRA, DELHI" className="w-full text-xs p-2 border rounded-lg border-slate-300 uppercase" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="orderQtyInput" className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
            <input type="number" id="orderQtyInput" required min="1" step="1" defaultValue="1" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderSmallBagsInput" className="block text-xs font-semibold text-slate-700 mb-1">Small Bags (₹5)</label>
            <input type="number" id="orderSmallBagsInput" min="0" step="1" defaultValue="0" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderBigBagsInput" className="block text-xs font-semibold text-slate-700 mb-1">Big Bags (₹10)</label>
            <input type="number" id="orderBigBagsInput" min="0" step="1" defaultValue="0" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderDispatchedInput" className="block text-xs font-semibold text-slate-700 mb-1">Dispatched? *</label>
            <select id="orderDispatchedInput" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-bold text-blue-700">
              <option value="YES">YES (Deduct FG Stock)</option>
              <option value="NO">NO (Pending Dispatch)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="orderTotalInput" className="block text-xs font-semibold text-slate-700 mb-1">Total Amount (Inc. GST) *</label>
            <input type="number" id="orderTotalInput" step="0.01" required data-on-input="recalcOrderGstPreview" placeholder="e.g. 3699" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="orderCourierInput" className="block text-xs font-semibold text-slate-700 mb-1">Courier Partner</label>
            <input type="text" id="orderCourierInput" className="w-full text-xs p-2 border rounded-lg border-slate-300" />
          </div>
          <div>
            <label htmlFor="orderStatusInput" className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select id="orderStatusInput" className="w-full text-xs p-2 border rounded-lg border-slate-300">
              <option value="PENDING">PENDING</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="IN_TRANSIT">IN TRANSIT</option>
              <option value="RETURNED">RETURNED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
        </div>

        {/*  Real-time GST preview box  */}
        <div id="gstPreviewBox" className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs flex justify-between text-slate-700">
          <div>Taxable Amount: <span id="previewTaxable" className="font-bold font-mono">₹0.00</span></div>
          <div>IGST: <span id="previewIgst" className="font-bold font-mono">₹0.00</span></div>
          <div>CGST: <span id="previewCgst" className="font-bold font-mono">₹0.00</span></div>
          <div>SGST: <span id="previewSgst" className="font-bold font-mono">₹0.00</span></div>
        </div>

        <p className="sign-error" data-record-error role="alert" hidden></p>
        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <button type="button" data-on-click="closeOrderModal" className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button type="submit" className="px-5 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm">Save Sales Order</button>
        </div>
      </form>
    </div>
  </dialog>

  {/*  3B. Create / Edit Purchase Order Modal (Owner Only)  */}
  <dialog id="purchaseModal" className="record-dialog" aria-labelledby="purchaseModalTitle" onCancel={waitForSave}>
    <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
        <div>
          <h3 id="purchaseModalTitle" className="text-base font-bold text-slate-800">New Purchase Order</h3>
          <p className="text-xs text-slate-500">Inward raw materials with landed base price and GST.</p>
        </div>
        <button type="button" aria-label="Close dialog" data-on-click="closePurchaseModal" className="text-slate-400 hover:text-slate-600 text-lg">&times;</button>
      </div>

      <form id="purchaseForm" data-on-submit="handlePurchaseSubmit" className="p-6 overflow-y-auto custom-scrollbar space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="poIdInput" className="block text-xs font-semibold text-slate-700 mb-1">Purchase ID (PO #) *</label>
            <input type="text" id="poIdInput" required placeholder="e.g. PO-011" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="poDateInput" className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
            <input type="text" id="poDateInput" required placeholder="DD.MM.YYYY" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="poMatIdInput" className="block text-xs font-semibold text-slate-700 mb-1">Raw Material *</label>
            <select id="poMatIdInput" data-on-change="handlePoMaterialChange" className="w-full text-xs p-2 border rounded-lg border-slate-300">
              <option value="RM001" data-name="ANTI-SCALANT BALLS">RM001 - ANTI-SCALANT BALLS</option>
              <option value="RM002" data-name="POLYPHOSPHATE">RM002 - POLYPHOSPHATE</option>
              <option value="RM003" data-name="CLOTH BAG">RM003 - CLOTH BAG</option>
              <option value="RM004" data-name="WOVEN CLOTH">RM004 - WOVEN CLOTH</option>
              <option value="RM005" data-name="NON WOVEN CLOTH">RM005 - NON WOVEN CLOTH</option>
              <option value="RM006" data-name="CABLE TIE">RM006 - CABLE TIE</option>
              <option value="RM007" data-name="BLUE CONTAINOR">RM007 - BLUE CONTAINOR</option>
              <option value="RM008" data-name="BIG CAP">RM008 - BIG CAP</option>
              <option value="RM009" data-name="SMALL CAPS">RM009 - SMALL CAPS</option>
              <option value="RM010" data-name="STRING">RM010 - STRING</option>
              <option value="RM011" data-name="BROUCHER">RM011 - BROUCHER</option>
              <option value="RM012" data-name="PLASTIC SLEEVES">RM012 - PLASTIC SLEEVES</option>
              <option value="RM013" data-name="PACKAGING BOX">RM013 - PACKAGING BOX</option>
              <option value="RM014" data-name="ROUND STICKER">RM014 - ROUND STICKER</option>
            </select>
          </div>
          <div>
            <label htmlFor="poQtyInput" className="block text-xs font-semibold text-slate-700 mb-1">Quantity Purchased *</label>
            <input type="text" id="poQtyInput" required placeholder="e.g. 500 or 50 kg" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="poBasePriceInput" className="block text-xs font-semibold text-slate-700 mb-1">Base Price / Unit (₹) *</label>
            <input type="number" id="poBasePriceInput" step="0.01" required data-on-input="recalcPoTotalPreview" placeholder="e.g. 55" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono" />
          </div>
          <div>
            <label htmlFor="poGstRateInput" className="block text-xs font-semibold text-slate-700 mb-1">GST Rate</label>
            <select id="poGstRateInput" data-on-change="recalcPoTotalPreview" className="w-full text-xs p-2 border rounded-lg border-slate-300">
              <option value="18%">18%</option>
              <option value="12%">12%</option>
              <option value="5%">5%</option>
              <option value="0%">0%</option>
            </select>
          </div>
          <div>
            <label htmlFor="poTotalInput" className="block text-xs font-semibold text-slate-700 mb-1">Total (Inc. GST) ₹</label>
            <input type="number" id="poTotalInput" readOnly step="0.01" placeholder="Calculated" className="w-full text-xs p-2 border rounded-lg border-slate-300 font-mono bg-slate-50" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="poInvoiceInput" className="block text-xs font-semibold text-slate-700 mb-1">Invoice Number</label>
            <input type="text" id="poInvoiceInput" placeholder="e.g. INV-2026-99" className="w-full text-xs p-2 border rounded-lg border-slate-300" />
          </div>
          <div>
            <label htmlFor="poStatusInput" className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select id="poStatusInput" className="w-full text-xs p-2 border rounded-lg border-slate-300" required>
              <option value="">Select status</option>
              <option value="RECIEVED">Received</option>
              <option value="ORDERED">Ordered</option>
              <option value="IN_TRANSIT">In transit</option>
            </select>
          </div>
        </div>

        <p className="sign-error" data-record-error role="alert" hidden></p>
        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <button type="button" data-on-click="closePurchaseModal" className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button type="submit" className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm">Save Purchase Order</button>
        </div>
      </form>
    </div>
  </dialog>

  {/*  5. Operating Expense Modal  */}
  <dialog id="expenseModal" className="record-dialog" aria-labelledby="expenseModalTitle" onCancel={waitForSave}>
    <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
        <h3 id="expenseModalTitle" className="text-base font-bold text-slate-800">Add Operating Expense</h3>
        <button type="button" data-on-click="closeExpenseModal" className="text-slate-400 hover:text-slate-600 text-lg leading-none">&times;</button>
      </div>
      <form id="expenseForm" data-on-submit="handleExpenseSubmit" className="p-6 space-y-4">
        <input type="hidden" id="exp-id" defaultValue="" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700 mb-1">Expense Date *</label>
            <input type="date" id="exp-date" required className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none" />
          </div>
          <div>
            <label htmlFor="exp-category" className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
            <select id="exp-category" required className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white">
              <option value="RENT">Factory / Warehouse Rent</option>
              <option value="ELECTRICITY">Power & Utility Bills</option>
              <option value="MARKETING">Meta / Google Ads & Marketing</option>
              <option value="SALARIES">Staff & Labour Salaries</option>
              <option value="SHIPPING">Extra Freight & Transport</option>
              <option value="PACKAGING">Packaging Consumables & Tape</option>
              <option value="MAINTENANCE">Equipment Maintenance & Repairs</option>
              <option value="SOFTWARE">Software & Cloud Subscriptions</option>
              <option value="MISCELLANEOUS">Miscellaneous / Other</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="exp-description" className="block text-xs font-semibold text-slate-700 mb-1">Description / Payee *</label>
          <input type="text" id="exp-description" required placeholder="e.g. Meta Ads campaign, Factory landlord, Packing tape bulk order" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-amount" className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹) *</label>
            <input type="number" id="exp-amount" step="0.01" min="0" required placeholder="0.00" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none" />
          </div>
          <div>
            <label htmlFor="exp-paymentMode" className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
            <select id="exp-paymentMode" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white">
              <option value="UPI">UPI / QR</option>
              <option value="BANK_TRANSFER">NEFT / RTGS / IMPS</option>
              <option value="CARD">Credit / Debit Card</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-invoiceRef" className="block text-xs font-semibold text-slate-700 mb-1">Invoice / Reference No</label>
            <input type="text" id="exp-invoiceRef" placeholder="e.g. INV-2024-089 or UTR No" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none" />
          </div>
          <div>
            <label htmlFor="exp-notes" className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input type="text" id="exp-notes" placeholder="Optional notes" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none" />
          </div>
        </div>

        <p className="sign-error" data-record-error role="alert" hidden></p>
        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <button type="button" data-on-click="closeExpenseModal" className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button type="submit" id="saveExpenseSubmitBtn" className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm">Save Expense</button>
        </div>
      </form>
    </div>
  </dialog>

  </>;
}
