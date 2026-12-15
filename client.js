// SPDX-License-Identifier: MIT
window.__ModuleLoader__.load({
  id: "dsh-auto-zh-labels",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const API = "/api/dsh-auto-zh-labels";
    const TOKEN_HEADER = "x-dsh-auto-zh-labels-token";
    const STYLE_ID = "dsh-auto-zh-labels-style";

    let labelState = { skills: {}, plugins: {} };
    let tokenCache = null;
    let tokenPromise = null;
    let passScheduled = false;
    let disposed = false;

    function getToken() {
      if (tokenCache) return Promise.resolve(tokenCache);
      if (tokenPromise) return tokenPromise;
      tokenPromise = fetch(API + "/token")
        .then((r) => r.json())
        .then((data) => { tokenCache = data && data.token ? data.token : null; return tokenCache; })
        .catch(() => null);
      return tokenPromise;
    }

    function apiFetch(path, options) {
      const opts = options || {};
      return getToken().then((token) => {
        const headers = Object.assign({}, opts.headers || {});
        if (token) headers[TOKEN_HEADER] = token;
        return fetch(API + path, Object.assign({}, opts, { headers })).then((res) => {
          return res.text().then((text) => {
            let data = null;
            try { data = JSON.parse(text); } catch (e) {}
            if (!res.ok || !data) throw new Error((data && data.error) || ("HTTP " + res.status));
            return data;
          });
        });
      });
    }

    function schedulePass() {
      if (passScheduled || disposed) return;
      passScheduled = true;
      const run = () => {
        passScheduled = false;
        try { applyDomLabels(); } catch (e) { console.warn("[auto-zh-labels] apply failed", e); }
      };
      if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(run);
      else setTimeout(run, 16);
    }

    function refreshState() {
      return apiFetch("/state").then((data) => {
        if (data && data.labels) {
          labelState = data.labels;
          schedulePass();
        }
        return data;
      });
    }

    function getTextNode(el) {
      for (const node of el.childNodes) {
        if (node.nodeType === 3 && /\S/.test(node.nodeValue || "")) return node;
      }
      return null;
    }

    function labelElement(el, tableNames) {
      if (!el || el.closest && el.closest("code")) return;
      const names = tableNames || {};
      let orig = el.getAttribute("data-azl-orig");
      const textNode = getTextNode(el);
      if (!textNode) return;
      if (!orig) {
        let raw = String(textNode.nodeValue || "").trim();
        raw = raw.replace(/\s+·\s+(开|关|默认)$/u, "");
        if (!raw) return;
        if (names[raw]) {
          orig = raw;
        } else {
          for (const key of Object.keys(names)) {
            if (names[key] && names[key].title === raw) { orig = key; break; }
          }
        }
        if (!orig) return;
      }
      const entry = names[orig];
      if (!entry || !entry.title) return;
      const applied = el.getAttribute("data-azl-applied") || "";
      const current = String(textNode.nodeValue || "");
      const trimmed = current.trim();
      if (trimmed === orig || trimmed === applied) {
        const suffix = current !== trimmed ? current.slice(trimmed.length) : "";
        const prefix = current !== trimmed ? current.slice(0, current.indexOf(trimmed)) : "";
        textNode.nodeValue = prefix + entry.title + suffix;
      } else if (trimmed !== entry.title) {
        if (current.indexOf(orig) >= 0) textNode.nodeValue = current.replace(orig, entry.title);
        else return;
      }
      el.setAttribute("data-azl-orig", orig);
      el.setAttribute("data-azl-applied", entry.title);
      let baseTitle = el.getAttribute("data-azl-base-title");
      if (baseTitle === null) {
        baseTitle = el.getAttribute("title") || "";
        el.setAttribute("data-azl-base-title", baseTitle);
      }
      const zhLine = String(entry.oneLine || "").trim();
      const tip = zhLine
        ? zhLine + "\n原名：" + orig
        : "原名：" + orig + (baseTitle && baseTitle !== orig ? "\n" + baseTitle : "");
      if (el.getAttribute("title") !== tip) el.setAttribute("title", tip);
    }

    function applyDomLabels() {
      const skills = labelState.skills || {};
      document.querySelectorAll(".cc-row-name").forEach((el) => labelElement(el, skills));
      // Slash menu: only rewrite item names that exactly match a known skill.
      document.querySelectorAll('[class*="itemName"]').forEach((el) => {
        if (!el || el.querySelector(".azl-wrap")) return;
        const textNode = getTextNode(el);
        if (!textNode) return;
        let raw = String(textNode.nodeValue || "").trim();
        if (!raw || raw.charAt(0) === "/" || /[\u4e00-\u9fa5]/.test(raw)) return;
        const entry = skills[raw];
        if (!entry || !entry.title) return;
        el.setAttribute("data-azl-orig", raw);
        textNode.nodeValue = entry.title;
        el.setAttribute("data-azl-applied", entry.title);
        const baseTitle = el.getAttribute("data-azl-base-title");
        if (baseTitle === null) el.setAttribute("data-azl-base-title", el.getAttribute("title") || "");
        const zhLine = String(entry.oneLine || "").trim();
        el.setAttribute("title", zhLine ? zhLine + "\n原名：" + raw : "原名：" + raw);
      });
    }

    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = [
        ".azl-page{display:flex;flex-direction:column;gap:16px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}",
        ".azl-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}",
        ".azl-title{font-size:14px;font-weight:600}",
        ".azl-note{color:var(--dsw-alias-label-secondary);font-size:12px}",
        ".azl-error{color:var(--dsw-alias-state-warn-primary);font-size:12px}",
        ".azl-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
        ".azl-input{height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}",
        ".azl-input:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}",
        ".azl-btn{height:28px;padding:0 11px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;font-size:12px}",
        ".azl-btn:hover{border-color:var(--dsw-alias-brand-primary)}",
        ".azl-btn:disabled{opacity:.5;cursor:default}",
        ".azl-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:auto;max-height:360px;background:var(--dsw-alias-bg-base)}",
        ".azl-item{display:flex;align-items:center;gap:8px;padding:8px 10px;border-top:1px solid var(--dsw-alias-border-l1)}",
        ".azl-item:first-child{border-top:none}",
        ".azl-badge{font-size:11px;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap}",
        ".azl-name{font-family:monospace;font-size:11px;color:var(--dsw-alias-label-secondary);flex:1 1 150px;min-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
        ".azl-small{flex:1 1 110px;min-width:90px}",
        ".azl-desc{flex:1.6 1 180px;min-width:140px}",
        ".azl-mono{font-family:monospace}",
      ].join("");
      document.head.appendChild(style);
    }

    function LabelRow(props) {
      const item = props.item;
      const [title, setTitle] = useState(item.title || "");
      const [oneLine, setOneLine] = useState(item.oneLine || "");
      const [busy, setBusy] = useState(false);
      useEffect(() => { setTitle(item.title || ""); setOneLine(item.oneLine || ""); }, [item.title, item.oneLine]);
      const save = () => {
        setBusy(true);
        apiFetch("/set", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: item.type, name: item.name, title, oneLine }),
        }).then((data) => { props.onChanged(data); })
          .catch((e) => props.onError(e.message || String(e)))
          .finally(() => setBusy(false));
      };
      const reset = () => {
        setBusy(true);
        apiFetch("/reset", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: item.type, name: item.name }),
        }).then((data) => { props.onChanged(data); })
          .catch((e) => props.onError(e.message || String(e)))
          .finally(() => setBusy(false));
      };
      return h("div", { className: "azl-item" },
        h("span", { className: "azl-badge" }, item.type === "skill" ? "技能" : "插件"),
        h("span", { className: "azl-name", title: item.name }, item.name),
        h("input", { className: "azl-input azl-small", value: title, onChange: (e) => setTitle(e.target.value), placeholder: "中文短名", disabled: busy }),
        h("input", { className: "azl-input azl-desc", value: oneLine, onChange: (e) => setOneLine(e.target.value), placeholder: "一句话说明", disabled: busy }),
        h("button", { className: "azl-btn", type: "button", onClick: save, disabled: busy || !title.trim() }, "保存"),
        h("button", { className: "azl-btn", type: "button", onClick: reset, disabled: busy }, "恢复自动")
      );
    }

    function LabelsSettings() {
      const [data, setData] = useState(null);
      const [draft, setDraft] = useState(null);
      const [filter, setFilter] = useState("");
      const [busy, setBusy] = useState(false);
      const [notice, setNotice] = useState("");
      const load = useCallback(() => {
        return refreshState().then((d) => {
          if (d && d.ok) setData(d);
        }).catch((e) => setNotice("读取状态失败：" + (e.message || e)));
      }, []);
      useEffect(() => {
        ensureStyle();
        load();
        const timer = setInterval(load, 8000);
        return () => clearInterval(timer);
      }, [load]);
      useEffect(() => {
        if (data && !draft) setDraft(data.config);
      }, [data, draft]);
      const onChanged = (d) => { if (d && d.labels) { labelState = d.labels; schedulePass(); } setData(d); setNotice("已保存"); };
      const onError = (msg) => setNotice("操作失败：" + msg);
      const saveDraft = () => {
        setBusy(true);
        apiFetch("/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) })
          .then((d) => { if (d.ok) { setData(d); setDraft(d.config); setNotice("设置已保存"); if (d.labels) labelState = d.labels; } else setNotice("保存失败：" + (d.error || "未知错误")); })
          .catch((e) => setNotice("保存失败：" + (e.message || e))).finally(() => setBusy(false));
      };
      const scan = () => {
        setBusy(true); setNotice("正在扫描新条目并起名…");
        apiFetch("/scan", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
          .then((d) => { if (d.labels) labelState = d.labels; setData(d); setDraft(d.config || draft); if (d.ok === false) setNotice("扫描失败：" + (d.error || "未知错误")); else setNotice("扫描完成，新命名 " + (d.added || 0) + " 项" + (d.summaryAdded ? "，补全中文说明 " + d.summaryAdded + " 项" : "") + (d.remaining ? "，还有 " + d.remaining + " 项待处理" : "") + (d.summaryRemaining ? "，还有 " + d.summaryRemaining + " 条说明待补全" : "")); })
          .catch((e) => setNotice("扫描失败：" + (e.message || e))).finally(() => setBusy(false));
      };
      if (!data) return h("div", { className: "azl-page" }, h("div", { className: "azl-note" }, "加载中…"));
      const items = [];
      for (const [name, entry] of Object.entries(data.labels.skills || {})) items.push(Object.assign({ type: "skill", name }, entry));
      for (const [name, entry] of Object.entries(data.labels.plugins || {})) items.push(Object.assign({ type: "plugin", name }, entry));
      items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "skill" ? -1 : 1));
      const q = filter.trim().toLowerCase();
      const shown = q ? items.filter((it) => (it.name + " " + (it.title || "") + " " + (it.oneLine || "")).toLowerCase().includes(q)) : items;
      const st = data.status || {};
      return h("div", { className: "azl-page" },
        h("div", { className: "azl-card" },
          h("div", { className: "azl-title" }, "自动中文标签"),
          h("div", { className: "azl-note" }, "给新安装的插件和技能自动起简短中文名。只改显示，不改调用名和 SKILL.md。"),
          h("div", { className: "azl-row" },
            h("label", null,
              h("input", { type: "checkbox", checked: !!(draft && draft.auto), onChange: (e) => setDraft(Object.assign({}, draft, { auto: e.target.checked })) }),
              " 自动给新条目命名"
            ),
            h("label", null, "检查间隔（分钟） ",
              h("input", { className: "azl-input azl-small", type: "number", min: 1, max: 1440, value: draft ? draft.intervalMinutes : 5, onChange: (e) => setDraft(Object.assign({}, draft, { intervalMinutes: Number(e.target.value) })) })
            ),
            h("label", null, "每轮最多 ",
              h("input", { className: "azl-input azl-small", type: "number", min: 1, max: 50, value: draft ? draft.maxPerScan : 20, onChange: (e) => setDraft(Object.assign({}, draft, { maxPerScan: Number(e.target.value) })) })
            ),
            h("button", { className: "azl-btn", type: "button", onClick: saveDraft, disabled: busy }, "保存设置"),
            h("button", { className: "azl-btn", type: "button", onClick: scan, disabled: busy || !!(st.running) }, st.running ? "正在扫描…" : "立即扫描并命名")
          ),
          h("div", { className: "azl-note" },
            "已命名 " + ((data.labels && Object.keys(data.labels.skills || {}).length + Object.keys(data.labels.plugins || {}).length) || 0) + " 项",
            st.lastScanAt ? " · 上次扫描 " + new Date(st.lastScanAt).toLocaleString() : "",
            st.lastAdded ? " · 上次新增 " + st.lastAdded : "" , st.lastSummaryAdded ? " · 上次补说明 " + st.lastSummaryAdded : ""
          ),
          h("div", { className: "azl-note" },
            (typeof st.labelCount === "number" ? "已存标签 " + st.labelCount + " 条 · " : ""),
            "待命名 " + (st.pending || 0) + " 项",
            " · 待补说明 " + (st.summaryPending || 0) + " 条",
            st.refreshed ? " · 上次重命名 " + st.refreshed : "",
            st.dropped ? " · 上次清理已卸载 " + st.dropped : "",
            (st.orphanPending || 0) > 0 ? " · 疑似已卸载待确认 " + st.orphanPending : "",
            typeof st.cachedLocalSkills === "number" && st.cachedLocalSkills > 0 ? " · 本地技能已缓存 " + st.cachedLocalSkills + " 个" : "",
            " · 下次检查间隔 " + ((st.consecutiveFailures || 0) > 0
              ? "退避中（已连续失败 " + st.consecutiveFailures + " 次）"
              : (draft ? draft.intervalMinutes : 5) + " 分钟")
          ),
          st.lastSaveError ? h("div", { className: "azl-error" }, "写入失败：" + st.lastSaveError + "（改动没有落盘，请检查磁盘或权限）") : null,
          st.lastError ? h("div", { className: "azl-error" }, "最近错误：" + st.lastError + ((st.consecutiveFailures || 0) > 0 ? "（连续 " + st.consecutiveFailures + " 次，将自动延长重试间隔）" : "")) : null,
          notice ? h("div", { className: "azl-note" }, notice) : null
        ),
        h("div", { className: "azl-card" },
          h("div", { className: "azl-row" },
            h("div", { className: "azl-title" }, "中文名管理"),
            h("input", { className: "azl-input", style: { flex: "1 1 200px" }, type: "search", placeholder: "搜索中文名、原名或说明", value: filter, onChange: (e) => setFilter(e.target.value) })
          ),
          h("div", { className: "azl-note" }, "手动保存的名字会锁定，自动命名不会覆盖。点「恢复自动」可以交回自动流程。"),
          h("div", { className: "azl-list" },
            shown.length === 0 ? h("div", { className: "azl-note", style: { padding: 12 } }, "没有条目") : shown.map((it) => h(LabelRow, { key: it.type + ":" + it.name, item: it, onChanged, onError }))
          )
        )
      );
    }

    function apply(ctx) {
      disposed = false;
      ensureStyle();
      ctx.effect(() => {
        let alive = true;
        const load = () => { refreshState().catch(() => {}); };
        load();
        const timer = setInterval(load, 20000);
        const onVisible = () => { if (document.visibilityState === "visible") load(); };
        window.addEventListener("focus", load);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
          alive = false;
          clearInterval(timer);
          window.removeEventListener("focus", load);
          document.removeEventListener("visibilitychange", onVisible);
        };
      }, "auto-zh-labels: state refresh");
      ctx.effect(() => {
        const observer = new MutationObserver(() => schedulePass());
        let started = false;
        const onReady = () => {
          if (started) return;
          const target = document.body || document.documentElement;
          if (!target) return;
          started = true;
          observer.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["title"] });
          schedulePass();
        };
        onReady();
        if (!started) {
          document.addEventListener("DOMContentLoaded", onReady);
          window.addEventListener("load", onReady);
        }
        return () => {
          observer.disconnect();
          document.removeEventListener("DOMContentLoaded", onReady);
          window.removeEventListener("load", onReady);
          disposed = true;
        };
      }, "auto-zh-labels: dom observer");
      try {
        ctx.slots.inject("settings.section", () => ctx.slots.register({
          name: "settings.section",
          id: "dsh-auto-zh-labels-settings",
          order: 53,
          label: () => "中文标签",
        }, function () { return h(LabelsSettings); }));
      } catch (e) { console.warn("[auto-zh-labels] settings slot failed", e); }
    }

    return { name: "auto-zh-labels", inject: ["slots"], apply };
  },
});
