"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { Game, GameRequest, GameSummary, Member, Recipient } from "@/lib/game";
import { api, copyText, GameProblem } from "@/lib/client";
import { haptic, readInvite, inviteLink } from "@/lib/browser";
import { InviteQR, PersonalLink } from "./InviteQR";
import { bell, quiet } from "@/lib/chimes";
import { Art, Dialog, Guide, Header, Heading, Snow, Welcome } from "./Winter";
import { CodeEntry, Invitation, Settings, WishEditor } from "./Forms";
import { Confirmation, MyGames, Room, Surprise, type Confirm } from "./Room";
import { ManualEditor } from "./Manual";
import { useFormKeyboard } from "./Keyboard";
import { useCurtain } from "../server/curtain";
import { Pairs } from "./Pairs";

type Screen = "home" | "create" | "code" | "find" | "invite" | "room" | "wish" | "edit" | "games" | "gone" | "manual" | "personal" | "pass" | "pairs";
type Popup = Confirm | {action:"guide"} | {action:"qr"} | {action:"link";link:string};

export default function Santa() {
  useFormKeyboard();
  const [member,setMember]=useState<Member>();
  const [addedId,setAddedId]=useState("");
  useEffect(()=>{
    if(!addedId)return;
    const timer=window.setTimeout(()=>setAddedId(""),3500);
    return ()=>window.clearTimeout(timer);
  },[addedId]);
  const [screen,setScreen]=useState<Screen>("home");
  const [game,setGame]=useState<Game|null>(null);
  const [list,setList]=useState<GameSummary[]>([]);
  const [listLoading,setListLoading]=useState(true);
  const [listError,setListError]=useState("");
  const [popup,setPopup]=useState<Popup|null>(null);
  const [recipient,setRecipient]=useState<Recipient|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [sound,setSound]=useState(false);
  const [pending,setPending]=useState(false);
  const [profileName,setProfileName]=useState("");
  const [ready,setReady]=useState(false);
  const [removed,setRemoved]=useState("");
  const actionPending=useRef(false);
  const fromList=useRef(false);
  const toastTimer=useRef<number>(0);
  const scrollBack=useRef(0);
  const focusMember=useRef("");
  const returnToRoom=useRef(false);
  const listSeq=useRef(0);
  const invitationCode=useRef("");
  const loaded=useRef(false);
  const main=useRef<HTMLElement>(null);
  const home = screen==="home";
  useCurtain(ready,home);

  const notify=useCallback((text:string)=>{
    setNotice(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current=window.setTimeout(()=>setNotice(""),3000);
  },[]);
  function chime(kind:Parameters<typeof bell>[0]) { if(sound) bell(kind); }
  function toggleSound() {
    const next=!sound;
    if(next) bell("on"); else quiet();
    setSound(next);
    haptic("selection");
    try { window.localStorage.setItem("santa.chimes", next?"on":"off"); } catch {}
    notify(next?"Звуки включены":"Звуки выключены");
  }

  const go = useCallback((page:Screen)=>{
    setPopup(null); setError(""); setRecipient(null); setPending(false); setNotice(""); setScreen(page);
  },[]);

  const refreshGames=useCallback(async()=>{
    const request=++listSeq.current;
    setListLoading(true); setListError("");
    try {
      const data=await api({action:"list"});
      if(request===listSeq.current) setList(data.games);
    } catch(e) {
      if(request===listSeq.current) setListError((e as Error).message);
    } finally { if(request===listSeq.current) setListLoading(false); }
  },[]);

  const showGame=useCallback((g:Game)=>{
    setGame(g); go(g.myId?"room":"invite");
  },[go]);

  const openGame=useCallback(async(code:string,ticket?:string)=>{
    if(actionPending.current) return;
    invitationCode.current=code;
    actionPending.current=true;setBusy(true);go("find");
    try {
      const {game:current}=await api({action:"get",code});
      if(ticket && !current.myId) {
        const {game:mine}=await api({action:"claim",code,ticket});
        showGame(mine);
        void refreshGames();
        haptic("success");
      } else showGame(current);
    } catch(e) {
      if(ticket) {setRemoved((e as Error).message);go("gone");}
      else {go("code");setError((e as Error).message);}
    }
    finally {actionPending.current=false;setBusy(false)}
  },[go,showGame,refreshGames]);

  useEffect(()=>{
    if(loaded.current) return;
    loaded.current=true;
    setReady(true);
    try {setSound(localStorage.getItem("santa.chimes")==="on")} catch {}
    void refreshGames();
    const url=new URL(window.location.href);
    if (url.hash) history.replaceState(history.state,"",url.pathname+url.search);
    try {
      const launch=readInvite(url);
      if (launch.code) { void openGame(launch.code,launch.ticket);return; }
    } catch(e) { setRemoved((e as Error).message);go("gone");return; }
    if (!url.search) {
      // Reload should return to the room without revealing the recipient.
      try {
        const last=sessionStorage.getItem("santa.last");
        if(last && /^\d{6}$/.test(last) && performance.getEntriesByType("navigation").some(e=>(e as PerformanceNavigationTiming).type==="reload"))
          void openGame(last);
      } catch {}
    }
  },[go,openGame,refreshGames]);

  useEffect(()=>{
    if(!ready) return;
    if(screen==="home" || screen==="games") {
      try {sessionStorage.removeItem("santa.last")}catch{}
    } else if(game?.myId && screen==="room") {
      try {sessionStorage.setItem("santa.last",game.code)}catch{}
    }
    if (location.search && ["home","games","room","gone"].includes(screen)) {
      history.replaceState(history.state,"",location.pathname);
    }
  },[ready,screen,game?.myId,game?.code]);

  useEffect(()=>{
    if(!ready) return;
    const y=returnToRoom.current && screen==="room"?scrollBack.current:0;
    returnToRoom.current=false;
    main.current?.focus({preventScroll:true});
    window.scrollTo({top:y,behavior:"instant"});
    if (screen==="room" && focusMember.current) {
      document.getElementById("member-"+focusMember.current)?.scrollIntoView({block:"nearest",behavior:"instant"});
      focusMember.current="";
    }
  },[screen,ready,!!recipient,game?.drawn]);

  useEffect(()=>{
    function coverSecret() {
      if (document.hidden) { setRecipient(null); quiet(); }
    }
    function pageHide() { setRecipient(null); quiet(); }
    document.addEventListener("visibilitychange",coverSecret);
    window.addEventListener("pagehide",pageHide);
    return ()=>{
      document.removeEventListener("visibilitychange",coverSecret);
      window.removeEventListener("pagehide",pageHide);
      window.clearTimeout(toastTimer.current);
    };
  },[]);

  // Stop showing a personal QR as soon as the participant uses it. Freeze the list while the
  // host is confirming it. The server rejects a stale version atomically.
  const roomCode=game?.code;
  const drawn=game?.drawn;
  const tracking = game?.isHost && game.members.some(m=>m.manual);
  useEffect(()=>{
    const sharing=screen==="personal" && !!member;
    if(!roomCode || (drawn && (!tracking || recipient)) || (!sharing && screen!=="room") || !!popup || busy) return;
    const controller=new AbortController();
    let running=false;
    async function sync() {
      if(document.hidden || running || !roomCode || actionPending.current) return;
      running=true;
      try {
        const {game:fresh}=await api({action:"get",code:roomCode},controller.signal);
        if(controller.signal.aborted || actionPending.current) return;
        setPending(false);
        if(!fresh.myId) {
          setRemoved("Организатор убрал вас из списка. Свяжитесь с ним, если это произошло случайно.");
          go("gone");void refreshGames();return;
        }
        if(fresh.drawn && !drawn) { haptic("success"); if(sound) bell("draw");setError(""); }
        setGame(fresh);
        if (sharing) {
          const seat=fresh.members.find(person=>person.id===member.id);
          if (!seat?.manual || seat.ticket!==member.ticket) {
            returnToRoom.current=true;
            go("room");
            notify(seat && !seat.manual?"Участник вошёл в игру. Личная ссылка использована.":"Личная ссылка больше не действует.");
          } else if (seat.name!==member.name) setMember(seat);
        }
      } catch(e) {
        if (controller.signal.aborted) return;
        if (e instanceof GameProblem && (e.status===404 || e.status===401)) {
          setRemoved(e.status===404?"Организатор отменил игру. Попросите новое приглашение.":e.message);
          go("gone");void refreshGames();
        } else setPending(true);
      } finally {running=false}
    }
    const timer=window.setInterval(sync,5000);
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("online",sync);
    window.addEventListener("focus",sync);
    return ()=>{
      controller.abort();window.clearInterval(timer);
      document.removeEventListener("visibilitychange",sync);window.removeEventListener("online",sync);window.removeEventListener("focus",sync);
    };
  },[roomCode,drawn,tracking,recipient,screen,popup,busy,sound,go,refreshGames,member,notify]);

  function games() { if(actionPending.current)return;go("games");void refreshGames(); }
  function back() {
    if(actionPending.current) return;
    if(popup) {setPopup(null);setError("");return;}
    if(recipient) {setRecipient(null);return;}
    if(screen==="pass") {go("personal");return;}
    if(screen==="edit"||screen==="wish"||screen==="manual"||screen==="personal"||screen==="pairs") {returnToRoom.current=true;go("room");return;}
    if(fromList.current && (screen==="room"||screen==="invite"||screen==="code"||screen==="create")) {games();return;}
    go("home");void refreshGames();
  }
  const backRef=useRef(back);
  useEffect(()=>{backRef.current=back});
  const needsBack = !home || !!popup;
  // Keep one browser history entry for the active game. System Back also
  // closes a dialog or hides a recipient before leaving the room.
  const [popped,setPopped]=useState(0);
  useEffect(()=>{
    if(!ready) return;
    if(!needsBack) {
      if(history.state?.santaPage) history.back();
      return;
    }
    if(!history.state?.santaPage) history.pushState({santaPage:true},"",location.pathname+location.search);
    function pop() { backRef.current();setPopped(n=>n+1); }
    window.addEventListener("popstate",pop);
    return ()=>window.removeEventListener("popstate",pop);
  },[needsBack,ready,popped]);

  async function send(q:GameRequest) {
    if(actionPending.current)return;
    actionPending.current=true;setBusy(true);setError("");
    haptic();
    try {
      const data=await api(q);
      if("recipient" in data) {
        if(!document.hidden) {setRecipient(data.recipient);chime("magic");haptic("success")}
      } else if("game" in data) {
        showGame(data.game);
        if(q.action==="join" || q.action==="create" || q.action==="remove" || q.action==="draw" || q.action==="add") void refreshGames();
        if(q.action==="add" || q.action==="editManual") {
          const person=q.action==="add" ? data.game.members.find(m=>m.manual && !game?.members.some(old=>old.id===m.id)) : member;
          focusMember.current=person?.id || "";
          if (q.action==="add") setAddedId(person?.id||"");
          else notify("Данные сохранены");
          haptic("success");chime("on");
        }
        if(q.action==="create" || q.action==="join") {
          setProfileName(q.name);
          if(q.action==="create")notify("Игра создана!");
          haptic("success");chime("on");
        }
        if(q.action==="draw") {haptic("success");chime("draw")}
        if(q.action==="wish") {notify(data.game.wish?"Пожелание сохранено":"Пожелание убрано");chime("letter")}
        if(q.action==="edit") notify("Изменения сохранены");
        if(q.action==="remove") notify("Список обновлён");
      } else if("ok" in data) {
        go("games");void refreshGames();
        notify(q.action==="leave"?"Вы вышли из игры":"Игра отменена");
      }
    } catch(e) {
      const problem=e as GameProblem;
      haptic("error");
      if(game && (problem.status===409 || (problem.status===403 && (q.action==="envelope" || q.action==="editManual")))) {
        try {
          const {game:next}=await api({action:"get",code:game.code});
          showGame(next);
          if(q.action==="envelope" || q.action==="editManual") {notify(problem.message);return;}
          if(next.drawn) return;
        }catch{}
      }
      if((problem.status===404 || problem.status===403) && q.action!=="get") {
        setRemoved(problem.message);go("gone");void refreshGames();
      } else setError(problem.message);
    } finally {setBusy(false);actionPending.current=false}
  }

  function start(which:"create"|"code") {
    if(actionPending.current) return;
    haptic("selection");
    fromList.current=screen==="games";
    invitationCode.current="";
    go(which);
  }
  async function copy() {
    if(!game)return;
    const link=inviteLink(game.code);
    if(await copyText(link)) {haptic("success");notify("Ссылка скопирована")}
    else setPopup({action:"link",link});
  }
  async function share() {
    if(!game)return;
    const url=inviteLink(game.code);
    const text="🎁 Жеребьёвка в игре «"+game.title+"» прошла! Откройте игру в том же браузере, где вы вступили, и узнайте, кому дарить подарок.";
    if(navigator.share) {
      try {await navigator.share({text,url});return} catch(e) {if((e as Error).name==="AbortError") return}
    }
    if(await copyText(text+"\n"+url)) notify("Сообщение скопировано для чата");
    else setPopup({action:"link",link:url});
  }

  const form={send,busy,error,clear:()=>setError("")};
  const create=()=>start("create"), join=()=>start("code");
  const ask=(choice:Confirm)=>{setError("");setPopup(choice)};
  const toEditor=(dest:"wish"|"edit"|"manual"|"personal"|"pairs",person?:Member)=>{
    if(actionPending.current)return;
    scrollBack.current=window.scrollY;setMember(person);go(dest);
  };
  const showError=!popup && error;
  return <div className={"app "+(home?"front":"inner")}>
    {home && <picture className="welcome-art" aria-hidden="true">
      <source media="(max-aspect-ratio: 11/10), (max-width: 720px) and (orientation: portrait)" srcSet="/art/portrait.webp"/>
      <img src="/art/welcome.webp" alt="" fetchPriority="high" draggable={false}/>
    </picture>}
    <Snow/>
    <Header home={home} games={list.length} back={back} onGames={games} onHelp={()=>{if(!busy)setPopup({action:"guide"})}}
      inGames={screen==="games"} onHome={()=>{if(!busy){go("home");void refreshGames()}}}
      sound={sound} toggleSound={toggleSound}/>
    <main className={home?"hero":"inside"} ref={main} tabIndex={-1}>
      {home ? <Welcome create={create} join={join}/> :
      <section className={"panel page-"+screen} key={screen+(game?.drawn && screen==="room"?"-done":"")} aria-busy={busy}>
        {screen==="find" && <div role="status" className="finding"><Art kind="letter"/><h1>Открываем игру…</h1><LoaderCircle className="spin"/></div>}
        {screen==="games" && <MyGames list={list} loading={listLoading} error={listError} retry={refreshGames} open={code=>{fromList.current=true;void openGame(code)}} create={create} join={join}/>}
        {(screen==="create" || screen==="edit") && <Settings {...form} error={showError || ""} game={screen==="edit"&&game?game:undefined} initialName={profileName} cancel={()=>ask({action:"cancel"})}/>}
        {screen==="code" && <CodeEntry {...form} initial={invitationCode.current}/>}
        {screen==="invite" && game && <Invitation {...form} initialName={profileName} game={game} home={()=>go("home")}/>}
        {screen==="room" && game && <Room {...form} error={showError || ""} game={game} confirm={ask}
          share={share} copy={copy} recipient={recipient} hide={()=>setRecipient(null)} pending={pending}
          edit={()=>toEditor("edit")} wish={()=>toEditor("wish")} qr={()=>setPopup({action:"qr"})} pairs={()=>toEditor("pairs")}
          manual={m=>toEditor("manual",m)} personal={m=>toEditor("personal",m)} addedId={addedId}/>}
        {screen==="manual" && game && <ManualEditor {...form} game={game} member={member}/>}
        {screen==="personal" && member && game?.isHost && <PersonalLink member={member} game={game} pass={()=>go("pass")} back={back}/>}
        {screen==="pass" && member && game && <Surprise {...form} game={game} member={member} recipient={recipient}
          hide={()=>{returnToRoom.current=true;go("room")}}/>}
        {screen==="wish" && game && <WishEditor {...form} game={game}/>}
        {screen==="pairs" && game?.isHost && game.drawn && <Pairs game={game} back={back}/>}
        {screen==="gone" && <><Heading kind="cabin" title="Игра недоступна" sub={removed}/><button className="cta primary" onClick={games}>Мои игры</button></>}
      </section>}
    </main>
    {popup && (popup.action==="guide" ? <Guide close={back}/> :
       popup.action==="qr" ? game?.isHost && <InviteQR game={game} close={back}/> : popup.action==="link" ?
       <Dialog title="Ссылка на игру" close={back}><p>Скопируйте эту ссылку и отправьте близким.</p><input aria-label="Ссылка на игру" readOnly value={popup.link} onFocus={e=>e.target.select()}/><button className="cta primary" onClick={back}>Готово</button></Dialog> :
       game && <Confirmation game={game} choice={popup} send={send} busy={busy} error={error} close={back}/>)}
    <div role="status" className={"toast"+(notice?" visible":"")}>{notice}</div>
  </div>;
}
