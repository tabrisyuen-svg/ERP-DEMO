// ═══════════════════════════════════════════
//  DB.JS — 自動偵測版
//  填入正式 Supabase → 自動用真實 DB
//  留空 / 連不上   → 自動跌落 DEMO 假資料
// ═══════════════════════════════════════════

const DB_CONFIG = {
  url : '',  // ← 部署時填入正式 Supabase URL
  key : '',  // ← 部署時填入正式 Anon Key
};

// ── 狀態 ──────────────────────────────────
let IS_DEMO = true;
let SB_URL  = DB_CONFIG.url;
let SB_KEY  = DB_CONFIG.key;
let SB_H    = {};

// ── 自動偵測 ──────────────────────────────
async function initDB() {
  if (!SB_URL || !SB_KEY) {
    _setDemo('未填入 Supabase 設定');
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
    // DEMO：本地假新增（加隨機 id）
    const row = { id: 'demo-' + Date.now(), ...body };
    MOCK_DATA[table]?.unshift(row);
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
    // DEMO：本地假更新
    const arr = MOCK_DATA[table];
    if (arr) {
      const i = arr.findIndex(x => x.id === id);
      if (i > -1) Object.assign(arr[i], body);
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
    // DEMO：本地假刪除
    if (MOCK_DATA[table]) {
      MOCK_DATA[table] = MOCK_DATA[table].filter(x => x.id !== id);
    }
    console.log('[DB DEMO] DELETE', table, id);
    return true;
  }
  const r = await fetch(`${SB_URL}/rest/v1/${table}?id=eq.${id}`, {
    method : 'DELETE',
    headers: SB_H,
  });
  return r.ok;
}

// ── DEMO 假資料 ───────────────────────────
const MOCK_DATA = {
  daily_tasks: [
    { id:'t1', title:'跟進訂單 #1234',  type:'follow_up', priority:'high',   status:'pending', date:'2026-11-29', handled_by:'Alice' },
    { id:'t2', title:'入庫 SKU-760003', type:'incoming',  priority:'medium', status:'done',    date:'2026-11-28', done_by:'Bob', done_at:new Date().toISOString() },
    { id:'t3', title:'Shopify 寄出',    type:'shopify',   priority:'low',    status:'pending', date:'2026-12-05' },
  ],
  projects: [
    { id:'p1', title:'展會準備',  status:'active',  assigned_to:'Alice', due_date:'2026-12-15', description:'展會價錢牌生成器開發' },
    { id:'p2', title:'ERP 系統',  status:'on_hold', assigned_to:'Bob',   due_date:'2027-01-01', description:'內部系統整合' },
  ],
  project_milestones: [
    { id:'m1', project_id:'p1', title:'完成 UI 設計', due_date:'2026-12-01', completed_at:new Date().toISOString(), completed_by:'Alice', sort_order:1 },
    { id:'m2', project_id:'p1', title:'Excel 匯入',  due_date:'2026-12-10', completed_at:null, sort_order:2 },
  ],
  project_comments: [
    { id:'c1', project_id:'p1', content:'設計稿已確認', author:'Alice', created_at:new Date().toISOString() },
  ],
};
