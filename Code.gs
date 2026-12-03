/**
 * ============================================================================
 * SukiTab v19.5 — Nichel Karenderya POS & Utang Ledger Backend (Google Apps Script)
 * ============================================================================
 * Header-Aware & Dual-Tab Merged Edition:
 *   - Maps your existing Google Sheet columns by Row 1 header names first:
 *     * Orders:       Payment_Status / Status, Order_Total / Total, Payment_Method / Method
 *     * Products:     Stock_Quantity / Stock, Product_Name / Name, Stock_Status
 *     * Payments:     Amount_Paid / Amount
 *     * OrderDetails: Reads & merges both Order_Details and OrderDetails
 *     * AuditLogs:    Reads & merges both Audit_Logs and AuditLogs
 *     * VoidLogs:     Reads & merges both Void_Logs and VoidLogs
 *   - Works directly as an Apps Script Web App (/exec serves index.html) AND as a
 *     JSON API endpoint for GitHub Pages with zero manual edits required.
 * ============================================================================
 */

const SHEET_SCHEMA = {
  Products:     ['Product_ID', 'Name', 'Price', 'Stock', 'Category'],
  Customers:    ['Customer_ID', 'Name', 'Phone', 'Total_Credit', 'Total_Paid', 'Balance', 'Status', 'Archived_Info'],
  Orders:       ['Order_ID', 'Date', 'Time', 'Customer_ID', 'Customer_Name', 'Total', 'Method', 'Status', 'Due_Date', 'Operator', 'Void_Info', 'Payment_Ref'],
  OrderDetails: ['Detail_ID', 'Order_ID', 'Product_ID', 'Qty', 'Line_Total'],
  Payments:     ['Payment_ID', 'Date', 'Time', 'Customer_ID', 'Amount', 'Operator', 'Method', 'Note'],
  Expenses:     ['Expense_ID', 'Date', 'Time', 'Amount', 'Description', 'Operator'],
  VoidLogs:     ['Void_ID', 'Order_ID', 'Customer_Name', 'Original_Total', 'Reason', 'Authorized_By', 'Voided_At'],
  AuditLogs:    ['Log_ID', 'Timestamp', 'Category', 'Badge', 'Title', 'Details', 'Reason', 'Verified_By', 'Ref_ID', 'Customer_ID'],
  Settings:     ['Key', 'Value'],
  QRCodes:      ['Account_ID', 'Chunk_Index', 'Data_Chunk']
};

// Existing sheet headers are listed FIRST so Row 1 lookup always binds to your live columns
const HEADER_ALIASES = {
  product_id: ['product_id', 'productid', 'item_id', 'id'],
  name: ['product_name', 'name', 'item_name', 'dish_name', 'customer_name'],
  price: ['price', 'unit_price', 'selling_price'],
  stock: ['stock_quantity', 'stock', 'qty', 'quantity', 'stock_qty', 'remaining'],
  stock_status: ['stock_status', 'stockstatus'],
  category: ['category', 'cat', 'type'],

  customer_id: ['customer_id', 'customerid', 'cust_id', 'suki_id'],
  phone: ['phone', 'mobile', 'contact', 'phone_number'],
  total_credit: ['total_credit', 'totalcredit', 'credit', 'total_utang'],
  total_paid: ['total_paid', 'totalpaid', 'paid', 'payments'],
  balance: ['current_balance', 'balance', 'utang_balance', 'remaining_balance'],
  status: ['payment_status', 'status', 'account_status', 'order_status'],
  archived_info: ['archived_info', 'archivedinfo', 'archive_note'],

  order_id: ['order_id', 'orderid', 'receipt_id', 'transaction_id'],
  date: ['date', 'order_date', 'txn_date', 'payment_date', 'expense_date'],
  time: ['time', 'order_time', 'txn_time', 'payment_time', 'expense_time'],
  customer_name: ['customer_name', 'customername', 'customer', 'suki_name', 'client_name'],
  total: ['order_total', 'total', 'amount', 'grand_total'],
  method: ['payment_method', 'method', 'pay_method', 'mode'],
  due_date: ['due_date', 'duedate', 'due', 'cutoff_date', 'payday_due'],
  operator: ['operator', 'staff', 'staff_on_duty', 'cashier', 'recorded_by', 'handled_by'],
  void_info: ['void_info', 'voidinfo', 'void_reason', 'void_notes'],
  payment_ref: ['payment_ref', 'paymentref', 'ref', 'reference', 'ref_no', 'note', 'notes'],

  detail_id: ['detail_id', 'detailid', 'line_id'],
  qty: ['quantity', 'qty', 'count'],
  line_total: ['line_total', 'linetotal', 'subtotal', 'amount'],

  payment_id: ['payment_id', 'paymentid', 'pay_id'],
  amount: ['amount_paid', 'amount', 'paid_amount', 'total'],
  note: ['note', 'notes', 'reference', 'payment_ref', 'remarks'],

  expense_id: ['expense_id', 'expenseid', 'exp_id'],
  description: ['description', 'desc', 'expense_desc', 'details', 'item'],

  void_id: ['void_id', 'voidid'],
  original_total: ['original_total', 'originaltotal', 'orig_total', 'amount'],
  reason: ['reason', 'void_reason', 'remarks'],
  authorized_by: ['authorized_by', 'authorizedby', 'approved_by', 'operator'],
  voided_at: ['voided_at', 'voidedat', 'timestamp', 'date'],

  log_id: ['log_id', 'logid', 'audit_id'],
  timestamp: ['timestamp', 'date_time', 'created_at', 'time'],
  badge: ['badge', 'tag', 'action_type'],
  title: ['title', 'summary', 'event'],
  details: ['details', 'description', 'changes'],
  verified_by: ['verified_by', 'verifiedby', 'staff', 'operator', 'by'],
  ref_id: ['ref_id', 'refid', 'reference_id', 'order_id'],

  key: ['key', 'setting_key', 'name'],
  value: ['value', 'setting_value', 'data'],
  account_id: ['account_id', 'accountid', 'acc_id'],
  chunk_index: ['chunk_index', 'chunkindex', 'part', 'index'],
  data_chunk: ['data_chunk', 'datachunk', 'chunk', 'data']
};

const QR_CHUNK_SIZE = 40000;

/* ============================================================================
   WEB APP ENTRY POINTS (doGet & doPost)
   ============================================================================ */

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (String(params.action || '') === 'getPublicMenu') {
      return jsonResponse_(getPublicMenu());
    }
    if (String(params.action || '') === 'status') {
      const ss = getSpreadsheet_();
      return jsonResponse_({
        success: true,
        app: 'SukiTab v19.5 API',
        status: 'online',
        sheetName: ss.getName(),
        syncedAt: nowStamp_()
      });
    }
    return HtmlService.createHtmlOutputFromFile('index')
      .setTitle('SukiTab v19.5 — Nichel Karenderya POS')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (err) {
    return jsonResponse_({ success: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();
    const args = Array.isArray(body.args) ? body.args : [];
    const providedSecret = String(body.secret || '').trim();
    const fastAck = body.fastAck === true;

    const expectedSecret = String(PropertiesService.getScriptProperties().getProperty('SUKITAB_API_SECRET') || '').trim();
    if (expectedSecret && action !== 'getPublicMenu' && providedSecret !== expectedSecret) {
      return jsonResponse_({ success: false, error: 'Unauthorized API secret.' });
    }

    const handlers = {
      getAppData: getAppData,
      getPublicMenu: getPublicMenu,
      submitOrder: submitOrder,
      voidOrder: voidOrder,
      updateOrderRecord: updateOrderRecord,
      updatePaymentRecord: updatePaymentRecord,
      updateExpenseRecord: updateExpenseRecord,
      saveProduct: saveProduct,
      deleteProduct: deleteProduct,
      saveCustomer: saveCustomer,
      archiveCustomer: archiveCustomer,
      restoreCustomer: restoreCustomer,
      recordExistingDebt: recordExistingDebt,
      recordDebtPayment: recordDebtPayment,
      recordExpense: recordExpense,
      saveAppSettings: saveAppSettings,
      saveStatementPortion: saveStatementPortion,
      updateCustomerAndDebts: updateCustomerAndDebts,
      logAuditEvent: logAuditEvent
    };

    // Fast-Ack mode skips full 10-sheet getAppData() serialization on write mutations (99% smaller payload)
    globalThis.__SUKITAB_FAST_ACK__ = fastAck;

    if (action === 'batchSync') {
      const jobs = Array.isArray(args[0]) ? args[0] : [];
      const needSnapshot = args[1] === true;
      globalThis.__SUKITAB_FAST_ACK__ = !needSnapshot;
      const results = [];
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i] || {};
        const jAct = String(j.action || '').trim();
        const jArgs = Array.isArray(j.args) ? j.args : [];
        if (!handlers[jAct]) {
          return jsonResponse_({ success: false, error: 'Unknown batch action: ' + jAct, completedCount: i });
        }
        const r = handlers[jAct].apply(null, jArgs);
        if (r && r.success === false) {
          return jsonResponse_({ success: false, error: r.error || 'Batch item failed', completedCount: i });
        }
        results.push({ id: j.id || '', action: jAct, ok: true });
      }
      if (needSnapshot) {
        const snap = getAppData();
        snap.batchCompleted = results.length;
        return jsonResponse_(snap);
      }
      return jsonResponse_({
        success: true,
        fastAck: true,
        batchCompleted: results.length,
        syncedAt: nowStamp_()
      });
    }

    if (!handlers[action]) {
      return jsonResponse_({ success: false, error: 'Unknown action: ' + action });
    }

    const result = handlers[action].apply(null, args);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ success: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
   SPREADSHEET INITIALIZATION & HEADER-AWARE COLUMN MAPPING
   ============================================================================ */

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function setupSukiTabSheets() {
  const ss = getSpreadsheet_();
  ensureAllSheets_(ss);
  return { success: true, sheetName: ss.getName(), tabs: Object.keys(SHEET_SCHEMA) };
}

function normalizeHeaderKey_(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

let _sheetsEnsuredThisRun_ = false;
function ensureAllSheets_(ss) {
  if (_sheetsEnsuredThisRun_) return;
  Object.keys(SHEET_SCHEMA).forEach(function(name) {
    ensureSheet_(ss, name, SHEET_SCHEMA[name]);
  });
  _sheetsEnsuredThisRun_ = true;
}

function ensureSheet_(ss, name, expectedHeaders) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sh.getRange(1, 1, 1, expectedHeaders.length)
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sh.setFrozenRows(1);
    return sh;
  }

  const lastCol = Math.max(1, sh.getLastColumn());
  const existingHeaders = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const existingNorm = existingHeaders.map(normalizeHeaderKey_);

  const missing = [];
  expectedHeaders.forEach(function(h) {
    const canon = normalizeHeaderKey_(h);
    const aliases = HEADER_ALIASES[canon] || [canon];
    const found = aliases.some(function(al) { return existingNorm.indexOf(al) !== -1; });
    if (!found) missing.push(h);
  });

  if (missing.length > 0) {
    const startCol = lastCol + 1;
    sh.getRange(1, startCol, 1, missing.length)
      .setValues([missing])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
  }
  return sh;
}

