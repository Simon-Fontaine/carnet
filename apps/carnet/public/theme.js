// Before the first paint: the theme (no flash of the wrong colours) and the
// interface language. Preferences only; a visitor's data is in IndexedDB.
(() => {
  try {
    const root = document.documentElement;
    // As lib/theme.ts: anything but "light" or "dark" follows the system.
    const theme = localStorage.getItem("carnet-theme");
    const dark =
      theme === "dark" ||
      (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", dark);
    const colour = dark ? "#161311" : "#fbf9f5";
    for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
      meta.setAttribute("content", colour);
    const lang = localStorage.getItem("carnet-lang");
    root.lang =
      lang === "fr" || lang === "en"
        ? lang
        : /^fr\b/i.test(navigator.language)
          ? "fr"
          : "en";
  } catch {
    // Storage blocked: system theme, French.
  }
})();
