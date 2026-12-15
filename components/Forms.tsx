"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, Check, Gift, LoaderCircle, Mail, PencilLine, UserRound } from "lucide-react";
import { limits, type Game, type GameRequest } from "@/lib/game";
import { isoDate, people, prettyDate } from "@/lib/client";
import { AccessHint, Details, Heading } from "./Winter";
import { WishLinks } from "./Wishes";

export type FormProps = {
  send:(q:GameRequest)=>void; busy:boolean; error:string; clear:()=>void;
};

export function ErrorLine({text}:{text:string}) {
  return text ? <div role="alert" className="error-line">{text}</div> : null;
}

export function Submit({busy,children,wait,icon}: {busy:boolean; children:ReactNode;wait:string;icon?:ReactNode}) {
  return <button type="submit" className="cta primary" disabled={busy} aria-busy={busy}>
    {busy ? <><LoaderCircle className="spin"/>{wait}</> : <>{icon}{children}</>}
  </button>;
}

function Name({value,set}:{value:string;set:(s:string)=>void}) {
  return <label className="field">
    <span>Ваше имя в игре</span>
    <span className="input-box"><UserRound/><input value={value} name="name" placeholder="Например, Марина"
      onChange={e=>set(e.target.value)} maxLength={limits.name} autoComplete="given-name" required/></span>
  </label>;
}

export function Settings({game,initialName,send,busy,error,clear,cancel}: FormProps & {
  game?:Game;initialName:string;cancel:()=>void;
}) {
  const [name,setName] = useState(initialName);
  const [date,setDate] = useState(game?.date ?? isoDate().slice(0,4)+"-12-31");
  const [amount,setAmount] = useState(game?.budget?.toString() ?? "");
  const [title,setTitle] = useState(game?.title ?? "Семейный Новый год");
  const [local,setLocal] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!game && !name.trim()) return setLocal("Напишите, как вас зовут.");
    if (!title.trim()) return setLocal("Напишите название игры.");
    if (!date || date < isoDate()) return setLocal("Выберите сегодняшнюю или более позднюю дату.");
    if (amount && (!/^\d+$/.test(amount) || +amount < 1 || +amount > limits.budget))
      return setLocal("Укажите сумму от 1 до 1 000 000 ₽ или оставьте поле пустым.");
    const common = {date,budget:amount?Number(amount):null,title:title.trim()};
    send(game ? {action:"edit",code:game.code,version:game.version,...common} : {action:"create",name:name.trim(),...common});
  }
  return <>
    <div className="form-intro">
      <Heading title={game?<>Настройки <span>игры</span></>:<>Новая <span>игра</span></>}
        kind="hat" sub={game?"Участники увидят изменения в игре.":"Вы тоже участвуете в обмене подарками."}/>
      {!game && <AccessHint/>}
    </div>
    <form className="fields" onSubmit={submit} onChange={()=>{clear();setLocal("")}} noValidate>
      {!game && <Name value={name} set={setName}/>}
      <label className="field">
        <span>Название игры</span>
        <span className="input-box"><Gift/><input name="title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Семейный Новый год" maxLength={limits.title} required/></span>
      </label>
      <label className="field">
        <span>Когда дарим подарки</span>
        <span className="input-box date-box"><CalendarDays/>
          <span aria-hidden="true">{prettyDate(date,true)}</span>
          <input name="date" aria-label="Когда дарим подарки" type="date" lang="ru" value={date} min={isoDate()} max="9999-12-31"
            onChange={e=>setDate(e.target.value)} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}} required/>
        </span>
      </label>
      <label className="field">
        <span>Бюджет на подарок <small>· по желанию</small></span>
        <span className="input-box money">{amount && <span>до</span>}<input name="budget" inputMode="numeric" value={amount}
          onChange={e=>setAmount(e.target.value.replace(/\s|₽/g,""))} placeholder="Без лимита" maxLength={12} aria-label="Бюджет на подарок в рублях"/><span>₽</span></span>
      </label>
      <ErrorLine text={local || error}/>
      <Submit busy={busy} wait={game?"Сохраняем…":"Создаём…"} icon={game?<Check/>:<Gift/>}>{game?"Сохранить":"Создать игру"}</Submit>
    </form>
    {game && <button className="text-btn caution" onClick={cancel} disabled={busy}>Отменить игру</button>}
  </>;
}