/**
 * Resolves the primary active sheet when both underscore (e.g. Order_Details)
 * and camelCase (e.g. OrderDetails) tabs exist in the workbook.
 */
function resolvePrimarySheet_(ss, candidateNames, fallbackName, expectedHeaders) {
  for (let i = 0; i < candidateNames.length; i++) {
    const s = ss.getSheetByName(candidateNames[i]);
    if (s && s.getLastRow() > 1) return s;
  }
  for (let i = 0; i < candidateNames.length; i++) {
    const s = ss.getSheetByName(candidateNames[i]);
    if (s) return s;
  }
  return ensureSheet_(ss, fallbackName, expectedHeaders);
}

function getAllExistingSheets_(ss, candidateNames, fallbackName, expectedHeaders) {
  const found = [];
  candidateNames.forEach(function(nm) {
    const s = ss.getSheetByName(nm);
    if (s) found.push(s);
  });
  if (found.length === 0) {
    found.push(ensureSheet_(ss, fallbackName, expectedHeaders));
  }
  return found;
}

function buildColMap_(sh, expectedHeaders) {
  const lastCol = Math.max(1, sh.getLastColumn());
  const hdrRow = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const normRow = hdrRow.map(normalizeHeaderKey_);
  const map = { _width: lastCol, _normRow: normRow };

  expectedHeaders.forEach(function(h, fallbackIdx) {
    const canon = normalizeHeaderKey_(h);
    const aliases = HEADER_ALIASES[canon] || [canon];
    let foundIdx = -1;
    for (let i = 0; i < aliases.length; i++) {
      const idx = normRow.indexOf(aliases[i]);
      if (idx !== -1) {
        foundIdx = idx;
        break;
      }
    }
    map[canon] = foundIdx !== -1 ? foundIdx : fallbackIdx;
  });

  // Optional Stock_Status column on Products
  const ssIdx = normRow.indexOf('stock_status');
  if (ssIdx !== -1) map.stock_status = ssIdx;

  return map;
}

function cell_(row, colMap, key, defVal) {
  const idx = colMap[key];
  if (idx === undefined || idx < 0 || idx >= row.length) return defVal !== undefined ? defVal : '';
  const v = row[idx];
  return (v === null || v === undefined) ? (defVal !== undefined ? defVal : '') : v;
}

function buildRowByHeaders_(colMap, obj) {
  const width = Math.max(colMap._width || 1, Object.keys(colMap).length - 2);
  const arr = new Array(width).fill('');
  Object.keys(obj).forEach(function(k) {
    const idx = colMap[k];
    if (idx !== undefined && idx >= 0 && idx < width) {
      arr[idx] = obj[k];
    }
  });
  return arr;
}

function setRowCell_(sh, rowNumber1Based, colMap, key, val) {
  const idx = colMap[key];
  if (idx !== undefined && idx >= 0) {
    sh.getRange(rowNumber1Based, idx + 1).setValue(val);
  }
}

function withWriteLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function tz_() {
  try {
    return getSpreadsheet_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Manila';
  } catch (e) {
    return 'Asia/Manila';
  }
}

function todayYMD_() {
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
}

function nowTime12_() {
  return Utilities.formatDate(new Date(), tz_(), 'h:mm a');
}

function fmtTimeCell_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz_(), 'h:mm a');
  }
  const s = String(val).trim();
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(s)) {
    return s.toUpperCase().replace(/\s+/, ' ');
  }
  const m24 = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    let h = parseInt(m24[1], 10);
    const min = m24[2];
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return h + ':' + min + ' ' + ap;
  }
  return s;
}

function fmtDateCell_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz_(), 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz_(), 'yyyy-MM-dd');
  }
  return s;
}

function fmtStampCell_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz_(), 'yyyy-MM-dd HH:mm');
  }
  return String(val).trim();
}

