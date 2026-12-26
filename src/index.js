// Solleam Note — Minimalist End-to-End Encrypted Burn-After-Reading Note
// Runs on Cloudflare Workers + KV (`PB`) + Cloudflare Turnstile (server-side verified)

const MAX_BYTES = 1024 * 1024; // 1 MB hard limit
const MAX_TTL = 30 * 24 * 3600; // 30 days max
const MIN_TTL = 60; // 1 minute min
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";

function genId(len = 8) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function verifyTurnstile(request, env, token) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: true };
  if (!token) return { ok: false, error: "Human verification required (Turnstile token missing)" };
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) body.set("remoteip", ip);
  const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
  });
  const res = await resp.json();
  return res.success ? { ok: true } : { ok: false, error: "Turnstile verification failed. Please retry." };
}

function renderAppHtml(siteKey, noteId) {
  const safeSiteKey = JSON.stringify(siteKey || "");
  const safeNoteId = JSON.stringify(noteId || "");
  const isReadView = Boolean(noteId);
  const robotsMeta = isReadView ? "noindex, nofollow" : "index, follow";
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Note · Solleam — 端到端加密阅后即焚笔记 | E2EE Burn-After-Reading Notes</title>
  <meta name="description" content="浏览器端 AES-256-GCM 端到端加密阅后即焚笔记，密钥仅留在链接 # 之后，服务端不可见，支持两步防误烧与 Turnstile 防护。Free zero-knowledge encrypted burn notes on Cloudflare Edge." />
  <meta name="keywords" content="阅后即焚, 加密笔记, 端到端加密, AES-256-GCM, 临时文本分享, burn after reading, encrypted notes, privnote alternative, zero knowledge pastebin" />
  <meta name="robots" content="${robotsMeta}" />
  <link rel="canonical" href="https://note.solleam.com/" />
  <link rel="alternate" hreflang="zh-CN" href="https://note.solleam.com/" />
  <link rel="alternate" hreflang="en" href="https://note.solleam.com/" />
  <link rel="alternate" hreflang="x-default" href="https://note.solleam.com/" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Solleam Note" />
  <meta property="og:title" content="阅后即焚加密笔记 | Encrypted Burn Notes — Solleam" />
  <meta property="og:description" content="Client-side AES-256-GCM encryption with zero-knowledge #fragment keys, burn-after-reading confirmation, max 1 MB / 30 days." />
  <meta property="og:url" content="https://note.solleam.com/" />
  <meta property="og:image" content="https://solleam.com/og/note-og.png" />
  <meta property="og:locale" content="zh_CN" />
  <meta property="og:locale:alternate" content="en_US" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="阅后即焚加密笔记 | Encrypted Burn Notes" />
  <meta name="twitter:description" content="Zero-knowledge AES-256-GCM burn-after-reading notes on Cloudflare Edge." />
  <meta name="twitter:image" content="https://solleam.com/og/note-og.png" />
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebApplication","name":"Solleam Note — 阅后即焚加密笔记","url":"https://note.solleam.com/","description":"Zero-knowledge client-side AES-256-GCM encrypted burn-after-reading notes running on Cloudflare Workers and KV.","inLanguage":["zh-CN","en"],"isAccessibleForFree":true,"applicationCategory":"SecurityApplication","operatingSystem":"Web Browser","author":{"@type":"Person","name":"Solleam","url":"https://solleam.com"}},{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"服务器能看到我的笔记内容吗？","acceptedAnswer":{"@type":"Answer","text":"不能。默认开启浏览器端 AES-256-GCM 加密，密钥只保存在分享链接 # 之后，不会发送给服务器。"}},{"@type":"Question","name":"Can link preview bots accidentally burn my note?","acceptedAnswer":{"@type":"Answer","text":"No. Solleam Note uses a two-step confirmation button before reading and deleting a burn-after-reading note."}}]}]}</script>
  <meta name="color-scheme" content="light dark" />
  ${siteKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>' : ""}
  <style>
    :root {
      --bg: #fdfdfd; --surface: #ffffff; --surface-2: #f4f5f7;
      --fg: #1f2328; --muted: #656d76; --border: #e5e7eb;
      --accent: #006cac; --accent-fg: #ffffff; --accent-soft: rgba(0,108,172,.10);
      --ok: #16a34a; --ok-soft: rgba(22,163,74,.12);
      --danger: #dc2626; --danger-soft: rgba(220,38,38,.12);
    }
    [data-theme="dark"] {
      --bg: #161b26; --surface: #1e2536; --surface-2: #252e44;
      --fg: #eaedf3; --muted: #9aa5b8; --border: #2e3852;
      --accent: #ff7b1c; --accent-fg: #ffffff; --accent-soft: rgba(255,123,28,.14);
      --ok: #22c55e; --ok-soft: rgba(34,197,94,.16);
      --danger: #f87171; --danger-soft: rgba(248,113,113,.16);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--bg); color: var(--fg); line-height: 1.6; min-height: 100vh;
      display: flex; flex-direction: column;
    }
    .wrap { width: 100%; max-width: 780px; margin: 0 auto; padding: 20px 16px 48px; flex: 1; }
    header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid var(--border);
    }
    .hdr-left, .hdr-right { display: flex; align-items: center; gap: 8px; }
    .back {
      display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500;
      color: var(--muted); text-decoration: none; padding: 6px 12px; border-radius: 999px;
      border: 1px solid var(--border);
    }
    .back:hover { color: var(--accent); border-color: var(--accent); }
    .brand { font-size: 15px; font-weight: 600; text-decoration: none; color: var(--fg); }
    .pill-btn {
      border: 1px solid var(--border); background: var(--surface); color: var(--fg);
      border-radius: 999px; padding: 5px 11px; font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .pill-btn:hover { border-color: var(--accent); color: var(--accent); }
    h1 { font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
    .sub { color: var(--muted); font-size: 14px; margin: 4px 0 20px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
    textarea {
      width: 100%; min-height: 240px; padding: 14px; border-radius: 12px;
      border: 1px solid var(--border); background: var(--bg); color: var(--fg);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 14px; line-height: 1.6; resize: vertical; outline: none;
    }
    textarea:focus { border-color: var(--accent); }
    .opts {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 12px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border);
    }
    .opt-group { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; font-size: 13px; }
    label.chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; }
    select {
      padding: 6px 10px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg); color: var(--fg); font-size: 13px;
    }
    .ts-wrap { margin-top: 16px; display: flex; justify-content: center; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
    .btn {
      border: none; background: var(--accent); color: var(--accent-fg); font-weight: 600;
      font-size: 14px; padding: 10px 20px; border-radius: 10px; cursor: pointer; text-decoration: none;
      display: inline-flex; align-items: center; gap: 6px;
    }
    .btn.secondary { background: var(--surface-2); color: var(--fg); border: 1px solid var(--border); }
    .btn.danger { background: var(--danger); color: #fff; }
    .btn:disabled { opacity: .45; cursor: not-allowed; }
    .alert {
      margin-top: 14px; padding: 12px 14px; border-radius: 10px; font-size: 13px; display: none;
    }
    .alert.show { display: block; }
    .alert.err { background: var(--danger-soft); color: var(--danger); }
    .alert.ok { background: var(--ok-soft); color: var(--ok); }
    .share-box { display: none; }
    .share-box.show { display: block; }
    .url-row { display: flex; gap: 8px; margin-top: 12px; }
    .url-row input {
      flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--bg); color: var(--fg); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px;
    }
    .note-content {
      white-space: pre-wrap; word-break: break-word; padding: 16px; border-radius: 12px;
      background: var(--bg); border: 1px solid var(--border);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 14px; line-height: 1.65; max-height: 60vh; overflow: auto;
    }
    .meta-badges { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
    .badge {
      font-size: 12px; padding: 3px 10px; border-radius: 999px; font-weight: 600;
      background: var(--accent-soft); color: var(--accent);
    }
    .badge.burn { background: var(--danger-soft); color: var(--danger); }
    .center-box { text-align: center; padding: 28px 16px; }
    .center-box p { color: var(--muted); font-size: 14px; margin: 8px 0 20px; }
    .hidden { display: none; }
    footer { text-align: center; font-size: 12px; color: var(--muted); padding: 16px; }
    footer a { color: var(--accent); text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="hdr-left">
        <a class="back" href="https://solleam.com/tools">← Solleam</a>
        <a class="brand" href="/">note.solleam.com</a>
      </div>
      <div class="hdr-right">
        <button class="pill-btn" id="lang-btn" type="button">EN</button>
        <button class="pill-btn" id="theme-btn" type="button">◐</button>
      </div>
    </header>

    <!-- CREATE VIEW -->
    <div id="create-view" class="hidden">
      <h1 data-i18n="h1">阅后即焚加密笔记</h1>
      <p class="sub" data-i18n="sub">浏览器端 AES-256-GCM 端到端加密，密钥仅保存在分享链接 # 之后，服务端不可见。</p>

      <div class="card" id="editor-card">
        <textarea id="note-input" placeholder="Paste sensitive text, API keys, passwords, or snippets..."></textarea>
        <div class="opts">
          <div class="opt-group">
            <label class="chk"><input type="checkbox" id="opt-burn" checked /> <span data-i18n="burn">阅后即焚（读一次即销毁）</span></label>
            <label class="chk"><input type="checkbox" id="opt-enc" checked /> <span data-i18n="encrypt">端到端加密 (AES-GCM)</span></label>
          </div>
          <div class="opt-group">
            <span data-i18n="expire">有效期</span>
            <select id="opt-ttl">
              <option value="600" data-i18n="t10m">10 分钟</option>
              <option value="3600" data-i18n="t1h">1 小时</option>
              <option value="86400" selected data-i18n="t1d">1 天</option>
              <option value="604800" data-i18n="t7d">7 天</option>
              <option value="2592000" data-i18n="t30d">30 天</option>
            </select>
          </div>
        </div>
        <div class="ts-wrap" id="ts-wrap"></div>
        <div class="alert err" id="err-box"></div>
        <div class="actions">
          <button class="btn" id="submit-btn" type="button" data-i18n="create">生成安全链接</button>
        </div>
      </div>

      <div class="card share-box" id="share-card">
        <h2 style="font-size:18px;margin-bottom:6px;" data-i18n="createdTitle">安全链接已生成</h2>
        <p style="font-size:13px;color:var(--muted);" id="share-hint"></p>
        <div class="url-row">
          <input id="share-url" type="text" readonly />
          <button class="btn" id="copy-url-btn" type="button" data-i18n="copyLink">复制链接</button>
        </div>
        <div class="actions">
          <button class="btn secondary" id="new-note-btn" type="button" data-i18n="createAnother">再写一条</button>
        </div>
      </div>
    </div>

    <!-- READ VIEW -->
    <div id="read-view" class="hidden">
      <div class="card" id="reveal-card">
        <div class="center-box">
          <h2 style="font-size:20px;" data-i18n="readyTitle">你收到一条加密笔记</h2>
          <p id="reveal-desc" data-i18n="readyDesc">点击下方按钮读取内容。如开启了阅后即焚，读取后将立即从服务器永久删除。</p>
          <button class="btn" id="reveal-btn" type="button" data-i18n="revealBtn">查看笔记内容</button>
          <div class="alert err" id="read-err"></div>
        </div>
      </div>

      <div class="card hidden" id="content-card">
        <div class="meta-badges" id="read-badges"></div>
        <div class="note-content" id="note-output"></div>
        <div class="actions">
          <button class="btn" id="copy-content-btn" type="button" data-i18n="copyText">复制内容</button>
          <a class="btn secondary" href="/" data-i18n="createMine">新建一条笔记</a>
        </div>
      </div>
    </div>
  </div>
  <footer>
    Powered by <a href="https://solleam.com">Solleam</a> · Max 1 MB · Max 30 Days
    <p style="max-width:740px;margin:8px auto 0;font-size:12px;line-height:1.6;">Solleam Note 提供免费零知识端到端加密阅后即焚笔记服务，密钥仅留在 URL # 片段中，配合两步确认防误烧与 Cloudflare Turnstile 防护。Zero-knowledge AES-256-GCM burn-after-reading notes.</p>
  </footer>

  <script>
    const SITE_KEY = ${safeSiteKey};
    const NOTE_ID = ${safeNoteId};
    const I18N = {
      zh: {
        h1: "阅后即焚加密笔记", sub: "浏览器端 AES-256-GCM 端到端加密，密钥仅保存在分享链接 # 之后，服务端不可见。",
        burn: "阅后即焚（读一次即销毁）", encrypt: "端到端加密 (AES-GCM)", expire: "有效期",
        t10m: "10 分钟", t1h: "1 小时", t1d: "1 天", t7d: "7 天", t30d: "30 天",
        create: "生成安全链接", creating: "加密上传中...", createdTitle: "安全链接已生成",
        copyLink: "复制链接", copied: "已复制", createAnother: "再写一条",
        hintBurn: "此链接已开启阅后即焚：首次点击查看后即从服务器永久销毁，请妥善发送给接收人。",
        hintNormal: "此链接将在设定的有效期后自动销毁，请妥善保存完整链接（含 # 后密钥）。",
        readyTitle: "你收到一条临时笔记", readyDesc: "点击下方按钮读取内容。如果发送者开启了阅后即焚，读取后将立即永久销毁。",
        revealBtn: "查看笔记内容", loading: "读取解密中...", copyText: "复制内容", createMine: "新建一条笔记",
        burnedTag: "🔥 已从服务器永久销毁", e2eTag: "🔒 端到端加密", plainTag: "明文传输",
        emptyErr: "请输入笔记内容", notFound: "笔记不存在、已过期或已被阅后即焚销毁。",
        decryptErr: "解密失败：链接缺少 # 后的密钥或密钥不正确。"
      },
      en: {
        h1: "Encrypted Burn Notes", sub: "Client-side AES-256-GCM encryption — keys stay in the URL #fragment and never reach the server.",
        burn: "Burn after reading", encrypt: "End-to-end encrypt (AES-GCM)", expire: "Expires in",
        t10m: "10 min", t1h: "1 hour", t1d: "1 day", t7d: "7 days", t30d: "30 days",
        create: "Create Secure Link", creating: "Encrypting...", createdTitle: "Secure Link Ready",
        copyLink: "Copy Link", copied: "Copied", createAnother: "Create Another",
        hintBurn: "Burn-after-reading is ON: the note will be permanently deleted right after it is opened once.",
        hintNormal: "This note will auto-expire after the selected duration. Keep the full URL including the #key.",
        readyTitle: "You received a private note", readyDesc: "Click below to open. If burn-after-reading is enabled, it will be permanently deleted immediately.",
        revealBtn: "Reveal Note", loading: "Decrypting...", copyText: "Copy Text", createMine: "New Note",
        burnedTag: "🔥 Permanently burned from server", e2eTag: "🔒 End-to-End Encrypted", plainTag: "Plaintext",
        emptyErr: "Please enter note content", notFound: "Note not found, expired, or already burned.",
        decryptErr: "Decryption failed: missing or invalid #key in URL."
      }
    };
    let lang = localStorage.getItem("solleam-lang") || (navigator.language.startsWith("zh") ? "zh" : "en");
    let theme = localStorage.getItem("solleam-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const $ = id => document.getElementById(id);

    const applyTheme = () => { document.documentElement.dataset.theme = theme; $("theme-btn").textContent = theme === "dark" ? "☀" : "☾"; };
    const applyLang = () => {
      $("lang-btn").textContent = lang === "zh" ? "EN" : "中";
      document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = I18N[lang][el.dataset.i18n]; });
    };
    $("theme-btn").onclick = () => { theme = theme === "dark" ? "light" : "dark"; localStorage.setItem("solleam-theme", theme); applyTheme(); };
    $("lang-btn").onclick = () => { lang = lang === "zh" ? "en" : "zh"; localStorage.setItem("solleam-lang", lang); applyLang(); };

    // Base64URL helpers (loop avoids spread stack limit on large notes)
    const toB64u = bytes => {
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
    };
    const fromB64u = str => {
      const pad = "=".repeat((4 - (str.length % 4)) % 4);
      const bin = atob((str + pad).replaceAll("-","+").replaceAll("_","/"));
      return Uint8Array.from(bin, c => c.charCodeAt(0));
    };

    async function encryptText(plain) {
      const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
      const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
      return { payload: toB64u(iv) + "." + toB64u(ct), keyStr: toB64u(rawKey) };
    }

    async function decryptText(payload, keyStr) {
      const [ivStr, ctStr] = payload.split(".");
      const key = await crypto.subtle.importKey("raw", fromB64u(keyStr), { name: "AES-GCM" }, false, ["decrypt"]);
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64u(ivStr) }, key, fromB64u(ctStr));
      return new TextDecoder().decode(pt);
    }

    if (!NOTE_ID) {
      $("create-view").classList.remove("hidden");
      let tsToken = "";
      let tsWidgetId = null;
      if (SITE_KEY) {
        $("submit-btn").disabled = true;
        const mountTs = () => {
          if (!window.turnstile) { setTimeout(mountTs, 200); return; }
          tsWidgetId = window.turnstile.render($("ts-wrap"), {
            sitekey: SITE_KEY,
            theme: "auto",
            callback: t => { tsToken = t; $("submit-btn").disabled = false; },
            "expired-callback": () => { tsToken = ""; $("submit-btn").disabled = true; },
            "error-callback": () => { tsToken = ""; $("submit-btn").disabled = true; }
          });
        };
        mountTs();
      }

      $("submit-btn").onclick = async () => {
        const err = $("err-box"); err.classList.remove("show");
        const raw = $("note-input").value;
        if (!raw.trim()) { err.textContent = I18N[lang].emptyErr; err.classList.add("show"); return; }
        const burn = $("opt-burn").checked;
        const enc = $("opt-enc").checked;
        const ttl = Number($("opt-ttl").value) || 86400;

        $("submit-btn").disabled = true;
        $("submit-btn").textContent = I18N[lang].creating;
        try {
          let content = raw, hash = "";
          if (enc) {
            const e = await encryptText(raw);
            content = e.payload;
            hash = "#" + e.keyStr;
          }
          const resp = await fetch("/api/notes", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              ...(tsToken ? { "X-Turnstile-Token": tsToken } : {})
            },
            body: JSON.stringify({ content, burn, encrypted: enc, ttl })
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || ("HTTP " + resp.status));
          const fullUrl = location.origin + "/n/" + data.id + hash;
          $("share-url").value = fullUrl;
          $("share-hint").textContent = burn ? I18N[lang].hintBurn : I18N[lang].hintNormal;
          $("editor-card").classList.add("hidden");
          $("share-card").classList.add("show");
        } catch (e) {
          err.textContent = e.message;
          err.classList.add("show");
        } finally {
          $("submit-btn").textContent = I18N[lang].create;
          if (SITE_KEY && tsWidgetId !== null && window.turnstile) {
            tsToken = ""; window.turnstile.reset(tsWidgetId);
            $("submit-btn").disabled = true;
          } else {
            $("submit-btn").disabled = false;
          }
        }
      };

      $("copy-url-btn").onclick = async () => {
        await navigator.clipboard.writeText($("share-url").value);
        $("copy-url-btn").textContent = I18N[lang].copied;
        setTimeout(() => $("copy-url-btn").textContent = I18N[lang].copyLink, 1500);
      };
      $("new-note-btn").onclick = () => {
        $("note-input").value = "";
        $("share-card").classList.remove("show");
        $("editor-card").classList.remove("hidden");
      };
    } else {
      $("read-view").classList.remove("hidden");
      $("reveal-btn").onclick = async () => {
        const err = $("read-err"); err.classList.remove("show");
        $("reveal-btn").disabled = true;
        $("reveal-btn").textContent = I18N[lang].loading;
        try {
          const resp = await fetch("/api/notes/" + encodeURIComponent(NOTE_ID));
          const data = await resp.json();
          if (!resp.ok) throw new Error(I18N[lang].notFound);
          let text = data.content;
          if (data.encrypted) {
            const keyStr = location.hash.replace(/^#/, "");
            if (!keyStr) throw new Error(I18N[lang].decryptErr);
            try { text = await decryptText(data.content, keyStr); }
            catch { throw new Error(I18N[lang].decryptErr); }
          }
          const badges = [];
          if (data.burned) badges.push('<span class="badge burn">' + I18N[lang].burnedTag + '</span>');
          badges.push('<span class="badge">' + (data.encrypted ? I18N[lang].e2eTag : I18N[lang].plainTag) + '</span>');
          $("read-badges").innerHTML = badges.join("");
          $("note-output").textContent = text;
          $("reveal-card").classList.add("hidden");
          $("content-card").classList.remove("hidden");
        } catch (e) {
          err.textContent = e.message;
          err.classList.add("show");
          $("reveal-btn").disabled = false;
          $("reveal-btn").textContent = I18N[lang].revealBtn;
        }
      };
      $("copy-content-btn").onclick = async () => {
        await navigator.clipboard.writeText($("note-output").textContent || "");
        $("copy-content-btn").textContent = I18N[lang].copied;
        setTimeout(() => $("copy-content-btn").textContent = I18N[lang].copyText, 1500);
      };
    }

    applyTheme(); applyLang();
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // SEO & GEO endpoints
    if (url.pathname === "/robots.txt") {
      return new Response(
        "User-agent: *\nAllow: /\nDisallow: /n/\nDisallow: /api/\n\nUser-agent: OAI-SearchBot\nAllow: /\nDisallow: /n/\n\nUser-agent: GPTBot\nAllow: /\nDisallow: /n/\n\nUser-agent: ClaudeBot\nAllow: /\nDisallow: /n/\n\nUser-agent: PerplexityBot\nAllow: /\nDisallow: /n/\n\nSitemap: https://note.solleam.com/sitemap.xml\n",
        { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }
      );
    }
    if (url.pathname === "/sitemap.xml") {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://note.solleam.com/</loc><lastmod>2026-12-26</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
        { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } }
      );
    }
    if (url.pathname === "/llms.txt") {
      return new Response(
        `# Solleam Note (note.solleam.com)\n\n> Zero-knowledge AES-256-GCM end-to-end encrypted burn-after-reading notes on Cloudflare Workers + KV. 浏览器端 AES-256-GCM 端到端加密阅后即焚笔记。\n\n## Key Facts / 核心特性\n- Encryption: Client-side Web Crypto AES-256-GCM; key lives only in URL #fragment and never reaches the server.\n- Burn protection: Two-step click-to-reveal prevents chat link-preview bots from prematurely burning notes.\n- Limits: Max 1 MB per note, TTL from 10 min up to 30 days.\n- Abuse protection: Cloudflare Turnstile verification + WAF rate limiting.\n- Privacy: Shared note URLs (/n/:id) send noindex, nofollow and are disallowed in robots.txt.\n- Parent site: https://solleam.com/tools/\n`,
        { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }
      );
    }

    // POST /api/notes — create note (Turnstile protected)
    if (url.pathname === "/api/notes" && request.method === "POST") {
      const token = request.headers.get("X-Turnstile-Token")?.trim();
      const ts = await verifyTurnstile(request, env, token);
      if (!ts.ok) return json({ error: ts.error }, 403);

      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_BYTES) {
        return json({ error: "Payload too large (max 1 MB)" }, 413);
      }

      let body;
      try { body = JSON.parse(rawBody); }
      catch { return json({ error: "Invalid JSON" }, 400); }

      const content = typeof body.content === "string" ? body.content : "";
      if (!content) return json({ error: "Empty note" }, 400);

      const ttl = Math.max(MIN_TTL, Math.min(MAX_TTL, Math.round(Number(body.ttl) || 86400)));
      const burn = body.burn !== false;
      const encrypted = Boolean(body.encrypted);
      const id = genId(8);

      await env.PB.put(
        `note:${id}`,
        JSON.stringify({ content, burn, encrypted, createdAt: Date.now() }),
        { expirationTtl: ttl }
      );
      return json({ id, burn, encrypted, ttl }, 201);
    }

    // GET /api/notes/:id — fetch (and burn if enabled)
    if (url.pathname.startsWith("/api/notes/") && request.method === "GET") {
      const id = url.pathname.slice("/api/notes/".length).replace(/[^a-zA-Z0-9_-]/g, "");
      if (!id) return json({ error: "Invalid ID" }, 400);
      const key = `note:${id}`;
      const record = await env.PB.get(key, "json");
      if (!record) return json({ error: "Not found" }, 404);
      if (record.burn) {
        await env.PB.delete(key);
      }
      return json({ content: record.content, encrypted: record.encrypted, burned: Boolean(record.burn) });
    }

    // Reject unverified direct POST to root (compatibility with bot checks)
    if (request.method === "POST" || request.method === "PUT") {
      const token = request.headers.get("X-Turnstile-Token")?.trim();
      const ts = await verifyTurnstile(request, env, token);
      if (!ts.ok) return new Response(`Error 403: ${ts.error}`, { status: 403 });
      return new Response("Use POST /api/notes", { status: 400 });
    }

    // HTML views: / or /n/:id
    const noteMatch = url.pathname.match(/^\/n\/([a-zA-Z0-9_-]+)$/);
    const noteId = noteMatch ? noteMatch[1] : "";
    return new Response(renderAppHtml(env.TURNSTILE_SITE_KEY || "", noteId), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  },
};
