// ═══════════════════════════════════════════
//  DB.JS  v2  —  自動偵測版
//  填入正式 Supabase → 自動用真實 DB
//  留空 / 連不上   → 自動跌落 DEMO 假資料
//
//  ⚠️  Search.html 內有 DB_CONFIG.supabase?.url
//      需改成 DB_CONFIG.url（下一步處理）
// ═══════════════════════════════════════════

const DB_CONFIG = {
  url : '',   // ← 部署時填入正式 Supabase URL
  key : '',   // ← 部署時填入正式 Anon Key
};

// ── 狀態 ──────────────────────────────────
let IS_DEMO = true;
let SB_URL  = DB_CONFIG.url;
let SB_KEY  = DB_CONFIG.key;
let SB_H    = {};

// DB_READY：頁面可 await DB_READY 確保連線初始化完成
let _dbReadyResolve;
const DB_READY = new Promise(r => { _dbReadyResolve = r; });

// ── 自動偵測 ──────────────────────────────
async function initDB() {
  if (!SB_URL || !SB_KEY) {
    _setDemo('未填入 Supabase 設定');
    _dbReadyResolve();
    return;
  }
  SB_H = {
    apikey        : SB_KEY,
    Authorization : `Bearer ${SB_KEY}`,
    'Content-Type': 'application/json',
  };
  try {
    const r = await fetch(`${SB_URL}/rest/v1/daily_tasks?limit=1`, { headers: SB_H });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    IS_DEMO = false;
    console.log('%c[DB] 🟢 連接成功 → 正式資料', 'color:white;background:#16a34a;padding:2px 8px;border-radius:4px');
  } catch (e) {
    _setDemo(e.message);
  }
  _dbReadyResolve();
}

function _setDemo(reason) {
  IS_DEMO = true;
  console.warn(`[DB] 🟡 DEMO 模式（${reason}）→ 假資料，不寫入 DB`);
}

// ── 通用 Helper ───────────────────────────
async function dbGet(table, query = '') {
  if (IS_DEMO) return structuredClone(MOCK_DATA[table] ?? []);
  const r = await fetch(`${SB_URL}/rest/v1/${table}?${query}`, { headers: SB_H });
  return r.ok ? r.json() : [];
}

async function dbPost(table, body) {
  if (IS_DEMO) {
    const row = { id: 'demo-' + Date.now(), ...body };
    (MOCK_DATA[table] = MOCK_DATA[table] ?? []).unshift(row);
    console.log('[DB DEMO] POST', table, row);
    return true;
  }
  const r = await fetch(`${SB_URL}/rest/v1/${table}`, {
    method : 'POST',
    headers: { ...SB_H, Prefer: 'return=minimal' },
    body   : JSON.stringify(body),
  });
  return r.ok;
}

async function dbPatch(table, id, body) {
  if (IS_DEMO) {
    const arr = MOCK_DATA[table] ?? [];
    const i   = arr.findIndex(x => x.id === id);
    if (i > -1) Object.assign(arr[i], body);

    // warehouse_inventory 更新時，同步 full_inventory view
    if (table === 'warehouse_inventory') {
      const fi  = MOCK_DATA['full_inventory'] ?? [];
      const fi_i = fi.findIndex(x => x.inventory_id === id);
      if (fi_i > -1) Object.assign(fi[fi_i], body);
    }
    console.log('[DB DEMO] PATCH', table, id, body);
    return true;
  }
  const r = await fetch(`${SB_URL}/rest/v1/${table}?id=eq.${id}`, {
    method : 'PATCH',
    headers: { ...SB_H, Prefer: 'return=minimal' },
    body   : JSON.stringify(body),
  });
  return r.ok;
}

async function dbDelete(table, id) {
  if (IS_DEMO) {
    if (MOCK_DATA[table])
      MOCK_DATA[table] = MOCK_DATA[table].filter(x => x.id !== id);
    console.log('[DB DEMO] DELETE', table, id);
    return true;
  }
  const r = await fetch(`${SB_URL}/rest/v1/${table}?id=eq.${id}`, {
    method : 'DELETE',
    headers: SB_H,
  });
  return r.ok;
}

