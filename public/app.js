const themeBtn = document.getElementById("themeToggle");
const rootEl = document.documentElement;

function applyTheme(theme) {
  rootEl.setAttribute("data-theme", theme);
  localStorage.setItem("g402_theme", theme);
  themeBtn.textContent = theme === "obsidian" ? "Theme: Obsidian Copper" : "Theme: Alabaster";
}

applyTheme(localStorage.getItem("g402_theme") || "alabaster");
themeBtn.addEventListener("click", () => {
  const next = rootEl.getAttribute("data-theme") === "obsidian" ? "alabaster" : "obsidian";
  applyTheme(next);
});

function setBadge(el, kind, label) {
  el.className = `status-badge ${kind}`;
  el.textContent = label;
}

function renderKv(dl, rows) {
  dl.innerHTML = "";
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = String(v);
    dl.append(dt, dd);
  }
}

async function loadStatus() {
  const gBadge = document.getElementById("g402Badge");
  const tkBadge = document.getElementById("tkBadge");
  setBadge(gBadge, "warn", "Probing");
  setBadge(tkBadge, "warn", "Probing");

  const res = await fetch("/api/status");
  const data = await res.json();

  const g = data.genesis402;
  if (g.ok) {
    setBadge(gBadge, "ok", "HTTP 402 Live");
    renderKv(document.getElementById("g402Metrics"), [
      ["Origin", g.origin],
      ["Endpoint", `${g.endpoint} (${g.quote.usdFormatted})`],
      ["Atomic Quote", `${g.quote.atomic} micro-USDC (${g.quote.networkLabel})`],
      ["PayTo", g.quote.payTo],
      ["Manifest Services", g.manifestOk ? `${g.serviceCount} listed` : "Unavailable"],
      ["Latency", `${g.latencyMs} ms`],
      ["Paid", "false (unpaid probe)"],
    ]);
  } else {
    setBadge(gBadge, "err", "Error");
    renderKv(document.getElementById("g402Metrics"), [["Error", g.error || "Probe failed"]]);
  }

  const tk = data.tokenKiosk;
  if (tk.ok) {
    setBadge(tkBadge, "ok", "HTTP 402 Live");
    renderKv(document.getElementById("tkMetrics"), [
      ["Origin", tk.origin],
      ["Health", tk.healthStatus],
      ["Model Catalog", `${tk.modelCount} models / ${tk.pricingCount} pricings`],
      ["402 Lanes", tk.lanes.map((l) => `${l.networkLabel} ${l.assetSymbol} (${l.transferMethod})`).join(" | ")],
      ["PayTo", tk.quote.payTo],
      ["Latency", `${tk.latencyMs} ms`],
      ["Paid", "false (unpaid probe)"],
    ]);
  } else {
    setBadge(tkBadge, "err", "Error");
    renderKv(document.getElementById("tkMetrics"), [["Error", tk.error || "Probe failed"]]);
  }
}

document.getElementById("refreshStatusBtn").addEventListener("click", () => {
  loadStatus().catch((err) => console.error(err));
});

document.getElementById("quoteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const out = document.getElementById("quoteOutput");
  out.textContent = "Probing Token Kiosk /v1/topup and Genesis402 /check/address (unpaid)...";
  const amountUsd = document.getElementById("amountUsdInput").value.trim();
  const res = await fetch("/api/quote/topup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ amountUsd }),
  });
  const data = await res.json();
  if (!data.ok) {
    out.textContent = `Error: ${data.error || "Handshake failed"}`;
    return;
  }
  const tk = data.tokenKiosk;
  const g = data.genesis402PayeeCheck;
  const summary = {
    paid: data.paid,
    requestedUsd: data.requestedUsdFormatted,
    requestedMicroUsdc: data.requestedMicroUsdc,
    totalHandshakeLatencyMs: data.totalHandshakeLatencyMs,
    tokenKioskQuote: {
      httpStatus: tk.httpStatus,
      latencyMs: tk.latencyMs,
      payTo: tk.primaryQuote.payTo,
      lanes: tk.lanes.map((l) => ({
        network: l.network,
        assetSymbol: l.assetSymbol,
        transferMethod: l.transferMethod,
        atomic: l.atomic,
      })),
    },
    genesis402PayeeCheck: g.ok
      ? {
          httpStatus: g.httpStatus,
          latencyMs: g.latencyMs,
          checkedAddress: tk.primaryQuote.payTo,
          checkPrice: g.quote.usdFormatted,
          checkPayTo: g.quote.payTo,
        }
      : { error: g.error },
  };
  out.innerHTML = `<strong>Unpaid Handshake Verified (paid: false)</strong><pre class="code-block">${escapeHtml(JSON.stringify(summary, null, 2))}</pre>`;
});