export function CodeEntry({send,busy,error,clear,initial=""}: FormProps & {initial?:string}) {
  const [code,setCode] = useState(initial);
  const [local,setLocal] = useState("");
  return <>
    <Heading title={<>Вход <span>по коду</span></>} kind="letter" sub="Введите шесть цифр из приглашения. Код можно узнать у организатора."/>
    <form className="fields" noValidate onSubmit={e=>{
      e.preventDefault();
      if(code.length !== 6) setLocal("В коде должно быть 6 цифр.");
      else send({action:"get",code});
    }}>
      <label className="field">
        <span className="sr-only">Код игры</span>
        <input name="code" className="code-input" value={code} onChange={e=>{
          setCode(e.target.value.replace(/\D/g,"").slice(0,6));clear();setLocal("");
        }} inputMode="numeric" enterKeyHint="go" autoComplete="off" pattern="[0-9]*" placeholder="000000" required/>
      </label>
      <ErrorLine text={local||error}/>
      <Submit busy={busy} wait="Ищем игру…">Найти игру</Submit>
    </form>
  </>;
}

export function WishBox({value,change,autoFocus=false}:{value:string;change:(s:string)=>void;autoFocus?:boolean}) {
  const id = useId();
  return <label className="field wish-field">
    <span className="sr-only" id={id}>Пожелания к подарку</span>
    <textarea name="wish" rows={5} value={value} autoFocus={autoFocus} aria-labelledby={id} aria-describedby={id+"-count"} onChange={e=>change(e.target.value)} maxLength={limits.wish}
      placeholder="Например, люблю книги о путешествиях, тёплые шарфы и чай с бергамотом."/>
    <small className="char-count" id={id+"-count"}>{value.length} / {limits.wish}</small>
  </label>;
}

export function Invitation({game,initialName,send,busy,error,clear,home}:FormProps & {
  game:Game;initialName:string;home:()=>void
}) {
  const [name,setName] = useState(initialName);
  const [wish,setWish] = useState("");
  const [writing,setWriting] = useState(false);
  const [local,setLocal] = useState("");
  if (game.drawn || game.count >= limits.members) return <div className="invite-ended">
    <Heading kind="cabin" title={game.drawn?"Жеребьёвка уже прошла":"Все места заняты"}
      sub={game.drawn?"Если вы уже участвуете, откройте «Мои игры» в том браузере, где вошли в игру.":"В этой игре уже 100 человек. Можно создать ещё одну игру."}/>
    <button className="cta primary" onClick={home}>На главную</button>
  </div>;
  return <>
    <div className="form-intro">
      <Heading title="Вас приглашают!" kind="letter"/>
      <div className="invite-note">
        <h2>{game.title}</h2>
        <p>Организатор — <bdi>{game.hostName}</bdi></p>
        <Details game={game}/>
        <p>Уже в игре · {people(game.count)}</p>
      </div>
      <AccessHint code={game.code}/>
    </div>
    <form className="fields" onSubmit={e=>{
      e.preventDefault();
      if(!name.trim()) return setLocal("Напишите, как вас зовут.");
      send({action:"join",code:game.code,name:name.trim(),wish});
    }} noValidate onChange={()=>{setLocal("");clear()}}>
      <Name value={name} set={setName}/>
      {writing ? <WishBox value={wish} change={setWish} autoFocus/> :
        <button type="button" className="text-btn left" onClick={()=>setWriting(true)}><PencilLine/>Письмо Санте <small>· по желанию</small></button>}
      <ErrorLine text={local||error}/>
      <Submit busy={busy} wait="Добавляем вас…" icon={<Gift/>}>Участвовать</Submit>
      {writing && <WishLinks text={wish}/>}
    </form>
  </>;
}

export function WishEditor({game,send,busy,error,clear}:FormProps & {game:Game}) {
  const [wish,setWish] = useState(game.wish);
  return <>
    <Heading kind="letter" title={<>Письмо <span>Санте</span></>} sub="Напишите, что хотите в подарок. Можно добавить ссылки на товары."/>
    <form className="fields" onSubmit={e=>{e.preventDefault();send({action:"wish",code:game.code,wish})}}>
      <WishBox value={wish} change={s=>{setWish(s);clear()}}/>
      <ErrorLine text={error}/>
      <Submit busy={busy} wait="Сохраняем…" icon={<Mail/>}>{!wish.trim() && game.wish?"Убрать пожелание":"Сохранить пожелание"}</Submit>
      <WishLinks text={wish}/>
    </form>
    <p className="hint center">Можно изменить в любой момент.</p>
  </>;
}