// ═══════════════════════════════════════════
//  高層 API — 頁面直接呼叫
// ═══════════════════════════════════════════
const DB = {

  // ── 倉庫庫存 ──────────────────────────────
  // full_inventory  = Supabase view（唯讀，包含 name_zh 等 join 欄位）
  // warehouse_inventory = 實際 table（寫入目標）
  getFullInventory : ()          => dbGet('full_inventory', 'select=*&limit=10000'),
  patchInventory   : (id, body)  => dbPatch('warehouse_inventory', id, body),
  postInventory    : (body)      => dbPost('warehouse_inventory', body),
  deleteInventory  : (id)        => dbDelete('warehouse_inventory', id),

  // ── 操作者 ────────────────────────────────
  getOperators     : ()          => dbGet('operators', 'select=*&order=id'),

  // ── 操作記錄 ──────────────────────────────
  writeLog         : (entry)     => dbPost('operation_logs', entry),
  getLogs          : (limit = 50)=> dbGet('operation_logs', `select=*&order=created_at.desc&limit=${limit}`),

  // ── 任務 ──────────────────────────────────
  getTasks         : ()          => dbGet('daily_tasks', 'select=*&order=date.desc'),
  patchTask        : (id, body)  => dbPatch('daily_tasks', id, body),
  postTask         : (body)      => dbPost('daily_tasks', body),
  deleteTask       : (id)        => dbDelete('daily_tasks', id),

  // ── 專案 ──────────────────────────────────
  getProjects      : ()          => dbGet('projects', 'select=*'),
  patchProject     : (id, body)  => dbPatch('projects', id, body),
  postProject      : (body)      => dbPost('projects', body),

  // ── 里程碑 ────────────────────────────────
  getMilestones    : (pid)       => dbGet('project_milestones', `select=*&project_id=eq.${pid}&order=sort_order`),
  postMilestone    : (body)      => dbPost('project_milestones', body),
  patchMilestone   : (id, body)  => dbPatch('project_milestones', id, body),

  // ── 留言 ──────────────────────────────────
  getComments      : (pid)       => dbGet('project_comments', `select=*&project_id=eq.${pid}&order=created_at`),
  postComment      : (body)      => dbPost('project_comments', body),
};

