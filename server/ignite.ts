// The splash is already interactive while the game downloads. Its input
// listeners are attached only to the splash and disappear with it.
function ignite(boot: HTMLElement) {
  const globe = boot.querySelector<HTMLElement>(".boot-globe")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let lastBurst = -Infinity;
  let lastTrail = -Infinity;

  function sparkle(x: number, y: number, dx: number, dy: number, index: number) {
    const spark = document.createElement("span");
    spark.className = "boot-spark";
    spark.setAttribute("aria-hidden", "true");
    spark.style.left = x - 7 + "px";
    spark.style.top = y - 7 + "px";
    spark.style.background = ["#fff5bd","#ffd251","#f3fdff"][index % 3];
    boot.appendChild(spark);
    const animation = spark.animate([
      {transform:"scale(.25)", opacity:1},
      {transform:"translate("+dx*.59+"px,"+dy*.59+"px) rotate(30deg) scale(1.25)", opacity:1, offset:.35},
      {transform:"translate("+dx+"px,"+(dy+20)+"px) rotate(95deg) scale(.22)", opacity:0}
    ], {duration:480 + index % 3 * 48, easing:"ease-out"});
    animation.onfinish = () => spark.remove();
  }

  function light(x: number, y: number) {
    if (boot.classList.contains("leaving")) return;
    boot.dataset.touched = "true";
    if (reduced.matches || performance.now() - lastBurst < 140 || !globe.animate) return;
    lastBurst = performance.now();
    globe.animate([
      { transform:"scale(1)" },
      { transform:"scale(1.06) rotate(-3deg)", offset:.32 },
      { transform:"scale(1.02) rotate(2deg)", offset:.68 },
      { transform:"scale(1)" }
    ], {duration:520, easing:"ease-out"});
    for (let i = 0; i < 14; i++) {
      const angle = (i + .4) * Math.PI / 7;
      const distance = (i % 2 ? 1 : .59) * Math.min(150, innerWidth * .36);
      sparkle(x, y, Math.cos(angle) * distance, Math.sin(angle) * distance, i);
    }
  }

  boot.addEventListener("pointermove", (event) => {
    if (reduced.matches || !event.isPrimary || boot.classList.contains("leaving")) return;
    const angle = Math.round(-34 + 40 * (event.clientX / innerWidth - .5));
    globe.style.setProperty("--glint", angle + "deg");
    if (performance.now() - lastTrail < 45 || !globe.animate) return;
    lastTrail = performance.now();
    sparkle(event.clientX, event.clientY, 0, -36, 1);
  }, {passive:true});
  boot.addEventListener("pointerdown", (event) => {
    if (event.isPrimary && event.button === 0) light(event.clientX, event.clientY);
  });
  // Keyboard and assistive technology may activate a button with no pointer.
  boot.addEventListener("click", (event) => {
    if (event.detail) return;
    const box = globe.getBoundingClientRect();
    light(box.x + box.width / 2, box.y + box.height * .22);
  });
}

const splash = document.getElementById("santa-boot");
if (splash) ignite(splash);

// Keep the full invitation URL, including any private fragment, on retry.
window.setTimeout(() => {
  const boot = document.getElementById("santa-boot");
  const title = boot?.querySelector(".boot-title");
  if (!boot || !title || document.querySelector("#app main")) return;
  title.textContent = "Загрузка затянулась";
  const retry = document.createElement("strong");
  retry.className = "boot-retry";
  retry.textContent = "Нажмите, чтобы повторить";
  boot.setAttribute("aria-label", title.textContent + ". " + retry.textContent);
  title.appendChild(retry);
  boot.addEventListener("click", () => {
    if (!document.querySelector("#app main")) location.reload();
  }, {once:true});
}, 15000);
