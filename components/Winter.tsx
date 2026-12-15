"use client";

import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, CalendarDays, ChevronDown, CircleHelp, Coins, Download, Gift, Layers3, MailOpen, Share, Smartphone, Volume2, VolumeX, X } from "lucide-react";
import { prettyBudget, prettyDate } from "@/lib/client";
import type { GameSummary } from "@/lib/game";

type Decoration = "cabin" | "gift" | "hat" | "star" | "letter" | "tree";
export function Art({kind,className = ""}: {kind: Decoration; className?: string}) {
  return <img alt="" aria-hidden="true" className={"art " + className} src={"/art/" + kind + ".webp"} width="112" height="112" draggable="false" />;
}

export function Shine({className = ""}: {className?:string}) {
  return <svg className={"shine " + className} viewBox="0 0 56 68" fill="currentColor" aria-hidden="true">
    <path d="M26 4Q28-3 30 4C33 23 35 27 52 31Q59 33 52 35C35 38 33 44 30 63Q28 71 26 63C23 44 20 38 4 35Q-3 33 4 31C20 27 23 23 26 4Z"/>
  </svg>;
}

// Light snowfall behind text and controls. Pause as soon as the view goes to sleep.
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0, h = 0, frame = 0, last = 0;
    let flakes: {x: number, y: number, r: number, o: number, angle: number}[] = [];
    function resize() {
      w = canvas!.clientWidth;
      h = canvas!.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas!.width = Math.floor(w * ratio);
      canvas!.height = Math.floor(h * ratio);
      c!.setTransform(ratio,0,0,ratio,0,0);
      flakes = Array.from({length:Math.min(145,Math.max(44,Math.floor(w*h/10000)))}, () => ({
        x: Math.random()*w, y: Math.random()*h, r: Math.pow(Math.random(),3)*2.65+0.7, o: 0.2+Math.random()*0.6, angle:Math.random()*6.28
      }));
    }
    function draw(t: number) {
      frame = requestAnimationFrame(draw);
      if (t-last < 1000/30) return;
      const dt = Math.min(t-last, 75)/1000;
      last = t;
      c!.clearRect(0,0,w,h);
      for (const f of flakes) {
        f.y += dt*(f.r*8+8);
        f.angle += dt*0.7;
        f.x += dt*(Math.sin(f.angle)*10 + 2);
        if (f.y>h+5) { f.y=-5; f.x=Math.random()*w; }
        c!.beginPath();
        c!.arc(f.x,f.y,f.r,0,Math.PI*2);
        c!.fillStyle = "rgba(247,253,255,"+ f.o*(f.r>2.4 ? 0.47 : 0.84)+")";
        c!.fill();
      }
    }
    function play() {
      cancelAnimationFrame(frame);
      if (!reduce.matches && !document.hidden) frame = requestAnimationFrame(draw);
      else c!.clearRect(0,0,w,h);
    }
    resize(); play();
    document.addEventListener("visibilitychange",play);
    window.addEventListener("resize",resize);
    reduce.addEventListener?.("change",play);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange",play);
      window.removeEventListener("resize",resize);
      reduce.removeEventListener?.("change",play);
    };
  },[]);
  return <canvas className="snow" ref={ref} aria-hidden="true" />;
}

export function Header({home, games, back, onGames, onHelp, sound, toggleSound, onHome, inGames}: {
  onHome:()=>void; inGames:boolean;
  home:boolean; games:number; back:()=>void; onGames:()=>void; onHelp:()=>void; sound:boolean; toggleSound:()=>void;
}) {
  return <header className="app-head">
    {!home && <>
      <button type="button" className="site-logo" onClick={onHome} aria-label="Тайный Санта · На главную">
        <Art kind="hat"/><span>Тайный <strong>Санта</strong></span>
      </button>
      <button type="button" className="pill back" onClick={back}><ArrowLeft/>Назад</button>
    </>}
    {!inGames && <button type="button" className="pill my-games" onClick={onGames}><Layers3/>Мои игры{games > 0 && <span className="count">{games}</span>}</button>}
    <div className="head-end">
      <button type="button" className="pill help" aria-haspopup="dialog" onClick={onHelp}><CircleHelp/>Как играть</button>
      <button type="button" className="pill sound" aria-label={sound?"Выключить звуки":"Включить звуки"}
        title={sound?"Выключить звуки":"Включить звуки"} onClick={toggleSound} aria-pressed={sound}>
        {sound ? <Volume2/> : <VolumeX/>}
      </button>
    </div>
  </header>;
}

