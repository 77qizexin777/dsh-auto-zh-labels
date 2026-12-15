// SPDX-License-Identifier: MIT
// 本文件部分函数改写自 dsh-zh-layer，原作者 Lin-AxiomSight (https://github.com/Lin-AxiomSight)
// MIT License, Copyright (c) 2026 Lin-AxiomSight；沿用范围详见 THIRD_PARTY_NOTICES.md。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const name = "auto-zh-labels";
export const inject = ["webServer"];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG = "dsh-auto-zh-labels";
const API_BASE = "/api/dsh-auto-zh-labels";
const TOKEN_HEADER = "x-dsh-auto-zh-labels-token";
const API_TOKEN = crypto.randomBytes(32).toString("hex");
const MAX_BODY = 256 * 1024;
const MAX_NAME = 200;
const MAX_TITLE = 24;
const MAX_ONELINE = 120;
const DEFAULT_CONFIG = { auto: true, intervalMinutes: 5, maxPerScan: 20 };
const TABLE_BY_TYPE = { skill: "skills", plugin: "plugins", skills: "skills", plugins: "plugins" };
/** 描述指纹版本：改算法或改截断长度时加一，旧条目只重新打指纹、不触发重命名。 */
const HASH_VERSION = 2;
/** 条目连续多少轮扫描没出现才判定为已卸载，避免服务未就绪时误删。 */
const ORPHAN_MISS_LIMIT = 3;

function resolveHome() {
  const env = process.env.DSH_HOME;
  if (typeof env === "string" && env.trim() !== "") return env.trim();
  return path.join(os.homedir(), ".dsh");
}
const HOME = resolveHome();
const DATA_DIR = path.join(HOME, "auto-zh-labels");
const STORE_FILE = path.join(DATA_DIR, "labels.json");
const CONFIG_FILE = path.join(DATA_DIR, "settings.json");