// ═══════════════════════════════════════════
//  DEMO 假資料
//
//  full_inventory.inventory_id
//       == warehouse_inventory.id
//  （兩者用同一值，方便 dbPatch 同步）
// ═══════════════════════════════════════════
const MOCK_DATA = {

  // ── 任務 ──────────────────────────────────
  daily_tasks: [
    { id:'t1', title:'跟進訂單 #1234',  type:'follow_up', priority:'high',   status:'pending', date:'2026-11-29', handled_by:'Alice' },
    { id:'t2', title:'入庫 SKU-760003', type:'incoming',  priority:'medium', status:'done',    date:'2026-11-28', done_by:'Bob', done_at:new Date().toISOString() },
    { id:'t3', title:'Shopify 寄出',    type:'shopify',   priority:'low',    status:'pending', date:'2026-12-05' },
  ],

  // ── 專案 ──────────────────────────────────
  projects: [
    { id:'p1', title:'展會準備',  status:'active',  assigned_to:'Alice', due_date:'2026-12-15', description:'展會價錢牌生成器開發' },
    { id:'p2', title:'ERP 系統',  status:'on_hold', assigned_to:'Bob',   due_date:'2027-01-01', description:'內部系統整合' },
  ],
  project_milestones: [
    { id:'m1', project_id:'p1', title:'完成 UI 設計', due_date:'2026-12-01', completed_at:new Date().toISOString(), completed_by:'Alice', sort_order:1 },
    { id:'m2', project_id:'p1', title:'Excel 匯入',   due_date:'2026-12-10', completed_at:null, sort_order:2 },
  ],
  project_comments: [
    { id:'c1', project_id:'p1', content:'設計稿已確認', author:'Alice', created_at:new Date().toISOString() },
  ],

  // ── 操作者 ────────────────────────────────
  operators: [
    { id:'S01', name:'Joey'   },
    { id:'S02', name:'Sam'    },
    { id:'S03', name:'Ray'    },
    { id:'S04', name:'Andrew' },
    { id:'S05', name:'Tabris' },
    { id:'S06', name:'Winse'  },
  ],

  // ── 操作記錄 ──────────────────────────────
  operation_logs: [
    { id:'log-001', sku:'E0204', action:'adjust',   diff:+5, operator_id:'S01', note:'月盤調整', created_at:new Date(Date.now()-86400000).toISOString() },
    { id:'log-002', sku:'A0101', action:'subtract', diff:-2, operator_id:'S02', note:'出貨',     created_at:new Date(Date.now()-3600000).toISOString()  },
  ],

  // ── 倉庫庫存（full_inventory view）────────
  //  inventory_id  對應 warehouse_inventory.id
  full_inventory: [
    // ── Rack A1 ──
    { inventory_id:'inv-001', sku:'A0101', name_zh:'玻璃水樽 500ml',      aisle:'A', rack:1, layer:1, total_layers:5, box_qty:5,  units_per_box:24, pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'易碎，小心處理' },
    { inventory_id:'inv-002', sku:'A0102', name_zh:'玻璃水樽 1L',          aisle:'A', rack:1, layer:2, total_layers:5, box_qty:3,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:0,  notes:'' },
    // ── Rack B1 ──
    { inventory_id:'inv-003', sku:'E0204', name_zh:'多功能收納盒（大）',   aisle:'B', rack:1, layer:2, total_layers:5, box_qty:3,  units_per_box:12, pack_qty:0, units_per_pack:6, loose_qty:5,  notes:'' },
    { inventory_id:'inv-004', sku:'E0204', name_zh:'多功能收納盒（大）',   aisle:'B', rack:1, layer:3, total_layers:5, box_qty:1,  units_per_box:12, pack_qty:2, units_per_pack:6, loose_qty:0,  notes:'' },
    // ── Rack B2 ──
    { inventory_id:'inv-005', sku:'E0301', name_zh:'多功能收納盒（小）',   aisle:'B', rack:2, layer:1, total_layers:5, box_qty:6,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:4,  notes:'' },
    // ── Rack C1 ──
    { inventory_id:'inv-006', sku:'C0302', name_zh:'不鏽鋼餐具套裝',       aisle:'C', rack:1, layer:2, total_layers:5, box_qty:2,  units_per_box:10, pack_qty:3, units_per_pack:5, loose_qty:7,  notes:'' },
    // ── Rack D1 ──
    { inventory_id:'inv-007', sku:'D0401', name_zh:'摺疊購物袋',            aisle:'D', rack:1, layer:1, total_layers:5, box_qty:10, units_per_box:50, pack_qty:0, units_per_pack:0, loose_qty:12, notes:'' },
    // ── Rack E1 ──
    { inventory_id:'inv-008', sku:'E0501', name_zh:'矽膠保鮮盒套裝',        aisle:'E', rack:1, layer:3, total_layers:5, box_qty:4,  units_per_box:6,  pack_qty:0, units_per_pack:0, loose_qty:2,  notes:'' },
    // ── Rack F1 ──
    { inventory_id:'inv-009', sku:'F0601', name_zh:'竹製砧板',               aisle:'F', rack:1, layer:1, total_layers:5, box_qty:6,  units_per_box:4,  pack_qty:0, units_per_pack:0, loose_qty:1,  notes:'' },
    // ── Rack N1 ──
    { inventory_id:'inv-010', sku:'N1001', name_zh:'木製衣架（10入）',      aisle:'N', rack:1, layer:2, total_layers:5, box_qty:8,  units_per_box:10, pack_qty:0, units_per_pack:0, loose_qty:4,  notes:'' },
    { inventory_id:'inv-011', sku:'N1002', name_zh:'不鏽鋼衣架（5入）',    aisle:'N', rack:1, layer:3, total_layers:5, box_qty:5,  units_per_box:20, pack_qty:2, units_per_pack:5, loose_qty:0,  notes:'' },
    // ── Rack R1 ──
    { inventory_id:'inv-012', sku:'R1001', name_zh:'防水收納袋 L',          aisle:'R', rack:1, layer:1, total_layers:4, box_qty:3,  units_per_box:20, pack_qty:0, units_per_pack:0, loose_qty:8,  notes:'' },
    { inventory_id:'inv-013', sku:'R1002', name_zh:'防水收納袋 M',          aisle:'R', rack:1, layer:2, total_layers:4, box_qty:5,  units_per_box:20, pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'' },
    // ── Rack Z1 ──
    { inventory_id:'inv-014', sku:'Z0101', name_zh:'展示架（大）',          aisle:'Z', rack:1, layer:1, total_layers:4, box_qty:0,  units_per_box:1,  pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'展示用' },
    // ── Rack L1 ──
    { inventory_id:'inv-015', sku:'L0101', name_zh:'真空壓縮袋（3入）',    aisle:'L', rack:1, layer:2, total_layers:4, box_qty:7,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:5,  notes:'' },
    { inventory_id:'inv-016', sku:'L0102', name_zh:'真空壓縮袋（5入）',    aisle:'L', rack:1, layer:3, total_layers:4, box_qty:4,  units_per_box:12, pack_qty:3, units_per_pack:3, loose_qty:1,  notes:'' },
  ],

  // ── 倉庫庫存（warehouse_inventory table）──
  //  id 值與上方 full_inventory.inventory_id 相同
  warehouse_inventory: [
    { id:'inv-001', sku:'A0101', aisle:'A', rack:1, layer:1, total_layers:5, box_qty:5,  units_per_box:24, pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'易碎，小心處理' },
    { id:'inv-002', sku:'A0102', aisle:'A', rack:1, layer:2, total_layers:5, box_qty:3,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:0,  notes:'' },
    { id:'inv-003', sku:'E0204', aisle:'B', rack:1, layer:2, total_layers:5, box_qty:3,  units_per_box:12, pack_qty:0, units_per_pack:6, loose_qty:5,  notes:'' },
    { id:'inv-004', sku:'E0204', aisle:'B', rack:1, layer:3, total_layers:5, box_qty:1,  units_per_box:12, pack_qty:2, units_per_pack:6, loose_qty:0,  notes:'' },
    { id:'inv-005', sku:'E0301', aisle:'B', rack:2, layer:1, total_layers:5, box_qty:6,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:4,  notes:'' },
    { id:'inv-006', sku:'C0302', aisle:'C', rack:1, layer:2, total_layers:5, box_qty:2,  units_per_box:10, pack_qty:3, units_per_pack:5, loose_qty:7,  notes:'' },
    { id:'inv-007', sku:'D0401', aisle:'D', rack:1, layer:1, total_layers:5, box_qty:10, units_per_box:50, pack_qty:0, units_per_pack:0, loose_qty:12, notes:'' },
    { id:'inv-008', sku:'E0501', aisle:'E', rack:1, layer:3, total_layers:5, box_qty:4,  units_per_box:6,  pack_qty:0, units_per_pack:0, loose_qty:2,  notes:'' },
    { id:'inv-009', sku:'F0601', aisle:'F', rack:1, layer:1, total_layers:5, box_qty:6,  units_per_box:4,  pack_qty:0, units_per_pack:0, loose_qty:1,  notes:'' },
    { id:'inv-010', sku:'N1001', aisle:'N', rack:1, layer:2, total_layers:5, box_qty:8,  units_per_box:10, pack_qty:0, units_per_pack:0, loose_qty:4,  notes:'' },
    { id:'inv-011', sku:'N1002', aisle:'N', rack:1, layer:3, total_layers:5, box_qty:5,  units_per_box:20, pack_qty:2, units_per_pack:5, loose_qty:0,  notes:'' },
    { id:'inv-012', sku:'R1001', aisle:'R', rack:1, layer:1, total_layers:4, box_qty:3,  units_per_box:20, pack_qty:0, units_per_pack:0, loose_qty:8,  notes:'' },
    { id:'inv-013', sku:'R1002', aisle:'R', rack:1, layer:2, total_layers:4, box_qty:5,  units_per_box:20, pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'' },
    { id:'inv-014', sku:'Z0101', aisle:'Z', rack:1, layer:1, total_layers:4, box_qty:0,  units_per_box:1,  pack_qty:0, units_per_pack:0, loose_qty:3,  notes:'展示用' },
    { id:'inv-015', sku:'L0101', aisle:'L', rack:1, layer:2, total_layers:4, box_qty:7,  units_per_box:12, pack_qty:0, units_per_pack:0, loose_qty:5,  notes:'' },
    { id:'inv-016', sku:'L0102', aisle:'L', rack:1, layer:3, total_layers:4, box_qty:4,  units_per_box:12, pack_qty:3, units_per_pack:3, loose_qty:1,  notes:'' },
  ],
};

// ── 自動初始化（頁面載入時立即執行）─────────
initDB();
