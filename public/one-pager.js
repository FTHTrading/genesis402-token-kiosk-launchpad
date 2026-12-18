const btn = document.getElementById("themeToggle");
const root = document.documentElement;

function applyTheme(t) {
  root.setAttribute("data-theme", t);
  localStorage.setItem("g402_theme", t);
  btn.textContent = t === "obsidian" ? "Theme: Obsidian Copper" : "Theme: Alabaster";
}

applyTheme(localStorage.getItem("g402_theme") || "alabaster");
btn.addEventListener("click", () => {
  applyTheme(root.getAttribute("data-theme") === "obsidian" ? "alabaster" : "obsidian");
});
document.getElementById("printBtn").addEventListener("click", () => window.print());