function clip(s, n) {
  const t = String(s == null ? "" : s).trim();
  return t.length > n ? t.slice(0, n).trimEnd() : t;
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJsonAtomic(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, file);
    return true;
  } catch { return false; }
}
function textOf(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return value.zh || value.en || value["zh-CN"] || "";
  return "";
}
function bareNameOf(specifier) {
  if (typeof specifier !== "string") return "";
  const request = specifier.trim();
  if (request === "" || request.startsWith("cordis:")) return "";
  if (/^[.\/\\#]/.test(request) || request.includes(":")) return "";
  const parts = request.split("/").filter((p) => p !== "");
  if (parts.length === 0) return "";
  if (request.startsWith("@")) return parts.length >= 2 ? parts[0] + "/" + parts[1] : "";
  return parts[0];
}
function normalizeEntry(entry) {
  if (!entry) return null;
  if (typeof entry === "string") {
    const title = clip(entry, MAX_TITLE);
    return title ? { title, oneLine: "", source: "seed" } : null;
  }
  if (typeof entry !== "object" || Array.isArray(entry)) return null;
  const title = typeof entry.title === "string" ? clip(entry.title, MAX_TITLE) : "";
  const oneLine = typeof entry.oneLine === "string" ? clip(entry.oneLine, MAX_ONELINE) : "";
  if (!title && !oneLine) return null;
  return { ...entry, title, oneLine };
}
function parseSkillFrontmatter(text) {
  const raw = String(text || "").replace(/^\uFEFF/, "");
  const lines = raw.split(/\r?\n/);
  let start = 0;
  while (start < lines.length && lines[start].trim() === "") start++;
  if (start >= lines.length || lines[start].trim() !== "---") return {};
  const out = {};
  let key = "";
  let block = [];
  const flush = () => {
    if (!key) return;
    const val = block.join(" ").replace(/\s+/g, " ").trim();
    out[key] = val.replace(/^["']|["']$/g, "");
    key = "";
    block = [];
  };
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "---") { flush(); break; }
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (m && !/^\s/.test(line)) {
      flush();
      key = m[1];
      const v = m[2].trim();
      if (v === ">" || v === ">-" || v === "|" || v === "|-") {
        // multiline: collect indented lines into block
      } else {
        out[key] = v.replace(/^["']|["']$/g, "");
        key = "";
      }
    } else if (key) {
      const t = line.trim();
      if (t) block.push(t);
    }
  }
  return out;
}
/** mtime 缓存：文件没变就不重复解析，F 盘这种慢盘上省掉大半读盘。 */
const LOCAL_SKILL_CACHE = new Map();
function readLocalSkill(name, file) {
  try {
    const stat = fs.statSync(file);
    const key = file;
    const cached = LOCAL_SKILL_CACHE.get(key);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.skill;
    const meta = parseSkillFrontmatter(fs.readFileSync(file, "utf8"));
    const skill = {
      name: typeof meta.name === "string" && meta.name.trim() ? meta.name.trim() : name,
      description: typeof meta.description === "string" ? meta.description.trim() : "",
    };
    LOCAL_SKILL_CACHE.set(key, { mtimeMs: stat.mtimeMs, size: stat.size, skill });
    return skill;
  } catch {
    LOCAL_SKILL_CACHE.delete(file);
    return null;
  }
}
function collectLocalSkills() {
  const roots = [
    path.join(HOME, "skills"),
    path.join(HOME, "agent-skills"),
    path.join(os.homedir(), ".agents", "skills"),
  ];
  const out = [];
  for (const root of roots) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(root, entry.name);
      let skill = readLocalSkill(entry.name, path.join(dir, "SKILL.md"));
      if (!skill) skill = readLocalSkill(entry.name, path.join(dir, "skill.md"));
      if (skill && skill.name) out.push(skill);
    }
  }
  return out;
}
function loadSeed() {
  const raw = readJson(path.join(__dirname, "seed-labels.json"), {});
  const out = { skills: {}, plugins: {} };
  for (const table of ["skills", "plugins"]) {
    const src = raw && raw[table] && typeof raw[table] === "object" ? raw[table] : {};
    for (const [name, entry] of Object.entries(src)) {
      if (name === "__proto__" || name === "constructor" || name === "prototype") continue;
      const norm = normalizeEntry(entry);
      if (norm) out[table][name] = norm;
    }
  }
  return out;
}
const SEED = loadSeed();

function loadStore() {
  const raw = readJson(STORE_FILE, {});
  const out = { version: 1, skills: {}, plugins: {} };
  for (const table of ["skills", "plugins"]) {
    const src = raw && raw[table] && typeof raw[table] === "object" ? raw[table] : {};
    for (const [name, entry] of Object.entries(src)) {
      if (name === "__proto__" || name === "constructor" || name === "prototype") continue;
      const norm = normalizeEntry(entry);
      if (norm) out[table][name] = norm;
    }
  }
  return out;
}
function loadConfig() {
  const raw = readJson(CONFIG_FILE, {});
  const cfg = { ...DEFAULT_CONFIG };
  if (raw && typeof raw.auto === "boolean") cfg.auto = raw.auto;
  if (raw && Number.isFinite(Number(raw.intervalMinutes))) cfg.intervalMinutes = Math.max(1, Math.min(1440, Math.round(Number(raw.intervalMinutes))));
  if (raw && Number.isFinite(Number(raw.maxPerScan))) cfg.maxPerScan = Math.max(1, Math.min(50, Math.round(Number(raw.maxPerScan))));
  return cfg;
}
function hashText(text) {
  return crypto.createHash("sha1").update(String(text || "")).digest("hex").slice(0, 12);
}

function createRuntime(ctx) {
  let store = loadStore();
  let config = loadConfig();
  const status = { running: false, lastScanAt: null, lastAttemptAt: 0, lastAdded: 0, summaryPending: 0, lastSummaryAdded: 0, pending: 0, lastError: "", lastSaveError: "", consecutiveFailures: 0, cachedLocalSkills: 0, refreshed: 0, dropped: 0, orphanPending: 0 };
  let lastAttemptAt = 0;

  /** 写盘结果必须回到调用方：F 盘异常时不能假装保存成功。 */
  function saveStore() {
    const ok = writeJsonAtomic(STORE_FILE, store);
    status.lastSaveError = ok ? "" : "标签文件写入失败：" + STORE_FILE;
    return ok;
  }
  function saveConfig() {
    const ok = writeJsonAtomic(CONFIG_FILE, config);
    status.lastSaveError = ok ? "" : "设置文件写入失败：" + CONFIG_FILE;
    return ok;
  }
  function tableFor(type) { return TABLE_BY_TYPE[String(type || "").toLowerCase()] || ""; }
  function mergedTable(table) {
    const out = {};
    for (const [k, v] of Object.entries(SEED[table] || {})) out[k] = { ...v };
    for (const [k, v] of Object.entries(store[table] || {})) {
      const base = out[k] || {};
      const merged = { ...base, ...v };
      if (!merged.title && base.title) merged.title = base.title;
      if (!merged.oneLine && base.oneLine) merged.oneLine = base.oneLine;
      out[k] = merged;
    }
    return out;
  }
  function mergedAll() { return { skills: mergedTable("skills"), plugins: mergedTable("plugins") }; }
  function getLabel(type, name) {
    if (!name) return null;
    const table = tableFor(type);
    if (!table) return null;
    const all = mergedTable(table);
    if (Object.prototype.hasOwnProperty.call(all, name)) return all[name];
    const bare = bareNameOf(name);
    if (bare && bare !== name && Object.prototype.hasOwnProperty.call(all, bare)) return all[bare];
    const unscoped = name.startsWith("@") && name.includes("/") ? name.slice(name.indexOf("/") + 1) : "";
    if (unscoped && Object.prototype.hasOwnProperty.call(all, unscoped)) return all[unscoped];
    return null;
  }
  function hasLabel(type, name) {
    const label = getLabel(type, name);
    return !!(label && (label.title || label.oneLine));
  }
  function updateConfig(data) {
    const previous = config;
    const next = { ...config };
    if (data && typeof data.auto === "boolean") next.auto = data.auto;
    if (data && data.intervalMinutes !== undefined && Number.isFinite(Number(data.intervalMinutes))) {
      next.intervalMinutes = Math.max(1, Math.min(1440, Math.round(Number(data.intervalMinutes))));
    }
    if (data && data.maxPerScan !== undefined && Number.isFinite(Number(data.maxPerScan))) {
      next.maxPerScan = Math.max(1, Math.min(50, Math.round(Number(data.maxPerScan))));
    }
    config = next;
    const saved = saveConfig();
    if (!saved) {
      config = previous;
      throw new Error("设置未写入磁盘：" + CONFIG_FILE);
    }
    return config;
  }
  function setManual(data) {
    if (!data || typeof data !== "object") throw new Error("请求内容格式不对");
    const table = tableFor(data.type);
    if (!table) throw new Error("type 只能是 skill 或 plugin");
    const name = clip(data.name, MAX_NAME);
    if (!name) throw new Error("缺少 name");
    const title = typeof data.title === "string" ? clip(data.title, MAX_TITLE) : "";
    const oneLine = typeof data.oneLine === "string" ? clip(data.oneLine, MAX_ONELINE) : "";
    if (!title && !oneLine) {
      delete store[table][name];
    } else {
      if (!title) throw new Error("中文名不能为空");
      store[table][name] = { title, oneLine, source: "manual", updatedAt: new Date().toISOString() };
    }
    if (!saveStore()) throw new Error("标签未写入磁盘：" + STORE_FILE);
    return getLabel(data.type, name) || null;
  }
  function resetLabel(data) {
    if (!data || typeof data !== "object") throw new Error("请求内容格式不对");
    const table = tableFor(data.type);
    if (!table) throw new Error("type 只能是 skill 或 plugin");
    const name = clip(data.name, MAX_NAME);
    if (!name) throw new Error("缺少 name");
    delete store[table][name];
    if (!saveStore()) throw new Error("标签未写入磁盘：" + STORE_FILE);
    return true;
  }
  async function collectAllItems() {
    const out = [];
    const seen = new Map();
    function push(type, name, description) {
      if (!name || name === PKG) return;
      const key = type + ":" + name;
      const clean = clip(String(description || "").replace(/\s+/g, " "), 800);
      const existing = seen.get(key);
      if (existing) {
        if (clean.length > existing.description.length) existing.description = clean;
        return;
      }
      const item = { key, type, name, description: clean };
      seen.set(key, item);
      out.push(item);
    }
    try {
      const registry = ctx.get("skills");
      if (registry && typeof registry.snapshot === "function") {
        const snap = await registry.snapshot({});
        for (const skill of (snap && snap.skills) || []) {
          if (!skill || typeof skill.name !== "string" || !skill.name) continue;
          const inv = skill.invocation;
          if (inv && inv.modelInvocable === false && inv.userInvocable === false) continue;
          const desc = [skill.description, skill.whenToUse ? "When to use: " + skill.whenToUse : ""]
            .filter(Boolean).join("\n");
          push("skill", skill.name, desc);
        }
      }
    } catch (e) { logWarn("skills snapshot failed: " + String((e && e.message) || e)); }
    try {
      for (const skill of collectLocalSkills()) push("skill", skill.name, skill.description);
    } catch (e) { logWarn("local skills scan failed: " + String((e && e.message) || e)); }
    try {
      const manager = ctx.get("pluginManager");
      if (manager && typeof manager.listBundles === "function") {
        const bundles = await manager.listBundles();
        for (const bundle of Array.isArray(bundles) ? bundles : []) {
          if (!bundle) continue;
          const n = bundle.name || bundle.moduleName || bundle.rowId;
          if (typeof n !== "string" || !n) continue;
          if (n.startsWith("@deepseek-ai/") || n === PKG) continue;
          push("plugin", n, textOf(bundle.meta && bundle.meta.description));
        }
      }
    } catch (e) { logWarn("plugin list failed: " + String((e && e.message) || e)); }
    return out;
  }
  function logWarn(msg) {
    try { const lg = ctx.logger && ctx.logger("auto-zh-labels"); if (lg && lg.warn) lg.warn(msg); } catch {}
  }
  async function askModel(items, mode = "name") {
    const llm = ctx.get("llm");
    if (!llm || typeof llm.stream !== "function") throw new Error("LLM 服务未就绪");
    let selection = null;
    try {
      const dm = ctx.get("agentDefaultModel");
      selection = dm && typeof dm.currentSelection === "function" ? dm.currentSelection() : null;
    } catch {}
    const provider = selection && selection.provider ? selection.provider : "deepseek-official";
    const model = selection && selection.model ? selection.model : "deepseek-flash";
    const payload = items.map((it) => {
      const out = { key: it.key, type: it.type, name: it.name, description: clip(it.description, 300) };
      if (mode === "summary") {
        const label = getLabel(it.type, it.name);
        out.title = label && label.title ? label.title : "";
      }
      return out;
    });
    const namePrompt = [
      "You name functions for the DeepSeek Harness UI.",
      "For every item, return a short Chinese functional name (title, at most 10 Chinese characters) that tells the user WHAT IT DOES.",
      "Do NOT translate package names literally. Prefer plain, concrete Chinese labels such as 看抖音, 安卓付费墙, 角色管理.",
      "Also return oneLine: first understand the original description, then summarize it in one short, plain Chinese sentence (at most 60 characters) explaining what it does or how to use it. Do not translate word by word.",
      "Return strict JSON only, no markdown fences, and preserve every key exactly:",
      '{"items":[{"key":"<skill:name or plugin:name>","title":"中文短名","oneLine":"一句话说明"}]}',
      "If an item is unclear, use the name and description; never invent unrelated features.",
    ].join("\n");
    const summaryPrompt = [
      "You write Chinese hover summaries for the DeepSeek Harness UI.",
      "For every item, read its English description, translate its meaning into Chinese, then summarize it in ONE short, plain Chinese sentence (at most 60 Chinese characters).",
      "Say what the feature does and, when useful, how or when to use it. Do not translate word by word and do not add marketing adjectives.",
      "The item already has a Chinese short name in the title field; use it as context but do not return a new title.",
      "Return strict JSON only, no markdown fences, and preserve every key exactly:",
      '{"items":[{"key":"<skill:name or plugin:name>","oneLine":"中文的一句话总结"}]}',
    ].join("\n");
    const stream = llm.stream({
      provider,
      model,
      temperature: 0,
      system: mode === "summary" ? summaryPrompt : namePrompt,
      messages: [{ role: "user", content: [{ type: "text", text: JSON.stringify(payload) }] }],
      signal: AbortSignal.timeout(90000),
    });
    let text = "";
    for await (const chunk of stream) {
      if (!chunk) continue;
      if (chunk.type === "text-delta") text += chunk.text || chunk.delta || "";
    }
    let parsed = null;
    const objStart = text.indexOf("{");
    const objEnd = text.lastIndexOf("}");
    if (objStart >= 0 && objEnd > objStart) {
      try { parsed = JSON.parse(text.slice(objStart, objEnd + 1)); } catch {}
    }
    if (!parsed) {
      const arrStart = text.indexOf("[");
      const arrEnd = text.lastIndexOf("]");
      if (arrStart >= 0 && arrEnd > arrStart) {
        try { parsed = JSON.parse(text.slice(arrStart, arrEnd + 1)); } catch {}
      }
    }
    if (!parsed) throw new Error("模型没有返回 JSON：" + clip(text, 160));
    const pendingByKey = new Map(items.map((it) => [it.key, it]));
    const result = {};
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : []);
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      let key = typeof item.key === "string" ? item.key.trim() : "";
      let target = pendingByKey.get(key);
      if (!target && typeof item.name === "string") {
        const hits = items.filter((it) => it.name === item.name.trim());
        if (hits.length === 1) target = hits[0];
      }
      if (!target) continue;
      const title = typeof item.title === "string" ? clip(item.title, MAX_TITLE) : "";
      if (mode !== "summary" && !title) continue;
      const oneLine = typeof item.oneLine === "string" ? clip(item.oneLine.trim().replace(/\s+/g, " "), MAX_ONELINE) : "";
      if (mode === "summary" && !oneLine) continue;
      result[target.key] = { title, oneLine };
    }
    if (Object.keys(result).length === 0) throw new Error(mode === "summary" ? "模型没有给出可用的中文说明" : "模型没有给出可用的中文名");
    return result;
  }
  async function scanNow(reason = "manual") {
    if (status.running) return { ok: true, skipped: true, busy: true };
    status.running = true;
    status.lastAttemptAt = Date.now();
    lastAttemptAt = Date.now();
    let added = 0;
    let summaryAdded = 0;
    try {
      const all = await collectAllItems();
      status.skillCount = all.filter((it) => it.type === "skill").length;
      status.pluginCount = all.filter((it) => it.type === "plugin").length;
      // 先给缺指纹的旧条目补指纹：只重算哈希，不调用模型、不改名字。
      let rebaselined = 0;
      for (const it of all) {
        if (!it.description) continue;
        const label = getLabel(it.type, it.name);
        if (!label || label.source === "manual") continue;
        if (label.hashVersion === HASH_VERSION) continue;
        const table = it.type === "skill" ? "skills" : "plugins";
        const prev = store[table][it.name] || {};
        store[table][it.name] = {
          ...prev,
          title: label.title || prev.title || "",
          oneLine: label.oneLine || prev.oneLine || "",
          source: prev.source || label.source || "auto",
          updatedAt: prev.updatedAt || new Date().toISOString(),
          descriptionHash: hashText(it.description),
          hashVersion: HASH_VERSION,
          missingScans: 0,
        };
        rebaselined++;
      }
      if (rebaselined > 0) saveStore();

      // 需要起名：全新条目，或描述变了需要按新功能重命名。
      const pending = all.filter((it) => {
        const label = getLabel(it.type, it.name);
        if (!label) return true;
        if (label.source === "manual") return false;
        if (it.description && label.hashVersion === HASH_VERSION && label.descriptionHash && label.descriptionHash !== hashText(it.description)) return true;
        return false;
      });
      status.pending = pending.length;
      let refreshed = 0;
      if (pending.length > 0) {
        const batch = pending.slice(0, config.maxPerScan);
        const labels = await askModel(batch, "name");
        for (const item of batch) {
          const label = labels[item.key];
          if (!label || !label.title) continue;
          const table = item.type === "skill" ? "skills" : "plugins";
          const existing = store[table][item.name];
          if (existing && existing.source === "manual") continue;
          const isRefresh = !!(existing || getLabel(item.type, item.name));
          store[table][item.name] = {
            title: label.title,
            oneLine: label.oneLine || "",
            source: "auto",
            updatedAt: new Date().toISOString(),
            descriptionHash: hashText(item.description),
            hashVersion: HASH_VERSION,
            missingScans: 0,
          };
          if (isRefresh) refreshed++; else added++;
        }
      }
      const needSummary = all.filter((it) => {
        const label = getLabel(it.type, it.name);
        if (!label || !it.description) return false;
        if (label.source === "manual") return false;
        // 描述变了：说明也要按新功能重写
        const stale = label.hashVersion === HASH_VERSION && label.descriptionHash && label.descriptionHash !== hashText(it.description);
        if (label.oneLine && !stale) return false;
        return true;
      });
      status.summaryPending = needSummary.length;
      if (needSummary.length > 0) {
        const batch = needSummary.slice(0, config.maxPerScan);
        const summaries = await askModel(batch, "summary");
        for (const item of batch) {
          const got = summaries[item.key];
          if (!got || !got.oneLine) continue;
          const table = item.type === "skill" ? "skills" : "plugins";
          const current = getLabel(item.type, item.name);
          if (!current || current.source === "manual") continue;
          const prev = store[table][item.name] || {};
          store[table][item.name] = {
            ...prev,
            title: current.title || prev.title || "",
            oneLine: got.oneLine,
            source: prev.source || current.source || "auto",
            updatedAt: new Date().toISOString(),
            descriptionHash: hashText(item.description),
            hashVersion: HASH_VERSION,
            missingScans: 0,
          };
          summaryAdded++;
        }
      }
      // 孤儿清理：连续多轮没出现的条目判定为已卸载。
      // 保守策略：只有当这一轮确实扫到了条目、且该类至少扫到 3 个时才敢判定缺失，
      // 免得服务没就绪时把标签全删了。
      let dropped = 0;
      let counterChanged = false;
      const counts = { skills: all.filter((x) => x.type === "skill").length, plugins: all.filter((x) => x.type === "plugin").length };
      const seenByTable = { skills: new Set(), plugins: new Set() };
      for (const it of all) {
        const table = it.type === "skill" ? "skills" : "plugins";
        seenByTable[table].add(it.name);
        // 同一条目在不同轮次可能报成带作用域名或不带，两种写法都算"见过"。
        const bare = bareNameOf(it.name);
        if (bare) seenByTable[table].add(bare);
        if (it.name.startsWith("@") && it.name.includes("/")) seenByTable[table].add(it.name.slice(it.name.indexOf("/") + 1));
      }
      for (const table of ["skills", "plugins"]) {
        if (counts[table] < 3) continue; // 服务没就绪时宁可不判、不乱删
        for (const name of Object.keys(store[table] || {})) {
          const entry = store[table][name];
          if (!entry || entry.source === "manual") continue;
          if (seenByTable[table].has(name)) {
            if (entry.missingScans) { entry.missingScans = 0; counterChanged = true; }
            continue;
          }
          const missing = (entry.missingScans || 0) + 1;
          if (missing >= ORPHAN_MISS_LIMIT) {
            delete store[table][name];
            dropped++;
            counterChanged = true;
          } else {
            entry.missingScans = missing;
            counterChanged = true;
          }
        }
      }
      status.orphanPending = Object.values(store.skills || {}).filter((e) => e && e.missingScans > 0).length
        + Object.values(store.plugins || {}).filter((e) => e && e.missingScans > 0).length;
      status.labelCount = Object.keys(store.skills || {}).length + Object.keys(store.plugins || {}).length;

      if (added > 0 || summaryAdded > 0 || rebaselined > 0 || dropped > 0 || counterChanged) {
        if (!saveStore()) throw new Error(status.lastSaveError || "标签写入失败");
      }
      status.pending = Math.max(0, pending.length - added - refreshed);
      status.summaryPending = Math.max(0, needSummary.length - summaryAdded);
      status.lastAdded = added;
      status.lastSummaryAdded = summaryAdded;
      status.refreshed = refreshed;
      status.dropped = dropped;
      status.lastError = "";
      status.consecutiveFailures = 0;
      status.cachedLocalSkills = LOCAL_SKILL_CACHE.size;
      status.lastScanAt = new Date().toISOString();
      return {
        ok: true,
        added,
        refreshed,
        dropped,
        summaryAdded,
        pending: pending.length,
        remaining: Math.max(0, pending.length - added - refreshed),
        summaryPending: needSummary.length,
        summaryRemaining: Math.max(0, needSummary.length - summaryAdded),
        reason,
      };
    } catch (e) {
      status.lastError = String((e && e.message) || e);
      status.consecutiveFailures = (status.consecutiveFailures || 0) + 1;
      status.lastScanAt = new Date().toISOString();
      logWarn("scan failed (" + status.consecutiveFailures + "): " + status.lastError);
      return { ok: false, error: status.lastError, reason };
    } finally {
      status.running = false;
    }
  }
  function publicState() {
    return {
      ok: true,
      config: { ...config },
      labels: mergedAll(),
      status: { ...status, lastAttemptAt },
    };
  }
  function merged(type, name) { return getLabel(type, name); }
  return { store, get config() { return config; }, status, saveStore, saveConfig, updateConfig, setManual, resetLabel, mergedAll, getLabel, scanNow, publicState, merged, tableFor };
}

