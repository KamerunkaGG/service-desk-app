(() => {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const gate = document.getElementById("role-gate");
  const shell = document.querySelector(".shell");
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-toggle]"));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ------------------------------------------------------------------ theme */

  function effectiveTheme() {
    return root.dataset.theme === "dark" ? "dark" : "light";
  }

  function syncTheme() {
    const dark = effectiveTheme() === "dark";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0a1215" : "#f3f5f4");
    themeButtons.forEach((button) => {
      button.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
      button.setAttribute("title", dark ? "Светлая тема" : "Тёмная тема");
    });
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      const active = button.dataset.themeChoice === (dark ? "dark" : "light");
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function setTheme(mode) {
    if (mode !== "light" && mode !== "dark") return;
    root.dataset.theme = mode;
    try {
      localStorage.setItem("smena.theme.v1", mode);
    } catch (e) {}
    syncTheme();
  }

  themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setTheme(effectiveTheme() === "dark" ? "light" : "dark");
    });
  });

  document.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-theme-choice]");
    if (choice) {
      setTheme(choice.dataset.themeChoice);
      return;
    }
    if (event.target.closest("[data-settings-theme]")) setTheme(effectiveTheme() === "dark" ? "light" : "dark");
  });

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
  darkMedia.addEventListener("change", (event) => {
    let stored = null;
    try {
      stored = localStorage.getItem("smena.theme.v1");
    } catch (e) {}
    if (!stored) {
      root.dataset.theme = event.matches ? "dark" : "light";
      syncTheme();
    }
  });

  syncTheme();

  /* ------------------------------------------------------------- sidebar */

  const sideToggle = document.querySelector("[data-side-toggle]");

  function sidebarIsCompact() {
    return root.dataset.sidebar === "compact";
  }

  function syncSidebar() {
    const compact = sidebarIsCompact();
    if (!sideToggle) return;
    sideToggle.setAttribute("aria-expanded", String(!compact));
    sideToggle.setAttribute("aria-label", compact ? "Развернуть меню" : "Свернуть меню");
    sideToggle.title = compact ? "Развернуть меню" : "Свернуть меню";
    const label = sideToggle.querySelector("span");
    if (label) label.textContent = compact ? "Развернуть" : "Свернуть";
  }

  sideToggle?.addEventListener("click", () => {
    const compact = !sidebarIsCompact();
    if (compact) {
      root.dataset.sidebar = "compact";
    } else {
      delete root.dataset.sidebar;
    }
    try {
      localStorage.setItem("smena.sidebar.v1", compact ? "compact" : "full");
    } catch (e) {}
    syncSidebar();
  });

  syncSidebar();

  const nav = document.getElementById("nav");

  function syncNavTitles() {
    if (!nav) return;
    nav.querySelectorAll(".nav").forEach((button) => {
      const label = button.querySelector(".nav-label")?.textContent.trim();
      if (label) {
        button.title = label;
        if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", label);
      }
    });
    nav.querySelectorAll("[aria-current]").forEach((item) => item.removeAttribute("aria-current"));
    nav.querySelector(".nav.is-active")?.setAttribute("aria-current", "page");
  }

  if (nav) {
    new MutationObserver(syncNavTitles).observe(nav, { childList: true, subtree: true });
    syncNavTitles();
  }

  /* ------------------------------------------------------------------ gate */

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function fillGateDate() {
    const now = new Date();
    const short = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}`;
    const long = new Intl.DateTimeFormat("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(now);
    const date = document.getElementById("gate-date");
    const longDate = document.getElementById("gate-longdate");
    if (date) date.textContent = short;
    if (longDate) longDate.textContent = long.charAt(0).toUpperCase() + long.slice(1);
  }

  function gateIsOpen() {
    return root.dataset.gate === "on" && root.dataset.locked !== "on";
  }

  function closeGate() {
    root.dataset.gate = "off";
    if (shell) shell.inert = false;
    body.classList.remove("gate-open");
    gate?.setAttribute("aria-hidden", "true");
  }

  function chooseRole(role) {
    if (role !== "console" && role !== "tech") return;
    const appRole = document.querySelector(`.role[data-role="${role}"]`);
    if (appRole) appRole.click();
    closeGate();
    window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => {
      const heading = document.querySelector("#view h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    });
  }

  if (gateIsOpen()) {
    fillGateDate();
    body.classList.add("gate-open");
    if (shell) shell.inert = true;
    gate?.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      gate?.querySelector("[data-gate-role]")?.focus({ preventScroll: true });
    });
  } else {
    gate?.setAttribute("aria-hidden", "true");
    if (shell) shell.inert = root.dataset.locked === "on";
  }

  function syncAuthGate() {
    const locked = root.dataset.locked === "on";
    const roleChoiceOpen = root.dataset.gate === "on";
    if (shell) shell.inert = locked || roleChoiceOpen;
    gate?.setAttribute("aria-hidden", locked || !roleChoiceOpen ? "true" : "false");
    body.classList.toggle("gate-open", locked || roleChoiceOpen);
    if (!locked && roleChoiceOpen) {
      fillGateDate();
      requestAnimationFrame(() => gate?.querySelector("[data-gate-role]")?.focus({ preventScroll: true }));
    }
  }

  window.addEventListener("smena:unlocked", syncAuthGate);
  window.addEventListener("smena:locked", syncAuthGate);
  gate?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-gate-role]");
    if (!button) return;
    chooseRole(button.dataset.gateRole);
  });

  document.addEventListener("keydown", (event) => {
    if (!gateIsOpen()) return;
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "1") {
      event.preventDefault();
      chooseRole("console");
    } else if (event.key === "2") {
      event.preventDefault();
      chooseRole("tech");
    }
  });

  /* --------------------------------------------------------------- dialog */

  const modal = document.getElementById("modal");
  let dialogReturnFocus = null;

  function focusDialog() {
    if (!modal?.open) return;
    const target = modal.querySelector(
      "#body input:not([type=hidden]):not([disabled]), #body select:not([disabled]), #body textarea:not([disabled])"
    );
    (target || modal.querySelector("#body .btn") || modal.querySelector("#close"))?.focus({ preventScroll: true });
  }

  modal?.addEventListener("toggle", () => {
    if (modal.open) {
      dialogReturnFocus = document.activeElement;
      requestAnimationFrame(focusDialog);
    } else if (dialogReturnFocus && document.contains(dialogReturnFocus)) {
      dialogReturnFocus.focus({ preventScroll: true });
      dialogReturnFocus = null;
    }
  });

  const keyDialog = document.getElementById("key-dialog");
  keyDialog?.addEventListener("toggle", () => {
    if (keyDialog.open) requestAnimationFrame(() => document.getElementById("copy-password")?.focus());
  });

  /* ---------------------------------------------------------- keyboard / TV */

  function isTypingTarget(target) {
    return target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
  }

  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "k") {
      event.preventDefault();
      if (modal?.open || gateIsOpen() || root.dataset.locked === "on") return;
      const search = document.getElementById("search");
      search?.focus();
      search?.select();
      return;
    }
    if (event.key === "/" && !isTypingTarget(event.target) && !modal?.open && !gateIsOpen() && root.dataset.locked !== "on") {
      const search = document.getElementById("search");
      if (search) {
        event.preventDefault();
        search.focus();
      }
      return;
    }
    if (event.key === "Escape") {
      if (keyDialog?.open || modal?.open) return;
      if (document.activeElement?.id === "search" && document.getElementById("search")?.value) {
        document.getElementById("search").value = "";
        document.getElementById("search").dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });

  /* ------------------------------------------------------------------ misc */

  const view = document.getElementById("view");
  const main = document.getElementById("main-content");

  function syncBusyState() {
    const busy = root.dataset.busy === "true";
    if (main) main.setAttribute("aria-busy", String(busy));
    document.getElementById("refresh-view")?.classList.toggle("is-active", busy);
  }

  new MutationObserver(syncBusyState).observe(root, { attributes: true, attributeFilter: ["data-busy"] });
  syncBusyState();

  function enhanceView() {
    if (!view) return;
    view.querySelectorAll("[data-registry-task]").forEach((row) => {
      if (row.classList.contains("is-selected")) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    });
  }

  if (view) {
    new MutationObserver(enhanceView).observe(view, { childList: true, subtree: true });
    enhanceView();
  }

  document.addEventListener("click", (event) => {
    const navigatorTarget = event.target.closest(".nav[data-page], [data-object], [data-act='back']");
    if (!navigatorTarget) return;
    requestAnimationFrame(() => {
      const heading = document.querySelector("#view h1");
      if (!heading) return;
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    });
  });

  document.querySelectorAll(".brand").forEach((brand) => {
    brand.addEventListener("click", (event) => {
      if (brand.getAttribute("href") === "#") event.preventDefault();
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980 && gateIsOpen()) return;
    if (window.innerWidth <= 980 && root.dataset.sidebar === "compact") {
      delete root.dataset.sidebar;
      syncSidebar();
    }
  });

  if (reduceMotion.matches) root.dataset.reduceMotion = "on";
  reduceMotion.addEventListener?.("change", (event) => {
    if (event.matches) root.dataset.reduceMotion = "on";
    else delete root.dataset.reduceMotion;
  });
})();
