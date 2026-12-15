import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { pathToFileURL } from "node:url";

const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "auto-zh-labels-test-"));
process.env.DSH_HOME = tempHome;
process.env.USERPROFILE = tempHome;
const pluginPath = "F:/漏洞/dsh-auto-zh-labels/index.js";
const mod = await import(pathToFileURL(pluginPath).href + "?t=" + Date.now());

const services = {};
let fakeSkills = null; // 由用例改写，模拟技能上下架或描述变化
const currentSkillsRef = () => (fakeSkills || currentSkills);
const routes = new Map();
const disposers = [];
const warnings = [];
const calls = [];

let currentSkills = [
  { name: "adversarial-review-loop", description: "Review a plan adversarially.", whenToUse: "when reviewing", invocation: { modelInvocable: true, userInvocable: true } },
  { name: "new-skill-test", description: "Does a brand new testing action.", invocation: { modelInvocable: true, userInvocable: true } },
  { name: "orphan-skill-test", description: "Will be uninstalled during the test.", invocation: { modelInvocable: true, userInvocable: true } },
  { name: "extra-skill-a", description: "Filler skill A.", invocation: { modelInvocable: true, userInvocable: true } },
  { name: "extra-skill-b", description: "Filler skill B.", invocation: { modelInvocable: true, userInvocable: true } },
  { name: "extra-skill-c", description: "Filler skill C.", invocation: { modelInvocable: true, userInvocable: true } },
];
const bundles = [
  { name: "dsh-auto-zh-labels", meta: { description: "self" } },
  { name: "new-plugin-test", meta: { title: "New Plugin", description: "A brand new testing plugin." } },
  { name: "@deepseek-ai/dsh-base", meta: { description: "builtin" } },
];
services.skills = { snapshot: async () => ({ complete: true, skills: currentSkillsRef() }) };
services.pluginManager = { listBundles: async () => bundles };
services.pluginPackages = {
  metaOf(specifier) {
    return { title: specifier === "new-plugin-test" ? "New Plugin" : specifier, description: "Original description" };
  },
};
services.agentDefaultModel = { currentSelection: () => ({ provider: "test-provider", model: "test-model" }) };
services.llm = {
  stream(params) {
    calls.push(params);
    const input = JSON.parse(params.messages[0].content[0].text);
    const items = input.map((it) => {
      if (it.key === "skill:new-skill-test") return { key: it.key, title: "新技能测试", oneLine: "测试新技能的功能" };
      if (it.key === "plugin:new-plugin-test") return { key: it.key, title: "新插件测试", oneLine: "测试新插件的功能" };
      return { key: it.key, title: "测试命名", oneLine: "测试" };
    });
    return (async function* () {
      yield { type: "text-delta", text: JSON.stringify({ items }) };
    })();
  },
};

const ctx = {
  get(name) { return services[name]; },
  inject(names, cb) { cb(ctx); },
  effect(fn, label) { const d = fn(); if (typeof d === "function") disposers.push(d); },
  logger() { return { warn: (m) => warnings.push(String(m)), info: (m) => warnings.push(String(m)) }; },
  webServer: { register(def) { routes.set(def.path, def.handler); return () => routes.delete(def.path); } },
};

mod.apply(ctx);