function markWrapper(fn, symbol) {
  try { Object.defineProperty(fn, symbol, { value: true }); } catch { fn[symbol] = true; }
  return fn;
}
function mergeDisplayMeta(base, label, name) {
  if (!label || (!label.title && !label.oneLine)) return base;
  const src = base && typeof base === "object" ? base : {};
  const out = { ...src };
  const titleObj = src.title && typeof src.title === "object" ? src.title : null;
  const enTitle = titleObj ? (titleObj.en || name) : (typeof src.title === "string" ? src.title : name);
  const descObj = src.description && typeof src.description === "object" ? src.description : null;
  const enDesc = descObj ? (descObj.en || descObj.zh || "") : (typeof src.description === "string" ? src.description : "");
  if (label.title) {
    if (src.title && typeof src.title === "object") out.title = { ...src.title, zh: label.title };
    else out.title = { en: enTitle, zh: label.title };
  }
  if (label.oneLine) {
    if (src.description && typeof src.description === "object") out.description = { ...src.description, zh: label.oneLine };
    else out.description = { en: enDesc, zh: label.oneLine };
  }
  return out;
}
function installOfficialMeta(ctx, rt) {
  const symbol = Symbol.for("dsh-auto-zh-labels.official-meta");
  const service = ctx.get("pluginPackages");
  if (!service || typeof service.metaOf !== "function" || service.metaOf[symbol]) return;
  const raw = service.metaOf;
  const original = raw.bind(service);
  const wrapper = markWrapper(function (specifier, parentURL) {
    let base;
    try { base = original(specifier, parentURL); } catch { base = undefined; }
    const pluginName = bareNameOf(specifier);
    const label = pluginName ? rt.merged("plugin", pluginName) : null;
    if (!label) return base;
    try { return mergeDisplayMeta(base, label, pluginName); } catch { return base; }
  }, symbol);
  service.metaOf = wrapper;
  if (typeof service.removeListener !== "function") { /* no-op */ }
}
function installBundleMeta(ctx, rt) {
  const symbol = Symbol.for("dsh-auto-zh-labels.bundle-meta");
  const service = ctx.get("pluginManager");
  if (!service || typeof service.listBundles !== "function" || service.listBundles[symbol]) return;
  const raw = service.listBundles;
  const wrapper = markWrapper(function (...args) {
    return Promise.resolve(raw.apply(service, args)).then((value) => {
      if (Array.isArray(value)) {
        for (const bundle of value) {
          if (!bundle) continue;
          const n = bundle.name || bundle.moduleName || bundle.rowId;
          const label = n ? rt.merged("plugin", n) : null;
          if (!label) continue;
          try { bundle.meta = mergeDisplayMeta(bundle.meta, label, n); } catch {}
        }
      }
      return value;
    });
  }, symbol);
  service.listBundles = wrapper;
}