async function loadBalance(wallet) {
  const out = document.getElementById("balanceOutput");
  out.textContent = "Querying public balance endpoint...";
  const res = await fetch(`/api/balance?wallet=${encodeURIComponent(wallet)}`);
  const data = await res.json();
  if (!data.ok) {
    out.textContent = `Error: ${data.error || "Failed to fetch balance"}`;
    return;
  }
  out.innerHTML = `<strong>${escapeHtml(data.wallet)}</strong> — Available: <code>${escapeHtml(data.availableUsdFormatted)}</code> (<code>${escapeHtml(data.availableMicroUsdc)}</code> micro-USDC, ${data.latencyMs} ms)`;
}

document.getElementById("balanceForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const wallet = document.getElementById("walletInput").value.trim();
  loadBalance(wallet).catch((err) => console.error(err));
});

async function loadBenchmarks() {
  const res = await fetch("/api/benchmarks");
  const data = await res.json();
  document.getElementById("benchMeta").textContent =
    `${data.source_note} (${data.suite.models_tested} models x ${data.suite.prompts_per_model} prompts = ${data.suite.total_calls} calls; total spend ~$${data.suite.total_spend_usd_approx}).`;
  const tbody = document.querySelector("#benchTable tbody");
  tbody.innerHTML = "";
  for (const row of data.results) {
    const tr = document.createElement("tr");
    const badgeClass = row.status === "passed" ? "ok" : row.status === "rate_limited" ? "warn" : "err";
    tr.innerHTML = `
      <td><code>${escapeHtml(row.model)}</code></td>
      <td>${escapeHtml(row.score)}</td>
      <td>${row.median_latency_s !== null ? `${row.median_latency_s} s` : "-"}</td>
      <td><span class="status-badge ${badgeClass}">${escapeHtml(row.status)}</span></td>
      <td>${escapeHtml(row.notes)}</td>
    `;
    tbody.appendChild(tr);
  }
}

document.getElementById("scaffoldForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const out = document.getElementById("scaffoldOutput");
  const payload = {
    slug: document.getElementById("slugInput").value.trim(),
    displayName: document.getElementById("displayInput").value.trim(),
    origin: document.getElementById("originInput").value.trim(),
  };
  const res = await fetch("/api/scaffold/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) {
    out.textContent = `Error: ${data.error}`;
    return;
  }
  const fileList = data.files.map((f) => f.path).join(", ");
  out.innerHTML = `
    <div><strong>1-Click CLI Command:</strong></div>
    <pre class="code-block">${escapeHtml(data.cliCommand)}</pre>
    <div style="margin-top:0.65rem"><strong>Files (${data.files.length}):</strong> <code>${escapeHtml(fileList)}</code></div>
  `;
});

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function loadRecon() {
  const out = document.getElementById("reconOutput");
  out.textContent = "Probing live collectors and building read-only BitGo/Paxos recon checklist...";
  const res = await fetch("/api/recon/summary");
  const data = await res.json();
  const c = data.collectors;
  const s = data.settlementTargets;
  const stepsHtml = data.checklist
    .map(
      (item) => `
      <tr>
        <td>${item.step}</td>
        <td>${escapeHtml(item.title)}</td>
        <td><span class="status-badge ${item.status === "verified_live" ? "ok" : "warn"}">${escapeHtml(item.status)}</span></td>
        <td>${escapeHtml(item.detail)}</td>
      </tr>`
    )
    .join("");
  out.innerHTML = `
    <div style="margin-bottom:0.75rem">
      <strong>Mode:</strong> <code>${escapeHtml(data.mode)}</code> ·
      <strong>Genesis402 payTo Match:</strong> <code>${c.payToMatch ? "TRUE" : "FALSE"}</code> (<code>${escapeHtml(c.genesis402PayToLive || "unavailable")}</code>) ·
      <strong>BitGo Target:</strong> <code>${escapeHtml(s.bitgoEnterpriseUsdc)}</code> ·
      <strong>Paxos Ref:</strong> <code>${escapeHtml(s.paxosOfframpRef)}</code>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>#</th><th>Recon Step</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>${stepsHtml}</tbody>
      </table>
    </div>
  `;
}

document.getElementById("refreshReconBtn").addEventListener("click", () => {
  loadRecon().catch((err) => console.error(err));
});

loadStatus().catch((err) => console.error(err));
loadBalance(document.getElementById("walletInput").value.trim()).catch((err) => console.error(err));
loadBenchmarks().catch((err) => console.error(err));
loadRecon().catch((err) => console.error(err));
