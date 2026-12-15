"use client";

import { useEffect, useRef } from "react";
import styles from "./Present.module.css";
import type { mount } from "./PresentScene";

type Controller = ReturnType<typeof mount>;

export default function Present({ opened, reducedMotion }: { opened: boolean; reducedMotion?: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const controller = useRef<Controller>(null);
  const open = useRef(opened);

  useEffect(() => {
    open.current = opened;
    controller.current?.setOpen(opened);
  }, [opened]);

  useEffect(() => {
    const element = host.current;
    if (!element || reducedMotion || !("WebGL2RenderingContext" in window)) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cancelled = false;

    // Keep the first paint and the reveal independent of WebGL availability.
    function update() {
      if (preference.matches) {
        controller.current?.dispose();
        controller.current = null;
        return;
      }
      void import("./PresentScene")
        .then(({ mount }) => {
          if (!cancelled && !preference.matches && !controller.current && element)
            controller.current = mount(element, open.current);
        })
        .catch(() => {
          /* The two stills are local renders of the same scene. */
        });
    }
    update();
    preference.addEventListener?.("change", update);
    return () => {
      cancelled = true;
      preference.removeEventListener?.("change", update);
      controller.current?.dispose();
      controller.current = null;
    };
  }, [reducedMotion]);

  return (
    <span className={styles.wrapper} data-open={opened} data-still={reducedMotion} aria-hidden="true">
      <span ref={host} className={styles.stage} />
      <span className={styles.sparkles}>
        <span />
        <span />
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}