export function Welcome({create,join}:{create:()=>void;join:()=>void}) {
  return <section className="intro">
    <div className="welcome-copy">
      <h1 className="logotype"><span>Тайный</span>{" "}<span className="honey">Санта</span>
        <Shine className="glint1"/><Shine className="glint2"/><Shine className="glint3"/>
      </h1>
      <p className="intro-text">Обменяйтесь подарками с&nbsp;близкими.<br/>Санта решит, кто кому дарит.</p>
      <div className="start-actions">
        <button className="cta primary" onClick={create}><Gift/>Создать игру</button>
        <button className="cta ghost" onClick={join}><MailOpen/>Войти по коду</button>
        <InstallButton home/>
      </div>
    </div>
  </section>;
}

export function Heading({kind, title, sub}: {kind?:Decoration; title:React.ReactNode; sub?:React.ReactNode}) {
  return <div className="heading">
    {kind && <div className="top-art"><Art kind={kind}/><Shine/><Shine/></div>}
    <h1>{title}</h1>{sub && <p>{sub}</p>}
  </div>;
}

export function Details({game}:{game:GameSummary}) {
  return <div className="details">
    <span><CalendarDays aria-label="Обмен подарками"/>{prettyDate(game.date)}</span>
    <span><Coins aria-label="Бюджет"/>{prettyBudget(game.budget)}</span>
  </div>;
}

export function Dialog({close,title,children,className=""}:{close:()=>void;title:string;children:React.ReactNode;className?:string}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(()=>{
    const dlg = ref.current!;
    const restore = document.body.style.overflow;
    document.body.style.overflow="hidden";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open","");
    return () => { dlg.close?.(); document.body.style.overflow=restore; };
  },[]);
  return <dialog ref={ref} className={"dialog "+className}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}} aria-labelledby={heading}>
    <div className="dialog-body">
      <button type="button" className="close-dialog" aria-label="Закрыть" onClick={close}><X/></button>
      <h2 id={heading}>{title}</h2>
      {children}
    </div>
  </dialog>;
}

export function Guide({close}: {close:()=>void}) {
  return <Dialog close={close} title="Как играть">
    <div className="guide-list">
      <div><Art kind="letter"/><div><h3>Соберитесь вместе</h3><p>Для игры нужны хотя бы трое. Создайте игру и пригласите близких. Если вас пригласили, откройте ссылку или введите код.</p></div></div>
      <div><Art kind="tree"/><div><h3>Напишите Санте</h3><p>Укажите, что хотите в подарок. Можно добавить ссылку на товар или оставить выбор за Сантой.</p></div></div>
      <div><Art kind="gift"/><div><h3>Откройте подарок</h3><p>После жеребьёвки нажмите «Узнать имя». Если забудете, кому дарить, организатор может посмотреть пары.</p></div></div>
    </div>
    <p className="return-tip">Вход сохраняется {standalone()?"в приложении":"в этом браузере"}. Чтобы вернуться, откройте <strong>«Мои игры»</strong>.</p>
    {!standalone() && <details className="install-help">
      <summary><Smartphone/>Установить игру<ChevronDown/></summary>
      <InstallSteps guide/>
    </details>}
    <button type="button" className="cta primary" onClick={close}>Понятно</button>
  </Dialog>;
}

export function standalone() {
  return typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & {standalone?:boolean}).standalone === true);
}