function sendJson(res, status, value) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(value));
}
function requestHost(req) { return String((req.headers && req.headers.host) || "").toLowerCase(); }
function originHost(value) {
  if (!value) return "";
  try { return new URL(value).host.toLowerCase(); } catch { return ""; }
}
function tokenOk(req) {
  const provided = req.headers && req.headers[TOKEN_HEADER];
  if (typeof provided !== "string" || provided.length !== API_TOKEN.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(API_TOKEN, "utf8")); } catch { return false; }
}
function guard(req, res, methods, needToken) {
  if (!methods.includes(req.method)) { sendJson(res, 405, { ok: false, error: "method not allowed" }); return false; }
  const origin = req.headers && req.headers.origin;
  if (origin === "null") { sendJson(res, 403, { ok: false, error: "forbidden" }); return false; }
  if (origin && originHost(origin) !== requestHost(req)) { sendJson(res, 403, { ok: false, error: "forbidden" }); return false; }
  if (!origin) {
    const referer = req.headers && req.headers.referer;
    const h = originHost(referer);
    if (h && h !== requestHost(req)) { sendJson(res, 403, { ok: false, error: "forbidden" }); return false; }
  }
  if (needToken && !tokenOk(req)) { sendJson(res, 403, { ok: false, error: "forbidden" }); return false; }
  return true;
}
function readBody(req, res, limit, onDone) {
  let body = "";
  let finished = false;
  req.on("data", (chunk) => {
    if (finished) return;
    body += chunk;
    if (body.length > limit) {
      finished = true;
      sendJson(res, 413, { ok: false, error: "payload too large" });
      try { req.removeAllListeners("data"); req.resume(); } catch {}
    }
  });
  req.on("end", () => {
    if (finished) return;
    finished = true;
    onDone(body);
  });
  req.on("error", () => {
    if (finished) return;
    finished = true;
    sendJson(res, 400, { ok: false, error: "bad request" });
  });
}
function jsonBody(body) {
  if (!body) return {};
  const data = JSON.parse(body);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("请求内容格式不对");
  return data;
}