function request(routePath, options = {}) {
  const { method = "GET", body = "", headers = {}, token } = options;
  return new Promise((resolve, reject) => {
    const handler = routes.get(routePath);
    if (!handler) return reject(new Error("missing route " + routePath));
    const req = new EventEmitter();
    req.method = method;
    req.headers = Object.assign({ host: "127.0.0.1:3080" }, headers);
    if (token) req.headers["x-dsh-auto-zh-labels-token"] = token;
    req.resume = () => {};
    const res = {
      statusCode: 0, writableEnded: false, body: "",
      setHeader() {},
      end(v) { this.body = String(v == null ? "" : v); this.writableEnded = true; resolve({ status: this.statusCode, body: this.body, json: () => JSON.parse(this.body) }); },
    };
    try { handler(req, res); } catch (e) { reject(e); return; }
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
}

const fail = (msg) => { console.error("FAIL:", msg); process.exitCode = 1; };
const assert = (cond, msg) => { if (!cond) fail(msg); else console.log("ok:", msg); };

const r0 = await request("/api/dsh-auto-zh-labels/state");
assert(r0.status === 403, "state without token is rejected");
const tk = await request("/api/dsh-auto-zh-labels/token");
const token = tk.json().token;
assert(typeof token === "string" && token.length > 20, "token issued");
const r1 = await request("/api/dsh-auto-zh-labels/state", { token });
assert(r1.status === 200 && r1.json().ok, "state reads");
const st1 = r1.json();
assert(st1.labels.skills["adversarial-review-loop"] && st1.labels.skills["adversarial-review-loop"].title === "反方挑错复盘", "seed skill label present");
assert(!st1.labels.skills["new-skill-test"], "new skill starts unlabeled");

const r2 = await request("/api/dsh-auto-zh-labels/scan", { method: "POST", body: "{}", token, headers: { "content-type": "application/json" } });
const st2 = r2.json();
console.log("scan response:", JSON.stringify(st2).slice(0, 400));
assert(r2.status === 200 && st2.ok === true, "manual scan succeeds");
assert(st2.added === 6, `all six unlabeled items got named (got ${st2.added})`);
assert(st2.labels.skills["new-skill-test"]?.title === "新技能测试", "new skill named");
assert(st2.labels.plugins["new-plugin-test"]?.title === "新插件测试", "new plugin named");
assert(calls.length === 2 && calls[0].provider === "test-provider" && calls[0].model === "test-model", "uses default model selection");
assert(calls[0].system.includes("中文短名"), "prompt asks for Chinese names");
assert(calls[1].system.includes("hover summaries"), "second call asks for hover summaries");
assert(st2.summaryAdded === 1 && st2.labels.skills["adversarial-review-loop"].oneLine === "测试", "seed skill got Chinese hover summary");

const meta = services.pluginPackages.metaOf("new-plugin-test");
assert(meta.title && meta.title.zh === "新插件测试", "plugin metaOf wrapper supplies zh title");
const listed = await services.pluginManager.listBundles();
assert(listed.find((b) => b.name === "new-plugin-test").meta.title.zh === "新插件测试", "bundle list wrapper supplies zh title");

const r3 = await request("/api/dsh-auto-zh-labels/set", { method: "POST", body: JSON.stringify({ type: "skill", name: "new-skill-test", title: "我改的测试名", oneLine: "手动说明" }), token, headers: { "content-type": "application/json" } });
assert(r3.status === 200 && r3.json().labels.skills["new-skill-test"].title === "我改的测试名", "manual edit saves");
const r4 = await request("/api/dsh-auto-zh-labels/scan", { method: "POST", body: "{}", token, headers: { "content-type": "application/json" } });
assert(r4.json().added === 0, "manual label is locked out of auto rename");
const r5 = await request("/api/dsh-auto-zh-labels/config", { method: "POST", body: JSON.stringify({ auto: false, intervalMinutes: 30, maxPerScan: 5 }), token, headers: { "content-type": "application/json" } });
assert(r5.status === 200 && r5.json().config.auto === false && r5.json().config.maxPerScan === 5, "config saves");

const stored = JSON.parse(fs.readFileSync(path.join(tempHome, "auto-zh-labels", "labels.json"), "utf8"));
assert(stored.skills["new-skill-test"].source === "manual", "manual source persisted");
assert(stored.skills["adversarial-review-loop"]?.oneLine === "测试", "seed summary is persisted");
const cross = await request("/api/dsh-auto-zh-labels/state", { token, headers: { origin: "http://evil.example" } });
assert(cross.status === 403, "cross-origin rejected");

// ---- 优化1：描述变化后应重新命名与重写说明 ----
fakeSkills = currentSkills.map((sk) =>
  sk.name === "adversarial-review-loop"
    ? { ...sk, description: "Completely different now: it renders charts and dashboards." }
    : sk
);
const r6 = await request("/api/dsh-auto-zh-labels/scan", { method: "POST", body: "{}", token, headers: { "content-type": "application/json" } });
const st6 = r6.json();
console.log("stale scan:", JSON.stringify({ refreshed: st6.refreshed, added: st6.added, error: st6.error }));
assert(st6.ok === true, "scan after description change succeeds");
assert((st6.refreshed || 0) >= 1, "changed description triggers a refresh");

// ---- 优化3：条目消失后连续多轮应被清理 ----
fakeSkills = currentSkills.filter((sk) => sk.name !== "orphan-skill-test");
let totalDrop = 0;
for (let round = 0; round < 4; round += 1) {
  const rr = await request("/api/dsh-auto-zh-labels/scan", { method: "POST", body: "{}", token, headers: { "content-type": "application/json" } });
  totalDrop += rr.json().dropped || 0;
}
fakeSkills = currentSkills;
const st7 = (await request("/api/dsh-auto-zh-labels/state", { token })).json();
assert(totalDrop >= 1, "orphan entry is dropped after repeated misses");
assert(!st7.labels.skills["orphan-skill-test"], "dropped orphan leaves the label list");
assert(st7.labels.skills["adversarial-review-loop"] !== undefined, "surviving skills keep their labels");

// ---- 优化2：写盘失败必须上报 ----
const storePath = path.join(tempHome, "auto-zh-labels", "labels.json");
const storeBackup = fs.readFileSync(storePath, "utf8");
fs.rmSync(storePath, { force: true });
fs.mkdirSync(storePath, { recursive: true }); // 用目录占位，令写入失败
const r8 = await request("/api/dsh-auto-zh-labels/set", {
  method: "POST",
  body: JSON.stringify({ type: "skill", name: "write-fail-test", title: "写盘失败测试", oneLine: "应报错" }),
  token,
  headers: { "content-type": "application/json" },
});
console.log("write-fail response:", r8.status, r8.body.slice(0, 160));
assert(r8.status >= 400 || r8.json().ok === false, "failed store write is reported instead of silently succeeding");
fs.rmSync(storePath, { recursive: true, force: true });
fs.writeFileSync(storePath, storeBackup, "utf8");

const writeFailure = (await request("/api/dsh-auto-zh-labels/state", { token })).json();

for (const d of disposers) { try { d(); } catch {} }
fs.rmSync(tempHome, { recursive: true, force: true });
if (warnings.length) console.log("warnings:", warnings);
console.log(process.exitCode ? "SELFTEST FAILED" : "SELFTEST PASSED");