function round2_(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function makeId_(prefix, digits) {
  const d = digits || 5;
  const min = Math.pow(10, d - 1);
  const max = Math.pow(10, d) - 1;
  return prefix + '-' + Math.floor(min + Math.random() * (max - min + 1));
}

function readTable_(sh) {
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  return sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
}

function getDefaultSettings_() {
  return {
    canteenName: 'Nichel Karenderya',
    ownerName: '',
    maxCreditLimit: 1500,
    defaultDueTerms: 'payday_5_20',
    lowStockThreshold: 5,
    managerPin: '1234',
    categories: ['Meals', 'Drinks', 'Snacks', 'Breakfast'],
    staffList: [
      { name: 'Nich', role: 'Manager', pinHash: '' },
      { name: 'Jonnel', role: 'Staff', pinHash: '' },
      { name: 'Ada Inok', role: 'Staff', pinHash: '' }
    ],
    epayAccount: 'GCash - 09956000359',
    paymentAccounts: [
      { id: 'PAYACC-1', type: 'E-Wallet', label: 'GCash', accountName: '', details: '09956000359' }
    ],
    lockPriceEdits: false,
    showCashCalculator: true,
    showSearchHints: true,
    unifiedHeaderSearch: true,
    lockVoidOrders: true,
    showClockBanner: false,
    clockSize: 'balanced',
    showStoreName: true,
    showDueBanner: true,
    dueAlertMode: 'badge',
    dueBannerLeadDays: 2,
    publicMenuEnabled: true,
    publicMenuHideSoldOut: false,
    ledgerAutoBright: true,
    ledgerBrightnessBoost: 108,
    hideAccountNames: true,
    showNavLabels: true,
    animationsEnabled: true,
    uiStyle: 'glass',
    colorTheme: 'warm-alabaster',
    fontStyle: 'sans',
    fontSize: 'medium',
    boldText: true,
    logoStyle: '1',
    soundEnabled: true,
    soundVolume: 65,
    reminderEnabled: true,
    reminderTiming: 'due_and_overdue',
    reminderTemplate: 'Hi {Name}! Friendly reminder lang po from {Store} regarding your {Amount} tab ({Status}, due {DueDate}). Salamat po!',
    billingMessage: 'Salamat po sa patuloy na suporta! Have a blessed and productive week ahead.',
    includeQrOnBilling: true,
    autoLockMinutes: 0
  };
}

/* ============================================================================
   SETTINGS & CHUNKED QR CODE STORAGE
   ============================================================================ */

function readSettingsObj_(ss) {
  const sh = ensureSheet_(ss, 'Settings', SHEET_SCHEMA.Settings);
  const cm = buildColMap_(sh, SHEET_SCHEMA.Settings);
  const rows = readTable_(sh);
  const flatKv = {};
  let storedJson = null;

  for (let i = 0; i < rows.length; i++) {
    const k = String(cell_(rows[i], cm, 'key', '')).trim();
    const v = cell_(rows[i], cm, 'value', '');
    if (!k) continue;
    if (k === 'APP_SETTINGS_JSON' && v) {
      try {
        storedJson = JSON.parse(String(v));
      } catch (e) {}
    } else if (v !== '' && v !== null && v !== undefined) {
      flatKv[k] = v;
    }
  }
  return Object.assign({}, getDefaultSettings_(), storedJson || flatKv);
}

function writeSettingsObj_(ss, settingsObj) {
  const sh = ensureSheet_(ss, 'Settings', SHEET_SCHEMA.Settings);
  const cm = buildColMap_(sh, SHEET_SCHEMA.Settings);
  const rows = readTable_(sh);
  const jsonStr = JSON.stringify(settingsObj);
  for (let i = 0; i < rows.length; i++) {
    if (String(cell_(rows[i], cm, 'key', '')).trim() === 'APP_SETTINGS_JSON') {
      setRowCell_(sh, i + 2, cm, 'value', jsonStr);
      return;
    }
  }
  sh.appendRow(buildRowByHeaders_(cm, { key: 'APP_SETTINGS_JSON', value: jsonStr }));
}

function readQrCodesMap_(ss) {
  const sh = ensureSheet_(ss, 'QRCodes', SHEET_SCHEMA.QRCodes);
  const cm = buildColMap_(sh, SHEET_SCHEMA.QRCodes);
  const rows = readTable_(sh);
  const grouped = {};
  rows.forEach(function(r) {
    const accId = String(cell_(r, cm, 'account_id', '')).trim();
    if (!accId) return;
    const idx = Number(cell_(r, cm, 'chunk_index', 0));
    const chunk = String(cell_(r, cm, 'data_chunk', ''));
    if (!grouped[accId]) grouped[accId] = [];
    grouped[accId].push({ idx: idx, chunk: chunk });
  });
  const out = {};
  Object.keys(grouped).forEach(function(accId) {
    grouped[accId].sort(function(a, b) { return a.idx - b.idx; });
    const joined = grouped[accId].map(function(x) { return x.chunk; }).join('');
    if (joined) out[accId] = joined;
  });

  // Also check legacy QR_Codes tab if present
  const legacySh = ss.getSheetByName('QR_Codes');
  if (legacySh && legacySh.getLastRow() > 1) {
    const lRows = readTable_(legacySh);
    lRows.forEach(function(r) {
      const aid = String(r[0] || '').trim();
      const b64 = String(r[1] || '').trim();
      if (aid && b64 && !out[aid]) out[aid] = b64;
    });
  }
  return out;
}

function writeQrCodesMap_(ss, qrMap) {
  const sh = ensureSheet_(ss, 'QRCodes', SHEET_SCHEMA.QRCodes);
  const cm = buildColMap_(sh, SHEET_SCHEMA.QRCodes);
  const lastRow = sh.getLastRow();
  if (lastRow > 1) {
    sh.getRange(2, 1, lastRow - 1, sh.getLastColumn()).clearContent();
  }
  const rowsOut = [];
  Object.keys(qrMap || {}).forEach(function(accId) {
    const val = String(qrMap[accId] || '').trim();
    if (!accId || !val) return;
    for (let pos = 0, idx = 0; pos < val.length; pos += QR_CHUNK_SIZE, idx++) {
      rowsOut.push(buildRowByHeaders_(cm, { account_id: accId, chunk_index: idx, data_chunk: val.slice(pos, pos + QR_CHUNK_SIZE) }));
    }
  });
  if (rowsOut.length > 0) {
    sh.getRange(2, 1, rowsOut.length, rowsOut[0].length).setValues(rowsOut);
  }
}

/* ============================================================================
   HEADER-AWARE CUSTOMER BALANCE RECOMPUTATION
   ============================================================================ */

function recomputeAndSyncCustomerBalances_(ss) {
  const custSh = ensureSheet_(ss, 'Customers', SHEET_SCHEMA.Customers);
  const ordSh = ensureSheet_(ss, 'Orders', SHEET_SCHEMA.Orders);
  const paySh = ensureSheet_(ss, 'Payments', SHEET_SCHEMA.Payments);

  const custCm = buildColMap_(custSh, SHEET_SCHEMA.Customers);
  const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
  const payCm = buildColMap_(paySh, SHEET_SCHEMA.Payments);

  const ordRows = readTable_(ordSh);
  const payRows = readTable_(paySh);
  const custRows = readTable_(custSh);

  const creditByCust = {};
  ordRows.forEach(function(r) {
    const cid = String(cell_(r, ordCm, 'customer_id', '')).trim();
    const total = Number(cell_(r, ordCm, 'total', 0));
    const method = String(cell_(r, ordCm, 'method', '')).toLowerCase();
    const status = String(cell_(r, ordCm, 'status', '')).toLowerCase();
    if (cid && method === 'credit' && status !== 'voided') {
      creditByCust[cid] = round2_((creditByCust[cid] || 0) + total);
    }
  });

  const paidByCust = {};
  payRows.forEach(function(r) {
    const cid = String(cell_(r, payCm, 'customer_id', '')).trim();
    const amt = Number(cell_(r, payCm, 'amount', 0));
    if (cid && amt > 0) {
      paidByCust[cid] = round2_((paidByCust[cid] || 0) + amt);
    }
  });

  if (custRows.length === 0) return;

  const tcCol = [];
  const tpCol = [];
  const balCol = [];
  custRows.forEach(function(r) {
    const cid = String(cell_(r, custCm, 'customer_id', '')).trim();
    if (!cid) {
      tcCol.push([cell_(r, custCm, 'total_credit', 0)]);
      tpCol.push([cell_(r, custCm, 'total_paid', 0)]);
      balCol.push([cell_(r, custCm, 'balance', 0)]);
      return;
    }
    const tc = round2_(creditByCust[cid] || 0);
    const tp = round2_(paidByCust[cid] || 0);
    const bal = Math.max(0, round2_(tc - tp));
    tcCol.push([tc]);
    tpCol.push([tp]);
    balCol.push([bal]);
  });

  if (custCm.total_credit !== undefined && custCm.total_credit >= 0) {
    custSh.getRange(2, custCm.total_credit + 1, tcCol.length, 1).setValues(tcCol);
  }
  if (custCm.total_paid !== undefined && custCm.total_paid >= 0) {
    custSh.getRange(2, custCm.total_paid + 1, tpCol.length, 1).setValues(tpCol);
  }
  if (custCm.balance !== undefined && custCm.balance >= 0) {
    custSh.getRange(2, custCm.balance + 1, balCol.length, 1).setValues(balCol);
  }
}

/* ============================================================================
   ACTION 1: getAppData() — Header-Mapped & Dual-Tab Merged Full Snapshot
   ============================================================================ */

function getAppData() {
  const ss = getSpreadsheet_();
  ensureAllSheets_(ss);

  const settings = readSettingsObj_(ss);
  const qrCodes = readQrCodesMap_(ss);

  const prodSh = ss.getSheetByName('Products');
  const prodCm = buildColMap_(prodSh, SHEET_SCHEMA.Products);
  const products = readTable_(prodSh)
    .filter(function(r) { return String(cell_(r, prodCm, 'product_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, prodCm, 'product_id', '')).trim(),
        name: String(cell_(r, prodCm, 'name', '')).trim(),
        price: round2_(cell_(r, prodCm, 'price', 0)),
        stock: Math.max(0, Math.round(Number(cell_(r, prodCm, 'stock', 0)))),
        category: String(cell_(r, prodCm, 'category', 'Meals')).trim() || 'Meals'
      };
    });

  const custSh = ss.getSheetByName('Customers');
  const custCm = buildColMap_(custSh, SHEET_SCHEMA.Customers);
  const customers = readTable_(custSh)
    .filter(function(r) { return String(cell_(r, custCm, 'customer_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, custCm, 'customer_id', '')).trim(),
        name: String(cell_(r, custCm, 'name', '')).trim(),
        phone: String(cell_(r, custCm, 'phone', '')).trim(),
        totalCredit: round2_(cell_(r, custCm, 'total_credit', 0)),
        totalPaid: round2_(cell_(r, custCm, 'total_paid', 0)),
        balance: Math.max(0, round2_(cell_(r, custCm, 'balance', 0))),
        status: String(cell_(r, custCm, 'status', 'Active')).trim() || 'Active',
        archivedInfo: String(cell_(r, custCm, 'archived_info', '')).trim()
      };
    });

  const ordSh = ss.getSheetByName('Orders');
  const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
  const orders = readTable_(ordSh)
    .filter(function(r) { return String(cell_(r, ordCm, 'order_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, ordCm, 'order_id', '')).trim(),
        date: fmtDateCell_(cell_(r, ordCm, 'date', '')),
        time: fmtTimeCell_(cell_(r, ordCm, 'time', '')),
        customerId: String(cell_(r, ordCm, 'customer_id', 'WALK-IN')).trim() || 'WALK-IN',
        customerName: String(cell_(r, ordCm, 'customer_name', 'Walk-in Customer')).trim() || 'Walk-in Customer',
        total: round2_(cell_(r, ordCm, 'total', 0)),
        method: String(cell_(r, ordCm, 'method', 'Cash')).trim() || 'Cash',
        status: String(cell_(r, ordCm, 'status', 'Paid')).trim() || 'Paid',
        dueDate: fmtDateCell_(cell_(r, ordCm, 'due_date', '')),
        operator: String(cell_(r, ordCm, 'operator', 'Staff')).trim(),
        voidInfo: String(cell_(r, ordCm, 'void_info', '')).trim(),
        paymentRef: String(cell_(r, ordCm, 'payment_ref', '')).trim()
      };
    });

  // Merge Order_Details + OrderDetails (deduplicated by Detail_ID)
  const seenDet = {};
  const orderDetails = [];
  getAllExistingSheets_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails).forEach(function(sh) {
    const cm = buildColMap_(sh, SHEET_SCHEMA.OrderDetails);
    readTable_(sh).forEach(function(r) {
      const did = String(cell_(r, cm, 'detail_id', '')).trim();
      if (!did || seenDet[did]) return;
      seenDet[did] = true;
      orderDetails.push({
        id: did,
        orderId: String(cell_(r, cm, 'order_id', '')).trim(),
        productId: String(cell_(r, cm, 'product_id', '')).trim(),
        qty: Number(cell_(r, cm, 'qty', 1)),
        lineTotal: round2_(cell_(r, cm, 'line_total', 0))
      });
    });
  });

  const paySh = ss.getSheetByName('Payments');
  const payCm = buildColMap_(paySh, SHEET_SCHEMA.Payments);
  const payments = readTable_(paySh)
    .filter(function(r) { return String(cell_(r, payCm, 'payment_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, payCm, 'payment_id', '')).trim(),
        date: fmtDateCell_(cell_(r, payCm, 'date', '')),
        time: fmtTimeCell_(cell_(r, payCm, 'time', '')),
        customerId: String(cell_(r, payCm, 'customer_id', '')).trim(),
        amount: round2_(cell_(r, payCm, 'amount', 0)),
        operator: String(cell_(r, payCm, 'operator', 'Staff')).trim(),
        method: String(cell_(r, payCm, 'method', 'Cash')).trim() || 'Cash',
        note: String(cell_(r, payCm, 'note', '')).trim()
      };
    });

  const expSh = ss.getSheetByName('Expenses');
  const expCm = buildColMap_(expSh, SHEET_SCHEMA.Expenses);
  const expenses = readTable_(expSh)
    .filter(function(r) { return String(cell_(r, expCm, 'expense_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, expCm, 'expense_id', '')).trim(),
        date: fmtDateCell_(cell_(r, expCm, 'date', '')),
        time: fmtTimeCell_(cell_(r, expCm, 'time', '')),
        amount: round2_(cell_(r, expCm, 'amount', 0)),
        description: String(cell_(r, expCm, 'description', '')).trim(),
        operator: String(cell_(r, expCm, 'operator', 'Staff')).trim()
      };
    });

  // Merge Void_Logs + VoidLogs
  const seenVoid = {};
  const voidLogs = [];
  getAllExistingSheets_(ss, ['Void_Logs', 'VoidLogs'], 'VoidLogs', SHEET_SCHEMA.VoidLogs).forEach(function(sh) {
    const cm = buildColMap_(sh, SHEET_SCHEMA.VoidLogs);
    readTable_(sh).forEach(function(r) {
      const vid = String(cell_(r, cm, 'void_id', '')).trim();
      const oid = String(cell_(r, cm, 'order_id', '')).trim();
      const key = vid || oid;
      if (!key || seenVoid[key]) return;
      seenVoid[key] = true;
      const authBy = String(cell_(r, cm, 'authorized_by', 'Manager')).trim();
      const stamp = fmtStampCell_(cell_(r, cm, 'voided_at', ''));
      voidLogs.push({
        id: vid || ('VOID-' + oid),
        orderId: oid,
        customerName: String(cell_(r, cm, 'customer_name', '')).trim(),
        originalTotal: round2_(cell_(r, cm, 'original_total', 0)),
        reason: String(cell_(r, cm, 'reason', '')).trim(),
        authorizedBy: authBy,
        voidedBy: authBy,
        operator: authBy,
        voidedAt: stamp,
        timestamp: stamp,
        date: stamp.slice(0, 10)
      });
    });
  });

  // Merge Audit_Logs + AuditLogs
  const seenAud = {};
  const auditLogs = [];
  getAllExistingSheets_(ss, ['Audit_Logs', 'AuditLogs'], 'AuditLogs', SHEET_SCHEMA.AuditLogs).forEach(function(sh) {
    const cm = buildColMap_(sh, SHEET_SCHEMA.AuditLogs);
    readTable_(sh).forEach(function(r) {
      const lid = String(cell_(r, cm, 'log_id', '')).trim();
      if (!lid || seenAud[lid]) return;
      seenAud[lid] = true;
      auditLogs.push({
        id: lid,
        timestamp: fmtStampCell_(cell_(r, cm, 'timestamp', '')),
        category: String(cell_(r, cm, 'category', 'system')).trim(),
        badge: String(cell_(r, cm, 'badge', 'LOG')).trim(),
        title: String(cell_(r, cm, 'title', '')).trim(),
        details: String(cell_(r, cm, 'details', '')).trim(),
        reason: String(cell_(r, cm, 'reason', '')).trim(),
        verifiedBy: String(cell_(r, cm, 'verified_by', 'Staff')).trim(),
        refId: String(cell_(r, cm, 'ref_id', '')).trim(),
        customerId: String(cell_(r, cm, 'customer_id', '')).trim()
      });
    });
  });

  return {
    success: true,
    sheetName: ss.getName(),
    sheetUrl: ss.getUrl(),
    syncedAt: nowStamp_(),
    settings: settings,
    qrCodes: qrCodes,
    products: products,
    customers: customers,
    orders: orders,
    orderDetails: orderDetails,
    payments: payments,
    expenses: expenses,
    voidLogs: voidLogs,
    auditLogs: auditLogs
  };
}

/* ============================================================================
   ACTION 2: getPublicMenu()
   ============================================================================ */

function getPublicMenu() {
  const ss = getSpreadsheet_();
  ensureAllSheets_(ss);
  const s = readSettingsObj_(ss);

  const prodSh = ss.getSheetByName('Products');
  const prodCm = buildColMap_(prodSh, SHEET_SCHEMA.Products);
  const products = readTable_(prodSh)
    .filter(function(r) { return String(cell_(r, prodCm, 'product_id', '')).trim() !== ''; })
    .map(function(r) {
      return {
        id: String(cell_(r, prodCm, 'product_id', '')).trim(),
        name: String(cell_(r, prodCm, 'name', '')).trim(),
        price: round2_(cell_(r, prodCm, 'price', 0)),
        stock: Math.max(0, Math.round(Number(cell_(r, prodCm, 'stock', 0)))),
        category: String(cell_(r, prodCm, 'category', 'Meals')).trim() || 'Meals'
      };
    });

  const payMethods = ['Cash'];
  (s.paymentAccounts || []).forEach(function(a) {
    const lbl = String(a.label || '').trim();
    if (lbl && payMethods.indexOf(lbl) === -1) payMethods.push(lbl);
  });

  return {
    success: true,
    enabled: s.publicMenuEnabled !== false,
    hideSoldOut: s.publicMenuHideSoldOut === true,
    canteenName: s.canteenName || 'Nichel Karenderya',
    logoStyle: s.logoStyle || '1',
    colorTheme: s.colorTheme || 'dark',
    uiStyle: s.uiStyle || 'glass',
    fontStyle: s.fontStyle || 'sans',
    boldText: s.boldText !== false,
    lowStockThreshold: Number(s.lowStockThreshold || 5),
    categories: s.categories || ['Meals', 'Drinks', 'Snacks', 'Breakfast'],
    paymentMethods: payMethods,
    updatedAt: nowStamp_(),
    products: products
  };
}

/* ============================================================================
   ACTION 3: submitOrder(orderObj)
   ============================================================================ */

function submitOrder(orderObj) {
  return withWriteLock_(function() {
    if (!orderObj || !orderObj.id) {
      return { success: false, error: 'Invalid order payload.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const s = readSettingsObj_(ss);
    const lowThresh = Number(s.lowStockThreshold || 5);

    const ordSh = ss.getSheetByName('Orders');
    const detSh = resolvePrimarySheet_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails);
    const prodSh = ss.getSheetByName('Products');

    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const detCm = buildColMap_(detSh, SHEET_SCHEMA.OrderDetails);
    const prodCm = buildColMap_(prodSh, SHEET_SCHEMA.Products);

    const existingOrders = readTable_(ordSh);
    for (let i = 0; i < existingOrders.length; i++) {
      if (String(cell_(existingOrders[i], ordCm, 'order_id', '')).trim() === String(orderObj.id).trim()) {
        return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
      }
    }

    const dt = fmtDateCell_(orderObj.date) || todayYMD_();
    const tm = fmtTimeCell_(orderObj.time) || nowTime12_();
    const due = fmtDateCell_(orderObj.dueDate) || dt;
    ordSh.appendRow(buildRowByHeaders_(ordCm, {
      order_id: String(orderObj.id).trim(),
      date: dt,
      time: tm,
      customer_id: String(orderObj.customerId || 'WALK-IN').trim(),
      customer_name: String(orderObj.customerName || 'Walk-in Customer').trim(),
      total: round2_(orderObj.total),
      method: String(orderObj.method || 'Cash').trim(),
      status: String(orderObj.status || 'Paid').trim(),
      due_date: due,
      operator: String(orderObj.operator || 'Staff').trim(),
      void_info: String(orderObj.voidInfo || '').trim(),
      payment_ref: String(orderObj.paymentRef || '').trim()
    }));

    const items = Array.isArray(orderObj.items) ? orderObj.items : [];
    const prodRows = readTable_(prodSh);
    const prodIndexById = {};
    prodRows.forEach(function(r, idx) {
      prodIndexById[String(cell_(r, prodCm, 'product_id', '')).trim()] = idx;
    });

    const detRowsToAdd = [];
    items.forEach(function(it) {
      const pid = String(it.productId || '').trim();
      const qty = Number(it.qty || 1);
      const lt = round2_(it.lineTotal !== undefined ? it.lineTotal : (qty * Number(it.price || 0)));
      detRowsToAdd.push(buildRowByHeaders_(detCm, {
        detail_id: String(it.detailId || makeId_('DET', 5)),
        order_id: String(orderObj.id).trim(),
        product_id: pid,
        qty: qty,
        line_total: lt
      }));

      if (prodIndexById[pid] !== undefined) {
        const pIdx = prodIndexById[pid];
        const curStk = Number(cell_(prodRows[pIdx], prodCm, 'stock', 0));
        const nextStk = Math.max(0, Math.round(curStk - qty));
        setRowCell_(prodSh, pIdx + 2, prodCm, 'stock', nextStk);
        if (prodCm.stock_status !== undefined) {
          setRowCell_(prodSh, pIdx + 2, prodCm, 'stock_status', nextStk <= lowThresh ? 'LOW STOCK' : 'OK');
        }
      }
    });

    if (detRowsToAdd.length > 0) {
      detSh.getRange(detSh.getLastRow() + 1, 1, detRowsToAdd.length, detRowsToAdd[0].length).setValues(detRowsToAdd);
    }

    if (String(orderObj.method || '').toLowerCase() === 'credit') {
      recomputeAndSyncCustomerBalances_(ss);
    }

    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 4: voidOrder(orderId, reason, mgrName)
   ============================================================================ */

function voidOrder(orderId, reason, mgrName) {
  return withWriteLock_(function() {
    const oid = String(orderId || '').trim();
    if (!oid) return { success: false, error: 'Missing orderId.' };

    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const s = readSettingsObj_(ss);
    const lowThresh = Number(s.lowStockThreshold || 5);

    const ordSh = ss.getSheetByName('Orders');
    const prodSh = ss.getSheetByName('Products');
    const voidSh = resolvePrimarySheet_(ss, ['Void_Logs', 'VoidLogs'], 'VoidLogs', SHEET_SCHEMA.VoidLogs);

    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const prodCm = buildColMap_(prodSh, SHEET_SCHEMA.Products);
    const voidCm = buildColMap_(voidSh, SHEET_SCHEMA.VoidLogs);

    const ordRows = readTable_(ordSh);
    let targetIdx = -1;
    for (let i = 0; i < ordRows.length; i++) {
      if (String(cell_(ordRows[i], ordCm, 'order_id', '')).trim() === oid) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();

    const row = ordRows[targetIdx];
    if (String(cell_(row, ordCm, 'status', '')).toLowerCase() === 'voided') {
      return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
    }

    const origTotal = round2_(cell_(row, ordCm, 'total', 0));
    const custId = String(cell_(row, ordCm, 'customer_id', '')).trim();
    const custName = String(cell_(row, ordCm, 'customer_name', 'Walk-in Customer')).trim();
    const who = String(mgrName || 'Manager').trim();
    const why = String(reason || 'Voided').trim();
    const voidInfo = 'VOIDED — ' + why + ' | By ' + who;

    setRowCell_(ordSh, targetIdx + 2, ordCm, 'total', 0);
    setRowCell_(ordSh, targetIdx + 2, ordCm, 'status', 'Voided');
    setRowCell_(ordSh, targetIdx + 2, ordCm, 'void_info', voidInfo);

    const prodRows = readTable_(prodSh);
    const prodIndexById = {};
    prodRows.forEach(function(r, idx) {
      prodIndexById[String(cell_(r, prodCm, 'product_id', '')).trim()] = idx;
    });

    const seenDetIds = {};
    getAllExistingSheets_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails).forEach(function(detSh) {
      const detCm = buildColMap_(detSh, SHEET_SCHEMA.OrderDetails);
      readTable_(detSh).forEach(function(d) {
        const did = String(cell_(d, detCm, 'detail_id', '')).trim();
        if (did && seenDetIds[did]) return;
        if (did) seenDetIds[did] = true;
        if (String(cell_(d, detCm, 'order_id', '')).trim() === oid) {
          const pid = String(cell_(d, detCm, 'product_id', '')).trim();
          const qty = Number(cell_(d, detCm, 'qty', 0));
          if (prodIndexById[pid] !== undefined && qty > 0) {
            const pIdx = prodIndexById[pid];
            const curStk = Number(cell_(prodRows[pIdx], prodCm, 'stock', 0));
            const restored = Math.round(curStk + qty);
            prodRows[pIdx][prodCm.stock] = restored;
            setRowCell_(prodSh, pIdx + 2, prodCm, 'stock', restored);
            if (prodCm.stock_status !== undefined) {
              setRowCell_(prodSh, pIdx + 2, prodCm, 'stock_status', restored <= lowThresh ? 'LOW STOCK' : 'OK');
            }
          }
        }
      });
    });

    const stamp = nowStamp_();
    voidSh.appendRow(buildRowByHeaders_(voidCm, {
      void_id: makeId_('VOID', 5),
      order_id: oid,
      customer_name: custName,
      original_total: origTotal,
      reason: why,
      authorized_by: who,
      voided_at: stamp
    }));

    appendAuditRow_(ss, {
      id: makeId_('LOG', 5),
      timestamp: stamp,
      category: 'void',
      badge: 'VOID',
      title: 'Order ' + oid + ' voided (' + custName + ')',
      details: 'Original total: ₱' + origTotal.toFixed(2) + ' • Stock restored.',
      reason: why,
      verifiedBy: who,
      refId: oid,
      customerId: custId
    });

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 5: updateOrderRecord(payload) — v17.1 History Item Swap & Record Edit
   ============================================================================ */

function updateOrderRecord(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.order || !payload.order.id) {
      return { success: false, error: 'Invalid order update payload.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const s = readSettingsObj_(ss);
    const lowThresh = Number(s.lowStockThreshold || 5);

    const ordSh = ss.getSheetByName('Orders');
    const primaryDetSh = resolvePrimarySheet_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails);
    const prodSh = ss.getSheetByName('Products');

    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const primaryDetCm = buildColMap_(primaryDetSh, SHEET_SCHEMA.OrderDetails);
    const prodCm = buildColMap_(prodSh, SHEET_SCHEMA.Products);

    const ordData = payload.order;
    const oid = String(ordData.id).trim();
    const ordRows = readTable_(ordSh);

    for (let i = 0; i < ordRows.length; i++) {
      if (String(cell_(ordRows[i], ordCm, 'order_id', '')).trim() === oid) {
        const rNum = i + 2;
        if (ordData.total !== undefined) setRowCell_(ordSh, rNum, ordCm, 'total', round2_(ordData.total));
        if (ordData.method !== undefined) setRowCell_(ordSh, rNum, ordCm, 'method', String(ordData.method).trim());
        if (ordData.status !== undefined) setRowCell_(ordSh, rNum, ordCm, 'status', String(ordData.status).trim());
        if (ordData.operator !== undefined) setRowCell_(ordSh, rNum, ordCm, 'operator', String(ordData.operator).trim());
        if (ordData.paymentRef !== undefined) setRowCell_(ordSh, rNum, ordCm, 'payment_ref', String(ordData.paymentRef).trim());
        break;
      }
    }

    if (payload.itemsChanged && Array.isArray(payload.items)) {
      getAllExistingSheets_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails).forEach(function(sh) {
        const cm = buildColMap_(sh, SHEET_SCHEMA.OrderDetails);
        const rows = readTable_(sh);
        for (let i = rows.length - 1; i >= 0; i--) {
          if (String(cell_(rows[i], cm, 'order_id', '')).trim() === oid) {
            sh.deleteRow(i + 2);
          }
        }
      });

      const newDetRows = payload.items.map(function(it) {
        const qty = Math.max(1, Number(it.qty || 1));
        return buildRowByHeaders_(primaryDetCm, {
          detail_id: String(it.detailId || makeId_('DET', 5)).trim(),
          order_id: oid,
          product_id: String(it.productId || '').trim(),
          qty: qty,
          line_total: round2_(it.lineTotal)
        });
      });
      if (newDetRows.length > 0) {
        primaryDetSh.getRange(primaryDetSh.getLastRow() + 1, 1, newDetRows.length, newDetRows[0].length).setValues(newDetRows);
      }
    }

    if (payload.stockDeltas && typeof payload.stockDeltas === 'object') {
      const prodRows = readTable_(prodSh);
      prodRows.forEach(function(r, idx) {
        const pid = String(cell_(r, prodCm, 'product_id', '')).trim();
        const delta = Number(payload.stockDeltas[pid] || 0);
        if (pid && delta !== 0) {
          const curStk = Number(cell_(r, prodCm, 'stock', 0));
          const nextStk = Math.max(0, Math.round(curStk + delta));
          setRowCell_(prodSh, idx + 2, prodCm, 'stock', nextStk);
          if (prodCm.stock_status !== undefined) {
            setRowCell_(prodSh, idx + 2, prodCm, 'stock_status', nextStk <= lowThresh ? 'LOW STOCK' : 'OK');
          }
        }
      });
    }

    if (payload.audit && typeof payload.audit === 'object') {
      appendAuditRow_(ss, payload.audit);
    }

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 6 & 7: updatePaymentRecord / updateExpenseRecord
   ============================================================================ */

function updatePaymentRecord(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.payment || !payload.payment.id) {
      return { success: false, error: 'Invalid payment update payload.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const paySh = ss.getSheetByName('Payments');
    const payCm = buildColMap_(paySh, SHEET_SCHEMA.Payments);
    const pData = payload.payment;
    const pid = String(pData.id).trim();
    const rows = readTable_(paySh);

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], payCm, 'payment_id', '')).trim() === pid) {
        const rNum = i + 2;
        if (pData.operator !== undefined) setRowCell_(paySh, rNum, payCm, 'operator', String(pData.operator).trim());
        if (pData.method !== undefined) setRowCell_(paySh, rNum, payCm, 'method', String(pData.method).trim());
        if (pData.note !== undefined) setRowCell_(paySh, rNum, payCm, 'note', String(pData.note).trim());
        break;
      }
    }

    if (payload.audit && typeof payload.audit === 'object') {
      appendAuditRow_(ss, payload.audit);
    }

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

function updateExpenseRecord(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.expense || !payload.expense.id) {
      return { success: false, error: 'Invalid expense update payload.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const expSh = ss.getSheetByName('Expenses');
    const expCm = buildColMap_(expSh, SHEET_SCHEMA.Expenses);
    const eData = payload.expense;
    const eid = String(eData.id).trim();
    const rows = readTable_(expSh);

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], expCm, 'expense_id', '')).trim() === eid) {
        const rNum = i + 2;
        if (eData.operator !== undefined) setRowCell_(expSh, rNum, expCm, 'operator', String(eData.operator).trim());
        if (eData.description !== undefined) setRowCell_(expSh, rNum, expCm, 'description', String(eData.description).trim());
        break;
      }
    }

    if (payload.audit && typeof payload.audit === 'object') {
      appendAuditRow_(ss, payload.audit);
    }

    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 8 & 9: saveProduct / deleteProduct
   ============================================================================ */

function saveProduct(prodObj) {
  return withWriteLock_(function() {
    if (!prodObj || !prodObj.name) {
      return { success: false, error: 'Product name is required.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const s = readSettingsObj_(ss);
    const lowThresh = Number(s.lowStockThreshold || 5);

    const sh = ss.getSheetByName('Products');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Products);
    const rows = readTable_(sh);

    const pid = String(prodObj.id || makeId_('PROD', 4)).trim();
    const cleanName = String(prodObj.name).trim();
    const cleanPrice = round2_(prodObj.price);
    const cleanStock = Math.max(0, Math.round(Number(prodObj.stock || 0)));
    const cleanCat = String(prodObj.category || 'Meals').trim();
    const stkStatus = cleanStock <= lowThresh ? 'LOW STOCK' : 'OK';

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'product_id', '')).trim() === pid) {
        const rNum = i + 2;
        setRowCell_(sh, rNum, cm, 'name', cleanName);
        setRowCell_(sh, rNum, cm, 'price', cleanPrice);
        setRowCell_(sh, rNum, cm, 'stock', cleanStock);
        setRowCell_(sh, rNum, cm, 'category', cleanCat);
        if (cm.stock_status !== undefined) {
          setRowCell_(sh, rNum, cm, 'stock_status', stkStatus);
        }
        return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
      }
    }

    const newObj = {
      product_id: pid,
      name: cleanName,
      price: cleanPrice,
      stock: cleanStock,
      category: cleanCat
    };
    if (cm.stock_status !== undefined) newObj.stock_status = stkStatus;
    sh.appendRow(buildRowByHeaders_(cm, newObj));
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

function deleteProduct(productId, mgrName, role) {
  return withWriteLock_(function() {
    const pid = String(productId || '').trim();
    if (!pid) return { success: false, error: 'Missing productId.' };

    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const sh = ss.getSheetByName('Products');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Products);
    const rows = readTable_(sh);

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'product_id', '')).trim() === pid) {
        const deletedName = String(cell_(rows[i], cm, 'name', pid));
        sh.deleteRow(i + 2);
        appendAuditRow_(ss, {
          id: makeId_('LOG', 5),
          timestamp: nowStamp_(),
          category: 'menu',
          badge: 'DELETE ITEM',
          title: (mgrName || 'Manager') + ' deleted ' + deletedName,
          details: 'Removed product ' + pid + ' from active menu.',
          reason: 'Manager Menu Delete',
          verifiedBy: String(mgrName || 'Manager'),
          refId: pid,
          customerId: ''
        });
        break;
      }
    }
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 10, 11 & 12: saveCustomer / archiveCustomer / restoreCustomer
   ============================================================================ */

function saveCustomer(custObj) {
  return withWriteLock_(function() {
    if (!custObj || !custObj.name) {
      return { success: false, error: 'Customer name is required.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const sh = ss.getSheetByName('Customers');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Customers);
    const rows = readTable_(sh);

    const cid = String(custObj.id || makeId_('CUST', 3)).trim();
    const name = String(custObj.name).trim();
    const phone = String(custObj.phone || '').trim();

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'customer_id', '')).trim() === cid) {
        const rNum = i + 2;
        setRowCell_(sh, rNum, cm, 'name', name);
        setRowCell_(sh, rNum, cm, 'phone', phone);
        return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
      }
    }

    sh.appendRow(buildRowByHeaders_(cm, {
      customer_id: cid,
      name: name,
      phone: phone,
      total_credit: 0,
      total_paid: 0,
      balance: 0,
      status: 'Active',
      archived_info: ''
    }));
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

function archiveCustomer(customerId, reason, mgrName) {
  return withWriteLock_(function() {
    const cid = String(customerId || '').trim();
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const sh = ss.getSheetByName('Customers');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Customers);
    const rows = readTable_(sh);

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'customer_id', '')).trim() === cid) {
        const cname = String(cell_(rows[i], cm, 'name', cid));
        const info = String(reason || 'Archived') + ' | By ' + String(mgrName || 'Manager') + ' (' + nowStamp_() + ')';
        setRowCell_(sh, i + 2, cm, 'status', 'Archived');
        setRowCell_(sh, i + 2, cm, 'archived_info', info);
        appendAuditRow_(ss, {
          id: makeId_('LOG', 5),
          timestamp: nowStamp_(),
          category: 'customer',
          badge: 'ARCHIVE',
          title: cname + ' archived',
          details: info,
          reason: String(reason || 'Archive Customer'),
          verifiedBy: String(mgrName || 'Manager'),
          refId: cid,
          customerId: cid
        });
        break;
      }
    }
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

function restoreCustomer(customerId, mgrName) {
  return withWriteLock_(function() {
    const cid = String(customerId || '').trim();
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const sh = ss.getSheetByName('Customers');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Customers);
    const rows = readTable_(sh);

    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'customer_id', '')).trim() === cid) {
        const cname = String(cell_(rows[i], cm, 'name', cid));
        setRowCell_(sh, i + 2, cm, 'status', 'Active');
        setRowCell_(sh, i + 2, cm, 'archived_info', '');
        appendAuditRow_(ss, {
          id: makeId_('LOG', 5),
          timestamp: nowStamp_(),
          category: 'customer',
          badge: 'RESTORE',
          title: cname + ' restored to Active',
          details: 'Restored by ' + String(mgrName || 'Manager'),
          reason: 'Restore Customer',
          verifiedBy: String(mgrName || 'Manager'),
          refId: cid,
          customerId: cid
        });
        break;
      }
    }
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 13: recordExistingDebt(payload) — Previous Utang & New Utang
   ============================================================================ */

function recordExistingDebt(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.customerId || !Array.isArray(payload.items) || !payload.items.length) {
      return { success: false, error: 'Invalid Utang batch payload.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    const ordSh = ss.getSheetByName('Orders');
    const detSh = resolvePrimarySheet_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails);
    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const detCm = buildColMap_(detSh, SHEET_SCHEMA.OrderDetails);

    const existingOrderIds = {};
    readTable_(ordSh).forEach(function(r) {
      existingOrderIds[String(cell_(r, ordCm, 'order_id', '')).trim()] = true;
    });

    const cid = String(payload.customerId).trim();
    const cname = String(payload.customerName || cid).trim();
    const dueDate = fmtDateCell_(payload.dueDate) || todayYMD_();
    const op = String(payload.operator || 'Staff').trim();
    const entryType = String(payload.entryType || 'previous').toLowerCase() === 'new' ? 'new' : 'previous';
    const tagLabel = entryType === 'previous' ? 'Previous Utang' : 'New Utang';
    const prefix = entryType === 'previous' ? 'PAST: ' : 'UTANG: ';

    const ordToAdd = [];
    const detToAdd = [];

    payload.items.forEach(function(it) {
      const oid = String(it.orderId || makeId_('UTG', 5)).trim();
      if (existingOrderIds[oid]) return;
      existingOrderIds[oid] = true;

      const dt = fmtDateCell_(it.date) || todayYMD_();
      const tm = fmtTimeCell_(it.time || payload.time) || nowTime12_();
      const qty = Math.max(1, Number(it.qty || 1));
      const lt = round2_(it.lineTotal !== undefined ? it.lineTotal : (qty * Number(it.unitPrice || 0)));

      ordToAdd.push(buildRowByHeaders_(ordCm, {
        order_id: oid,
        date: dt,
        time: tm,
        customer_id: cid,
        customer_name: cname,
        total: lt,
        method: 'Credit',
        status: 'Unpaid',
        due_date: dueDate,
        operator: op,
        void_info: '',
        payment_ref: tagLabel
      }));

      detToAdd.push(buildRowByHeaders_(detCm, {
        detail_id: String(it.detailId || makeId_('DET', 5)),
        order_id: oid,
        product_id: prefix + String(it.name || 'Utang Item').trim(),
        qty: qty,
        line_total: lt
      }));
    });

    if (ordToAdd.length > 0) {
      ordSh.getRange(ordSh.getLastRow() + 1, 1, ordToAdd.length, ordToAdd[0].length).setValues(ordToAdd);
    }
    if (detToAdd.length > 0) {
      detSh.getRange(detSh.getLastRow() + 1, 1, detToAdd.length, detToAdd[0].length).setValues(detToAdd);
    }

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 14: recordDebtPayment(customerId, amount, operator, note, payId, nextCutoff)
   ============================================================================ */

function recordDebtPayment(customerId, amount, operator, note, payId, nextCutoff, payTime) {
  return withWriteLock_(function() {
    const cid = String(customerId || '').trim();
    const amt = round2_(amount);
    if (!cid || amt <= 0) {
      return { success: false, error: 'Valid customerId and positive payment amount required.' };
    }

    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    const paySh = ss.getSheetByName('Payments');
    const ordSh = ss.getSheetByName('Orders');
    const payCm = buildColMap_(paySh, SHEET_SCHEMA.Payments);
    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const pid = String(payId || makeId_('PAY', 5)).trim();

    const existingPays = readTable_(paySh);
    for (let i = 0; i < existingPays.length; i++) {
      if (String(cell_(existingPays[i], payCm, 'payment_id', '')).trim() === pid) {
        return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
      }
    }

    const noteStr = String(note || 'Cash').trim();
    const methodMatch = noteStr.match(/^(Cash|GCash|Maya|QR Ph|Bank Transfer)/i);
    const method = methodMatch ? methodMatch[1] : 'Cash';
    const dt = todayYMD_();
    const tm = fmtTimeCell_(payTime) || nowTime12_();
    const op = String(operator || 'Staff').trim();

    paySh.appendRow(buildRowByHeaders_(payCm, {
      payment_id: pid,
      date: dt,
      time: tm,
      customer_id: cid,
      amount: amt,
      operator: op,
      method: method,
      note: noteStr
    }));

    const allPays = readTable_(paySh);
    let totalPaidForCust = 0;
    allPays.forEach(function(r) {
      if (String(cell_(r, payCm, 'customer_id', '')).trim() === cid) {
        totalPaidForCust = round2_(totalPaidForCust + Number(cell_(r, payCm, 'amount', 0)));
      }
    });

    const ordRows = readTable_(ordSh);
    const custCreditRows = [];
    ordRows.forEach(function(r, idx) {
      if (
        String(cell_(r, ordCm, 'customer_id', '')).trim() === cid &&
        String(cell_(r, ordCm, 'method', '')).toLowerCase() === 'credit' &&
        String(cell_(r, ordCm, 'status', '')).toLowerCase() !== 'voided'
      ) {
        custCreditRows.push({
          rowIndex: idx + 2,
          date: fmtDateCell_(cell_(r, ordCm, 'date', '')),
          total: round2_(cell_(r, ordCm, 'total', 0)),
          status: String(cell_(r, ordCm, 'status', ''))
        });
      }
    });

    custCreditRows.sort(function(a, b) {
      return a.date.localeCompare(b.date) || (a.rowIndex - b.rowIndex);
    });

    const cleanNextCutoff = fmtDateCell_(nextCutoff);
    let remainingCreditPool = totalPaidForCust;
    custCreditRows.forEach(function(item) {
      if (remainingCreditPool + 0.005 >= item.total) {
        remainingCreditPool = round2_(remainingCreditPool - item.total);
        if (item.status.toLowerCase() !== 'paid') {
          setRowCell_(ordSh, item.rowIndex, ordCm, 'status', 'Paid');
        }
      } else if (cleanNextCutoff) {
        setRowCell_(ordSh, item.rowIndex, ordCm, 'due_date', cleanNextCutoff);
      }
    });

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 15: recordExpense(amount, description, operator, date, expId)
   ============================================================================ */

function recordExpense(amount, description, operator, date, expId, expTime) {
  return withWriteLock_(function() {
    const amt = round2_(amount);
    const desc = String(description || '').trim();
    if (amt <= 0 || !desc) {
      return { success: false, error: 'Expense amount and description required.' };
    }

    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    const sh = ss.getSheetByName('Expenses');
    const cm = buildColMap_(sh, SHEET_SCHEMA.Expenses);
    const eid = String(expId || makeId_('EXP', 5)).trim();

    const rows = readTable_(sh);
    for (let i = 0; i < rows.length; i++) {
      if (String(cell_(rows[i], cm, 'expense_id', '')).trim() === eid) {
        return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
      }
    }

    sh.appendRow(buildRowByHeaders_(cm, {
      expense_id: eid,
      date: fmtDateCell_(date) || todayYMD_(),
      time: fmtTimeCell_(expTime) || nowTime12_(),
      amount: amt,
      description: desc,
      operator: String(operator || 'Staff').trim()
    }));
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 16: saveAppSettings(payload)
   ============================================================================ */

function saveAppSettings(payload) {
  return withWriteLock_(function() {
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    if (payload && payload.settings && typeof payload.settings === 'object') {
      const current = readSettingsObj_(ss);
      const merged = Object.assign({}, current, payload.settings);
      writeSettingsObj_(ss, merged);
    }

    if (payload && payload.qrCodes && typeof payload.qrCodes === 'object') {
      const currentQrs = readQrCodesMap_(ss);
      const mergedQrs = Object.assign({}, currentQrs, payload.qrCodes);
      writeQrCodesMap_(ss, mergedQrs);
    }

    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}

/* ============================================================================
   ACTION 17: logAuditEvent(entry)
   ============================================================================ */

function appendAuditRow_(ss, entry) {
  const sh = resolvePrimarySheet_(ss, ['Audit_Logs', 'AuditLogs'], 'AuditLogs', SHEET_SCHEMA.AuditLogs);
  const cm = buildColMap_(sh, SHEET_SCHEMA.AuditLogs);
  const lid = String((entry && entry.id) || makeId_('LOG', 5)).trim();

  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const start = Math.max(2, lastRow - 40);
    const idCol = (cm.log_id !== undefined ? cm.log_id : 0) + 1;
    const recentIds = sh.getRange(start, idCol, lastRow - start + 1, 1).getValues();
    for (let i = 0; i < recentIds.length; i++) {
      if (String(recentIds[i][0] || '').trim() === lid) return;
    }
  }

  sh.appendRow(buildRowByHeaders_(cm, {
    log_id: lid,
    timestamp: fmtStampCell_(entry.timestamp) || nowStamp_(),
    category: String(entry.category || 'system').trim(),
    badge: String(entry.badge || 'LOG').trim(),
    title: String(entry.title || '').trim(),
    details: String(entry.details || '').trim(),
    reason: String(entry.reason || '').trim(),
    verified_by: String(entry.verifiedBy || 'Staff').trim(),
    ref_id: String(entry.refId || '').trim(),
    customer_id: String(entry.customerId || '').trim()
  }));
}

function logAuditEvent(entry) {
  return withWriteLock_(function() {
    if (!entry || typeof entry !== 'object') {
      return { success: false, error: 'Invalid audit entry.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);
    appendAuditRow_(ss, entry);
    return { success: true, id: String(entry.id || '') };
  });
}

/* ============================================================================
   ACTION 18: saveStatementPortion(payload) — Persists & Syncs Statement Portion
   ============================================================================ */

function saveStatementPortion(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.customerId) {
      return { success: false, error: 'Missing customerId for statement portion.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    const cid = String(payload.customerId).trim();
    const newName = String(payload.customerName || '').trim();
    const newDueDate = fmtDateCell_(payload.dueDate);
    const billedAmount = round2_(payload.billedAmount || 0);
    const fullBalance = round2_(payload.fullBalance || 0);
    const portionMode = String(payload.portionMode || 'full').trim();
    const subtitle = String(payload.subtitle || '').trim();
    const op = String(payload.operator || 'Staff').trim();

    // 1. Update Customer Name in Customers sheet if edited
    if (newName) {
      const custSh = ss.getSheetByName('Customers');
      const custCm = buildColMap_(custSh, SHEET_SCHEMA.Customers);
      const custRows = readTable_(custSh);
      for (let i = 0; i < custRows.length; i++) {
        if (String(cell_(custRows[i], custCm, 'customer_id', '')).trim() === cid) {
          const oldName = String(cell_(custRows[i], custCm, 'name', '')).trim();
          if (oldName !== newName) {
            setRowCell_(custSh, i + 2, custCm, 'name', newName);
          }
          break;
        }
      }
    }

    // 2. Update Due_Date (and Customer_Name if changed) on unpaid Credit Orders
    const ordSh = ss.getSheetByName('Orders');
    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const ordRows = readTable_(ordSh);
    ordRows.forEach(function(r, idx) {
      if (String(cell_(r, ordCm, 'customer_id', '')).trim() !== cid) return;
      if (newName && String(cell_(r, ordCm, 'customer_name', '')).trim() !== newName) {
        setRowCell_(ordSh, idx + 2, ordCm, 'customer_name', newName);
      }
      if (
        newDueDate &&
        String(cell_(r, ordCm, 'method', '')).toLowerCase() === 'credit' &&
        String(cell_(r, ordCm, 'status', '')).toLowerCase() === 'unpaid'
      ) {
        setRowCell_(ordSh, idx + 2, ordCm, 'due_date', newDueDate);
      }
    });

    // 3. Persist per-customer active statement portion inside APP_SETTINGS_JSON
    const currentSettings = readSettingsObj_(ss);
    const portions = (currentSettings.statementPortions && typeof currentSettings.statementPortions === 'object')
      ? Object.assign({}, currentSettings.statementPortions)
      : {};

    portions[cid] = {
      customerId: cid,
      customerName: newName,
      dueDate: newDueDate,
      billedAmount: billedAmount,
      fullBalance: fullBalance,
      portionMode: portionMode,
      subtitle: subtitle,
      updatedBy: op,
      updatedAt: nowStamp_()
    };
    currentSettings.statementPortions = portions;
    writeSettingsObj_(ss, currentSettings);

    // 4. Append Audit Log entry
    appendAuditRow_(ss, {
      id: makeId_('LOG', 5),
      timestamp: nowStamp_(),
      category: 'debt',
      badge: 'PORTION SAVED',
      title: (newName || cid) + ' — Statement portion ₱' + billedAmount.toFixed(2) + ' saved',
      details: 'Billed: ₱' + billedAmount.toFixed(2) + ' of ₱' + fullBalance.toFixed(2) + (newDueDate ? (' • Due: ' + newDueDate) : ''),
      reason: 'Statement Portion Edit',
      verifiedBy: op,
      refId: cid,
      customerId: cid
    });

    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}


/* ============================================================================
   ACTION 19: updateCustomerAndDebts(payload) — Manager-Verified Inline Pen Edit
   ============================================================================ */

function updateCustomerAndDebts(payload) {
  return withWriteLock_(function() {
    if (!payload || !payload.customerId) {
      return { success: false, error: 'Missing customerId for inline edit.' };
    }
    const ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    const cid = String(payload.customerId).trim();
    const newName = String(payload.name || '').trim();
    const newPhone = String(payload.phone || '').trim();
    const editedOrders = Array.isArray(payload.orders) ? payload.orders : [];
    const mgrName = String(payload.authorizedBy || 'Manager').trim();

    // 1. Update Customers row
    const custSh = ss.getSheetByName('Customers');
    const custCm = buildColMap_(custSh, SHEET_SCHEMA.Customers);
    const custRows = readTable_(custSh);
    for (let i = 0; i < custRows.length; i++) {
      if (String(cell_(custRows[i], custCm, 'customer_id', '')).trim() === cid) {
        const rNum = i + 2;
        if (newName) setRowCell_(custSh, rNum, custCm, 'name', newName);
        setRowCell_(custSh, rNum, custCm, 'phone', newPhone);
        break;
      }
    }

    // 2. Update Customer_Name on all Orders for this customer + any edited Order totals
    const ordMapById = {};
    editedOrders.forEach(function(eo) {
      if (eo && eo.id) ordMapById[String(eo.id).trim()] = eo;
    });

    const ordSh = ss.getSheetByName('Orders');
    const ordCm = buildColMap_(ordSh, SHEET_SCHEMA.Orders);
    const ordRows = readTable_(ordSh);
    ordRows.forEach(function(r, idx) {
      if (String(cell_(r, ordCm, 'customer_id', '')).trim() !== cid) return;
      const rNum = idx + 2;
      const oid = String(cell_(r, ordCm, 'order_id', '')).trim();
      if (newName && String(cell_(r, ordCm, 'customer_name', '')).trim() !== newName) {
        setRowCell_(ordSh, rNum, ordCm, 'customer_name', newName);
      }
      const ed = ordMapById[oid];
      if (ed && ed.amount !== undefined && String(cell_(r, ordCm, 'status', '')).toLowerCase() !== 'voided') {
        setRowCell_(ordSh, rNum, ordCm, 'total', round2_(ed.amount));
      }
    });

    // 3. Update OrderDetails / Order_Details product descriptions & line totals
    if (editedOrders.length > 0) {
      const detSheets = getAllExistingSheets_(ss, ['Order_Details', 'OrderDetails'], 'OrderDetails', SHEET_SCHEMA.OrderDetails);
      detSheets.forEach(function(dSh) {
        const dCm = buildColMap_(dSh, SHEET_SCHEMA.OrderDetails);
        const dRows = readTable_(dSh);
        const rowsByOrder = {};
        dRows.forEach(function(dr, idx) {
          const oid = String(cell_(dr, dCm, 'order_id', '')).trim();
          if (ordMapById[oid]) {
            if (!rowsByOrder[oid]) rowsByOrder[oid] = [];
            rowsByOrder[oid].push({ rowNum: idx + 2, row: dr });
          }
        });

        Object.keys(rowsByOrder).forEach(function(oid) {
          const ed = ordMapById[oid];
          const matches = rowsByOrder[oid];
          if (!ed || !matches || !matches.length) return;
          const cleanTitle = String(ed.title || '').trim();
          const newAmt = round2_(ed.amount || 0);

          if (matches.length === 1) {
            const first = matches[0];
            const rawPid = String(cell_(first.row, dCm, 'product_id', '')).trim();
            const prefixMatch = rawPid.match(/^(PAST|UTANG):\s*/i);
            const nextPid = prefixMatch ? (prefixMatch[1].toUpperCase() + ': ' + cleanTitle) : ('PAST: ' + cleanTitle);
            if (cleanTitle) setRowCell_(dSh, first.rowNum, dCm, 'product_id', nextPid);
            setRowCell_(dSh, first.rowNum, dCm, 'qty', 1);
            setRowCell_(dSh, first.rowNum, dCm, 'line_total', newAmt);
          } else {
            // Multiple detail rows: update first row's label & adjust total proportionally or on first row
            const first = matches[0];
            const rawPid = String(cell_(first.row, dCm, 'product_id', '')).trim();
            const prefixMatch = rawPid.match(/^(PAST|UTANG):\s*/i);
            const nextPid = prefixMatch ? (prefixMatch[1].toUpperCase() + ': ' + cleanTitle) : ('PAST: ' + cleanTitle);
            if (cleanTitle) setRowCell_(dSh, first.rowNum, dCm, 'product_id', nextPid);
            setRowCell_(dSh, first.rowNum, dCm, 'qty', 1);
            setRowCell_(dSh, first.rowNum, dCm, 'line_total', newAmt);
            for (let k = matches.length - 1; k >= 1; k--) {
              dSh.deleteRow(matches[k].rowNum);
            }
          }
        });
      });
    }

    if (payload.audit && typeof payload.audit === 'object') {
      appendAuditRow_(ss, payload.audit);
    }

    recomputeAndSyncCustomerBalances_(ss);
    return globalThis.__SUKITAB_FAST_ACK__ ? { success: true, fastAck: true, syncedAt: nowStamp_() } : getAppData();
  });
}