export function apply(ctx) {
  const rt = createRuntime(ctx);

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/token",
    handler: (req, res) => {
      if (!guard(req, res, ["GET"], false)) return;
      sendJson(res, 200, { ok: true, token: API_TOKEN });
    },
  }), "auto-zh-labels: token api");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/state",
    handler: (req, res) => {
      if (!guard(req, res, ["GET"], true)) return;
      sendJson(res, 200, rt.publicState());
    },
  }), "auto-zh-labels: state api");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/config",
    handler: (req, res) => {
      if (!guard(req, res, ["POST"], true)) return;
      readBody(req, res, MAX_BODY, (body) => {
        try {
          const data = jsonBody(body);
          const config = rt.updateConfig(data);
          sendJson(res, 200, { ok: true, ...rt.publicState(), config });
        } catch (e) { sendJson(res, 400, { ok: false, error: String((e && e.message) || e) }); }
      });
    },
  }), "auto-zh-labels: config api");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/scan",
    handler: (req, res) => {
      if (!guard(req, res, ["POST"], true)) return;
      readBody(req, res, MAX_BODY, (body) => {
        try {
          jsonBody(body);
          rt.scanNow("manual").then((result) => sendJson(res, 200, { ...rt.publicState(), ...result, ok: result.ok !== false }))
            .catch((e) => sendJson(res, 200, { ...rt.publicState(), ok: false, error: String((e && e.message) || e) }));
        } catch (e) { sendJson(res, 400, { ok: false, error: String((e && e.message) || e) }); }
      });
    },
  }), "auto-zh-labels: scan api");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/set",
    handler: (req, res) => {
      if (!guard(req, res, ["POST"], true)) return;
      readBody(req, res, MAX_BODY, (body) => {
        try {
          const data = jsonBody(body);
          rt.setManual(data);
          sendJson(res, 200, { ok: true, ...rt.publicState() });
        } catch (e) { sendJson(res, 400, { ok: false, error: String((e && e.message) || e) }); }
      });
    },
  }), "auto-zh-labels: set api");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: API_BASE + "/reset",
    handler: (req, res) => {
      if (!guard(req, res, ["POST"], true)) return;
      readBody(req, res, MAX_BODY, (body) => {
        try {
          const data = jsonBody(body);
          rt.resetLabel(data);
          sendJson(res, 200, { ok: true, ...rt.publicState() });
        } catch (e) { sendJson(res, 400, { ok: false, error: String((e && e.message) || e) }); }
      });
    },
  }), "auto-zh-labels: reset api");

  try { if (typeof ctx.inject === "function") ctx.inject(["pluginPackages"], () => installOfficialMeta(ctx, rt)); } catch {}
  try { if (typeof ctx.inject === "function") ctx.inject(["pluginManager"], () => installBundleMeta(ctx, rt)); } catch {}

  ctx.effect(() => {
    let disposed = false;
    const intervalMs = () => Math.max(60, Number(rt.config.intervalMinutes) || 5) * 1000;
    // 技能注册表在宿主启动后一段时间才完整；太早扫会漏技能、多跑一轮。
    const startup = setTimeout(() => {
      if (disposed || !rt.config.auto) return;
      void rt.scanNow("startup");
    }, 12000);
    const ticker = setInterval(() => {
      if (disposed || !rt.config.auto || rt.status.running) return;
      const base = intervalMs();
      // 失败后退避：60s → 120s → 240s，最多 10 分钟，避免接口长期不可用时反复撞墙。
      const failures = rt.status.consecutiveFailures || 0;
      const retry = failures > 0 ? Math.min(base, 60000 * Math.pow(2, Math.min(failures, 4))) : base;
      const since = rt.status.lastAttemptAt ? Date.now() - rt.status.lastAttemptAt : Infinity;
      if (since >= retry) void rt.scanNow("auto");
    }, 30000);
    if (typeof ticker.unref === "function") ticker.unref();
    if (typeof startup.unref === "function") startup.unref();
    return () => { disposed = true; clearTimeout(startup); clearInterval(ticker); };
  }, "auto-zh-labels: scanner");
}
