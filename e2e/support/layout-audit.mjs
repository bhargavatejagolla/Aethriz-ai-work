/** Runs inside the page. Returns layout defects a person would notice, ignoring decorative layers. */
export function auditLayout() {
  const vw = document.documentElement.clientWidth;
  const describe = (el) => {
    const cls = (el.getAttribute("class") || "").split(/\s+/).slice(0, 5).join(".");
    const label = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""} "${label}"`;
  };
  const visible = (el) => {
    // Screen-reader-only text, including responsive variants such as max-[359px]:sr-only.
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.position === "absolute" && s.overflow === "hidden" && p.offsetWidth <= 1 && p.offsetHeight <= 1) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const decorative = (el) => el.closest("[aria-hidden=true]") || getComputedStyle(el).pointerEvents === "none";
  /** Nearest ancestor that scrolls or clips horizontally, below the page wrapper. */
  const container = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o !== "visible") return { node: p, scrolls: o === "auto" || o === "scroll" };
    }
    return null;
  };

  const overflow = [], clipped = [], covered = [], tiny = [], small = [], zoom = [];
  const all = [...document.body.querySelectorAll("*")].filter((el) => !(el instanceof SVGElement && el.tagName !== "svg"));
  for (const el of all) {
    if (!visible(el) || decorative(el)) continue;
    const r = el.getBoundingClientRect();
    const box = container(el);
    if (r.right > vw + 1 || r.left < -1) {
      if (!(box && box.scrolls)) overflow.push(`${describe(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    } else if (box && !box.scrolls) {
      const b = box.node.getBoundingClientRect();
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if ((hasText || el.matches("button,a,input")) && (r.right > b.right + 2 || r.left < b.left - 2)) clipped.push(describe(el));
    }
    const s = getComputedStyle(el);
    if (s.overflowX === "hidden" && s.textOverflow !== "ellipsis" && s.webkitLineClamp === "none" && el.scrollWidth > el.clientWidth + 2 && el.children.length === 0 && el.innerText?.trim()) clipped.push(describe(el));
  }

  // Text can spill out of a box that itself fits, so measure the glyphs too.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.nodeValue.trim() || !el || el.closest("script,style,noscript,svg,select") || !visible(el) || el.closest("[aria-hidden=true]")) continue;
    const s = getComputedStyle(el);
    if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" || el.closest(".truncate,.sr-only")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    const box = container(el);
    if (box && box.scrolls) continue;
    const limit = box ? box.node.getBoundingClientRect() : { left: 0, right: vw };
    if (r.right > Math.min(limit.right, vw) + 2 || r.left < Math.max(limit.left, 0) - 2) clipped.push(`text ${describe(el)}`);
  }

  const controls = [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=switch]")]
    .filter((el) => visible(el) && !el.closest("[aria-hidden=true]"));
  for (const el of controls) {
    if (el.matches("input,select,textarea") && !["checkbox", "radio", "range", "file"].includes(el.type) && parseFloat(getComputedStyle(el).fontSize) < 16) zoom.push(describe(el));
    if (el.disabled) continue;
    const label = el.closest("label");
    const forLabel = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    // A label, or an ::after that extends the hit area (tap-area, stretched card links), counts as part of the target.
    if (getComputedStyle(el, "::after").position === "absolute" && getComputedStyle(el, "::after").content !== "none") continue;
    const r = (el.matches("[type=checkbox],[type=radio],[type=file]") && (label || forLabel) || el).getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const inline = el.matches("a") && getComputedStyle(el).display === "inline";
    if (!inline) {
      if (r.width < 24 || r.height < 24) tiny.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      else if (r.width < 43.5 || r.height < 43.5) small.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  for (const el of controls) {
    if (el.disabled || el.matches("[type=file]")) continue;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { covered.push(`${describe(el)} unreachable`); continue; }
    const hit = document.elementFromPoint(x, y);
    const label = el.closest("label");
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el) && !(label && label.contains(hit)) && !(el.id && hit.closest(`label[for="${CSS.escape(el.id)}"]`))) covered.push(`${describe(el)} <- ${describe(hit)}`);
  }
  // overflow:hidden boxes still scroll on focus/scrollIntoView, and the user cannot scroll them back.
  const shifted = [...document.querySelectorAll("body *")]
    .filter((el) => el.scrollLeft !== 0 && getComputedStyle(el).overflowX === "hidden" && !el.matches("input,textarea"))
    .map((el) => `${describe(el)} by ${Math.round(el.scrollLeft)}px`);
  window.scrollTo({ top: 0, behavior: "instant" });
  const uniq = (a) => [...new Set(a)];
  return { pageScrollsX: document.documentElement.scrollWidth > vw + 1, controls: controls.length, shifted, overflow: uniq(overflow), clipped: uniq(clipped), covered: uniq(covered), tiny: uniq(tiny), small: uniq(small), zoom: uniq(zoom) };
}
