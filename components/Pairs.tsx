"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, Search } from "lucide-react";
import { api } from "@/lib/client";
import { haptic } from "@/lib/browser";
import type { Game, Pair } from "@/lib/game";
import { Heading } from "./Winter";
import { ErrorLine } from "./Forms";

function normalize(text:string) {
  return text.trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е");
}

export function Pairs({game,back}:{game:Game;back:()=>void}) {
  const [visible,setVisible]=useState<Pair[]>([]);
  const [loading,setLoading]=useState("");
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const active=useRef<AbortController|null>(null);
  const all=visible.length===game.count;

  function hide() {
    active.current?.abort();
    active.current=null;
    setVisible([]);setLoading("");setError("");
  }
  useEffect(()=>{
    const cover=()=>{if (document.hidden) hide()};
    document.addEventListener("visibilitychange",cover);
    window.addEventListener("pagehide",hide);
    return ()=>{
      active.current?.abort();
      document.removeEventListener("visibilitychange",cover);
      window.removeEventListener("pagehide",hide);
    };
  },[]);

  async function show(giverId?:string) {
    hide();
    if (all || visible.some(item=>item.giverId===giverId)) return;
    const request=new AbortController();
    active.current=request;
    setLoading(giverId || "all");
    haptic("selection");
    try {
      const {pairs}=await api({action:"pairs",code:game.code,giverId},request.signal);
      if (!document.hidden && !request.signal.aborted) setVisible(pairs);
    } catch(e) {
      if (!request.signal.aborted) setError((e as Error).message);
    } finally {
      if (!request.signal.aborted) {active.current=null;setLoading("")}
    }
  }

  const names=new Map(game.members.map(p=>[p.id,p.name]));
  const matches=game.members.filter(p=>normalize(p.name).includes(normalize(query)));
  const revealed=new Map(visible.map(pair=>[pair.giverId,names.get(pair.recipientId)]));
  return <>
    <div className="pairs-guide">
    <Heading kind="star" title="Кто кому дарит" sub={all
      ?"Слева имя того, кто дарит подарок, справа — кто его получит. Спрячьте список, прежде чем передать телефон."
      :"Нажмите на имя того, кому нужна подсказка. Остальные пары останутся скрыты."}/>
    {game.count>7 && <div className="fields pair-filter">
      <label className="field">
        <span className="input-box"><Search/><input type="search" aria-label="Найти участника" placeholder="Найти участника"
          autoComplete="off" value={query} onChange={e=>{hide();setQuery(e.target.value)}}/></span>
      </label>
    </div>}
    {!query.trim() && <button type="button" className="cta compact ghost pairs-all" disabled={!!loading}
      onClick={()=>show()}>
      {loading==="all"?<><LoaderCircle className="spin"/>Открываем…</>:all?<><EyeOff/>Скрыть все пары</>:<><Eye/>Показать все пары</>}
    </button>}
    <ErrorLine text={error}/>
    </div>
    <div className="pairs-results">
    {matches.length?<div className="pairs-list">
      <div className="pair-head" aria-hidden="true"><span>Кто дарит</span><span>Кому</span></div>
      <ul>{matches.map(giver=>{
        const name=revealed.get(giver.id);
        return <li key={giver.id}>
          <button type="button" className={"pair-row"+(name?" known":"")} aria-pressed={!!name}
            aria-label={name ? giver.name+" дарит подарок участнику "+name+". "+(all?"Скрыть все пары":"Скрыть имя") : "Показать, кому дарит "+giver.name}
            onClick={()=>show(giver.id)} disabled={!!loading}>
            <span className="pair-name"><bdi>{giver.name}</bdi>{giver.id===game.myId && <small>Это вы</small>}</span>
            <ArrowRight aria-hidden="true"/>
            <span className="pair-to" aria-live="polite">
              {loading===giver.id?<LoaderCircle className="spin"/>:name?<bdi>{name}</bdi>:<span className="pair-show"><Eye/>Показать</span>}
            </span>
          </button>
        </li>;
      })}</ul>
    </div>:<p className="empty">Такого имени в игре нет. Попробуйте написать только часть имени.</p>}
    {!!visible.length && (!all || game.count>5) && <button type="button" className="text-btn pair-hide" onClick={hide}>
      <EyeOff/>{all?"Скрыть все имена":"Скрыть имя"}
    </button>}
    </div>
    <button type="button" className="cta primary" onClick={back}>Вернуться в игру</button>
  </>;
}
