import { useEffect } from "react";

/** The splash is a sibling of the React root and appears before the bundle loads. */
export function useCurtain(ready: boolean, home: boolean): void {
  useEffect(() => {
    const boot = document.getElementById("santa-boot");
    if (!ready || !boot || boot.classList.contains("leaving")) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const now = performance.now();
    const main = document.querySelector<HTMLElement>("#app main");
    let active = true;
    let timer = 0;
    let deadline = Infinity;

    const leave = () => {
      if (!active) return;
      cleanup();
      if (boot.contains(document.activeElement)) main?.focus({ preventScroll: true });
      if (reduced) {
        boot.remove();
        return;
      }
      boot.tabIndex = -1;
      if (boot instanceof HTMLButtonElement) boot.disabled = true;
      boot.setAttribute("aria-hidden", "true");
      boot.classList.add("leaving");
      // Keep the overlay over the controls for the entire fade, even on a
      // fast screen change. Removal does not depend on a CSS transition event.
      window.setTimeout(() => boot.remove(), 300);
    };

    // A late decode, a second tap or a synthetic click can never extend the wait.
    const shorten = (at: number) => {
      if (!active || at >= deadline) return;
      deadline = at;
      window.clearTimeout(timer);
      timer = window.setTimeout(leave, Math.max(0, at - performance.now()));
    };
    const skip = (event: Event) => {
      event.preventDefault();
      shorten(performance.now() + 250);
    };
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || (event.key !== "Enter" && event.key !== " ")) return;
      // Santa focuses main on startup. Never intercept input in a form.
      const focus = document.activeElement;
      if (focus !== document.body && focus !== main && !boot.contains(focus)) return;
      event.preventDefault();
      if (!event.repeat) boot.click();
    };
    const cleanup = () => {
      active = false;
      window.clearTimeout(timer);
      boot.removeEventListener("pointerdown", skip);
      boot.removeEventListener("click", skip);
      document.removeEventListener("keydown", key);
    };

    // Time spent waiting for the first response isn't time seeing the lights.
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const painted = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
    const finishBy = (painted ?? navigation?.responseEnd ?? 0) + 1100;
    if (reduced || !home || now >= finishBy) {
      leave();
      return;
    }
    boot.addEventListener("pointerdown", skip);
    boot.addEventListener("click", skip);
    document.addEventListener("keydown", key);

    const revealAt = Math.min(now + 900, finishBy);
    const image = document.querySelector<HTMLImageElement>(".welcome-art img");
    if (boot.dataset.touched === "true") {
      shorten(Math.min(revealAt, now + 250));
    } else if (image?.decode) {
      shorten(revealAt + 250);
      const decoded = () => shorten(revealAt);
      void image.decode().then(decoded, decoded);
    } else {
      shorten(revealAt);
    }
    return cleanup;
  }, [ready, home]);
}