function phone() {
  if (typeof navigator === "undefined") return null;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(navigator.userAgent) ? "android" : null;
}

// Browsers can offer installation before the user opens the guide. The native
// prompt is single-use, so every entry point shares one pending event.
type Decision = {outcome:"accepted"|"dismissed"};
type InstallEvent = Event & {prompt:()=>Promise<Decision | void>; userChoice?:Promise<Decision>};
let offer: InstallEvent | "installed" | null = null;
const listeners = new Set<()=>void>();
function setOffer(next:typeof offer) {
  offer = next;
  listeners.forEach(update=>update());
}
function subscribe(update:()=>void) {
  listeners.add(update);
  return ()=>{listeners.delete(update)};
}
function useOffer() {
  return useSyncExternalStore(subscribe,()=>offer,()=>null);
}
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", event=>{
    if (standalone() || !("prompt" in event)) return;
    event.preventDefault();
    setOffer(event as InstallEvent);
  });
  window.addEventListener("appinstalled",()=>setOffer("installed"));
}

function InstallSteps({code,guide}:{code?:string;guide?:boolean}) {
  const current = useOffer();
  const device = phone();
  const [asking,setAsking] = useState(false);
  async function install() {
    if (!current || current === "installed" || asking || current !== offer) return;
    setAsking(true);
    setOffer(null);
    try {
      const result = await current.prompt() || await current.userChoice;
      if (result?.outcome==="accepted") setOffer("installed");
    } catch {
      // A cancelled or expired offer falls back to the browser menu.
    } finally {
      setAsking(false);
    }
  }
  const added = current==="installed";
  return <div className="install-steps">
    {!guide && <p>Вход сохраняется в этом браузере. Если вы уже участвуете, возвращайтесь в игру здесь.</p>}
    {!added && <p><strong>Установите приложение до входа в игру.</strong></p>}
    {code && <p>Запишите код игры <strong className="keep-code">{code.slice(0,3)} {code.slice(3)}</strong>.</p>}
    {added ? <p role="status"><strong>Приложение добавлено.</strong></p> :
      current || asking ? <button type="button" className="cta ghost compact" onClick={install} disabled={asking}>
        <Download/>{asking?"Подтвердите установку":"Установить приложение"}
      </button> : <>
        {device!=="android" && <p><strong>На iPhone и iPad</strong><br/>
          В Safari нажмите <Share aria-hidden="true"/> «Поделиться» и выберите «На экран „Домой“». Если есть пункт «Открыть как веб-приложение», включите его. Нажмите «Добавить».</p>}
        {device!=="ios" && <p><strong>На Android</strong><br/>
          В меню Chrome ⋮ выберите «Установить и создать ярлык», затем «Установить». На некоторых телефонах пункт называется «Добавить на главный экран».</p>}
      </>}
    <p>Откройте «Тайного Санту» со значка и {code ? "нажмите «Войти по коду»." : "создайте игру или введите код приглашения."}</p>
  </div>;
}

function InstallButton({home,code}:{home?:boolean;code?:string}) {
  const [open,setOpen] = useState(false);
  const current = useOffer();
  const mobile = !!phone();
  if (standalone() || (!open && (current==="installed" || (!mobile && !current)))) return null;
  const close = ()=>setOpen(false);
  return <>
    <button type="button" className="install-link" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      {mobile?<Smartphone/>:<Download/>}{home?(mobile?"На главный экран":"Установить приложение"):"Установить до входа в игру"}
    </button>
    {open && <Dialog close={close} title={mobile?"На главный экран":"Установить игру"}>
      <InstallSteps code={code}/>
      <button type="button" className="cta primary" onClick={close}>Понятно</button>
    </Dialog>}
  </>;
}

export function AccessHint({code}:{code?:string}) {
  return <div className="access-hint">
    <p>Вход сохранится {standalone()?"в этом приложении":"в этом браузере"}.</p>
    <InstallButton code={code}/>
  </div>;
}
