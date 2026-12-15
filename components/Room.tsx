"use client";

import { useEffect, useState } from "react";
import { Check, Copy, EyeOff, Gift, LoaderCircle, LogOut, Mail, PencilLine, Share2, Settings2, UserMinus, UsersRound, WandSparkles } from "lucide-react";
import { ChevronDown, ChevronRight, MailOpen, Search, UserRoundPlus } from "lucide-react";
import { limits, type Game, type GameRequest, type GameSummary, type Member, type Recipient } from "@/lib/game";
import { people, prettyDate } from "@/lib/client";
import { Art, Details, Dialog, Heading, standalone } from "./Winter";
import { ErrorLine } from "./Forms";
import Present from "./Present";
import { MyWish, WishText } from "./Wishes";

export type Confirm = {action:"cancel"|"draw"|"leave"} | {action:"remove";member:Member};
type Props = {
  game:Game;busy:boolean;error:string;
  confirm:(action:Confirm)=>void;
  edit:()=>void;wish:()=>void;pairs:()=>void;
  manual:(member?:Member)=>void; personal:(member:Member)=>void;
  qr:()=>void;
  addedId?:string;
  send:(q:GameRequest)=>void;
  share:()=>void;
  copy:()=>void;
  recipient:Recipient|null;hide:()=>void;
  pending:boolean;
};

export function MyGames({list,loading,error,retry,open,create,join}:{
  list: GameSummary[];loading:boolean;error:string;retry:()=>void;open:(code:string)=>void;create:()=>void;join:()=>void;
}) {
  return <>
    <div className="games-heading"><Heading title="Мои игры" kind="cabin"/></div>
    <div className="game-collection">
    {loading && !list.length ? <p role="status" className="activity"><LoaderCircle className="spin"/>Ищем ваши игры…</p> :
    error ? <><ErrorLine text={error}/><button className="cta ghost" onClick={retry}>Попробовать ещё раз</button></> :
    list.length ? <div className="games">
      {list.map(g=><button type="button" className="game-item" key={g.code} onClick={()=>open(g.code)}>
        <Art kind={g.drawn?"gift":"tree"}/>
        <span><strong>{g.title}</strong>
          <span className="saved-info">{prettyDate(g.date)} · {people(g.count)}</span>
          <span className="status">{g.drawn?"Узнать, кому дарить":g.isHost?"Вы организатор":"Ждём жеребьёвку"}</span>
        </span><ChevronRight aria-hidden="true"/>
      </button>)}
    </div> : <p className="empty">Здесь пока нет игр. Если вы уже участвуете, откройте «Тайного Санту» там, где вошли в игру впервые.</p>}
    </div>
    <div className="games-actions">
      <button className="cta primary" onClick={create}><Gift/>Создать игру</button>
      <button className="text-btn" onClick={join}><MailOpen/>Войти по коду</button>
    </div>
  </>;
}

function Roster({game,busy,confirm,manual,personal,addedId,filter,setFilter}:Pick<Props,"game"|"busy"|"confirm"|"manual"|"personal"|"addedId"> & {
  filter:string; setFilter:(text:string)=>void;
}) {
  const allowAdd=game.isHost && !game.drawn && game.count<limits.members;
  const search=game.count>7;
  const normalize=(name:string)=>name.trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е");
  const query=search?normalize(filter):"";
  const matches=game.members.filter(person=>normalize(person.name).includes(query));
  return <div className="roster" id="roster">
    <div className="roster-top">
      <h2><UsersRound/>Участники <span>{game.count}</span></h2>
      {allowAdd && <button className="add-here" disabled={busy} onClick={()=>manual()}><UserRoundPlus/>Добавить вручную</button>}
    </div>
    {search && <label className="field roster-filter">
      <span className="input-box"><Search/><input type="search" aria-label="Найти участника" placeholder="Найти участника"
        autoComplete="off" value={filter} onChange={e=>setFilter(e.target.value)}/></span>
    </label>}
    {game.drawn && game.members.some(m=>m.manual) && <p className="manual-help">Тем, кого вы добавили вручную, передайте результат лично.</p>}
    <ul>
      {matches.map((person,i)=><li key={person.id} id={"member-"+person.id} className={person.manual?"has-tools"+(addedId===person.id?" just-added":""):""}>
        <span aria-hidden="true" className={"avatar av"+(i%5)}>{Array.from(person.name)[0].toLocaleUpperCase("ru-RU")}</span>
        <span className="person"><bdi>{person.name}</bdi>{person.id===game.myId && <span> · Вы</span>}
          {person.isHost && <small>Организатор</small>}
          {person.manual && (addedId===person.id?<small role="status">✓ Уже в игре</small>:<small>Добавлен вручную</small>)}
        </span>
        {!game.drawn && game.isHost && !person.isHost &&
          <button className="remove" aria-label={"Убрать участника "+person.name} title="Убрать из игры" disabled={busy}
            onClick={()=>confirm({action:"remove",member:person})}><UserMinus/></button>}
        {person.manual && <div className="personal-tools">
          {!game.drawn && <button type="button" disabled={busy} onClick={()=>manual(person)}
            aria-label={"Изменить данные участника "+person.name} title="Изменить данные"><PencilLine/><span>Изменить</span></button>}
          <button type="button" disabled={busy} className={game.drawn?"hand-off":""} onClick={()=>personal(person)}
            aria-label={(game.drawn?"Передать результат":"Личная ссылка")+" · "+person.name}>
            <Mail/>{game.drawn?"Передать результат":"Личная ссылка"}</button>
        </div>}
      </li>)}
    </ul>
    {!matches.length && <p className="no-match">Такого имени в списке нет. Попробуйте ввести часть имени.</p>}
    {allowAdd && game.count===1 && <div className="waiting-guests">
      <Art kind="gift"/>
      <p>Здесь появятся ваши близкие, когда откроют приглашение и нажмут «Участвовать».</p>
    </div>}
    {allowAdd && game.count>=3 &&
      <button className="text-btn manual-cta" disabled={busy} onClick={()=>manual()}><UserRoundPlus/>Добавить участника</button>}
  </div>;
}

export function Surprise({recipient,game,send,busy,hide,error,member}:Pick<Props,"recipient"|"game"|"send"|"busy"|"hide"|"error"> & {member?:Member}) {
  const [shown,setShown] = useState(false);
  useEffect(()=>{
    if (!recipient) { setShown(false);return; }
    const t = setTimeout(()=>setShown(true),window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 550);
    return ()=>clearTimeout(t);
  },[recipient]);
  const reveal = ()=>send(member ? {action:"envelope",code:game.code,memberId:member.id} : {action:"reveal",code:game.code});
  return <div className={"surprise"+(recipient?" opened":"")}>
    <button aria-label={recipient?"Подарок открыт":"Открыть подарок"} className="present" disabled={busy || !!recipient} onClick={reveal}>
      <Present opened={!!recipient} />
    </button>
    {recipient ?
      <div aria-live="polite" className={shown?"appear":"waiting"}>
        {shown && <>
          <p className="eyebrow">Ваш подарок получит</p>
          <h1 className="recipient"><bdi>{recipient.name}</bdi></h1>
          <div className="message">
            <h3><Mail/>Пожелания к подарку</h3>
            {recipient.wish ? <WishText text={recipient.wish}/> : <p>Пожеланий пока нет. Выберите сюрприз на свой вкус!</p>}
          </div>
          <Details game={game}/>
          <button className="cta primary" onClick={hide}><EyeOff/>Скрыть имя</button>
        </>}
      </div> :
      <div className="gift-intro">
        {member && <p className="envelope-for">Личный конверт<br/><bdi>{member.name}</bdi></p>}
        <h1>Кому вы дарите?</h1>
        <p className="hint">{member?"Откройте конверт, когда будете готовы. Запомните имя, затем скройте его.":"Загляните в подарок. Сохраните имя в тайне."}</p>
        <ErrorLine text={error}/>
        <button className="cta primary" onClick={reveal} disabled={busy}>{busy ? <LoaderCircle className="spin"/> : <Gift/>}{busy?"Открываем…":"Узнать имя"}</button>
      </div>}
  </div>;
}

function Delivery({game,share,busy,reset}:Pick<Props,"game"|"share"|"busy"> & {reset:()=>void}) {
  const manual = game.members.filter(m=>m.manual);
  function showEnvelopes() {
    reset();
    requestAnimationFrame(()=>{
      const first = document.getElementById("member-"+manual[0].id);
      first?.querySelector<HTMLButtonElement>(".hand-off")?.focus({preventScroll:true});
      first?.scrollIntoView({block:"center"});
    });
  }
  return <div className="draw-share">
    <p>Скажите близким, что пора открывать подарки. Имена останутся в игре.</p>
    <button type="button" disabled={busy} className="cta ghost compact" onClick={share}><Share2/>Сообщить в чате</button>
    {!!manual.length && <button type="button" disabled={busy} className="text-btn" onClick={showEnvelopes}>
      <ChevronDown/>Личные конверты · {manual.length}
    </button>}
  </div>;
}

export function Room(props:Props) {
  const [filter,setFilter]=useState("");
  const {game,busy,error,confirm,share,copy,edit,wish,recipient,pending,manual} = props;
  const canDraw = game.count >= limits.minMembers;
  const owner = game.isHost;
  const code = game.code.slice(0,3)+" "+game.code.slice(3);
  const canInvite = game.count < limits.members;
  return <div className={"room-layout"+(game.drawn?" drawn":"")+(recipient?" showing":"")}>
    {!recipient && <div className="room-banner">
      <div className="room-title">
        <Heading kind={game.drawn?"cabin":owner?"tree":"letter"} title={game.title}/>
        <Details game={game}/>
      </div>
      {!game.drawn && (owner ?
        <button className="text-btn room-menu" onClick={edit}><Settings2/>Настройки игры</button> :
        <button className="text-btn room-menu" disabled={busy} onClick={()=>confirm({action:"leave"})}><LogOut/>Выйти из игры</button>)}
    </div>}
    <div className="room-main" key="main">
      {game.drawn ? <Surprise {...props}/> : owner ?
        <div className="invite-area">
          <h2>{canDraw?"Жеребьёвка":"Пригласите близких"}</h2>
          <p className="hint">{!canInvite?"Все места заняты. Можно начинать жеребьёвку.":canDraw?"Проверьте список. После жеребьёвки добавить участников не получится.":game.count===1?"Для жеребьёвки нужны ещё два человека.":"Для жеребьёвки нужен ещё один человек."}</p>
          {canDraw && <button className="cta primary" onClick={()=>confirm({action:"draw"})} disabled={busy}><WandSparkles/>Провести жеребьёвку</button>}
          {canInvite && <>
            <button type="button" className={canDraw?"cta ghost compact":"cta primary"} aria-haspopup="dialog" disabled={busy}
              onClick={props.qr}><Share2/>Отправить приглашение</button>
            <button type="button" disabled={busy} className={(canDraw?"text-btn manual-cta":"cta ghost compact")+" add-above"}
              onClick={()=>manual()}><UserRoundPlus/>Добавить вручную</button>
            <div className="code-line">
              <div>Код игры<strong>{code}</strong></div>
              <button type="button" disabled={busy} onClick={copy} aria-label="Копировать ссылку на игру"><Copy/>Копировать ссылку</button>
            </div>
          </>}
        </div> : <div className="waiting-note">
          <h2><Check/>Вы в игре!</h2>
          <p>После жеребьёвки здесь появится подарок. Пока игра открыта, страница обновляется сама.</p>
          <p>Можно вернуться позже. Откройте <strong>«Мои игры»</strong> {standalone()?"в этом приложении":"в этом же браузере"}.</p>
        </div>}
      {!recipient && <>
        {pending && <p className="pending" role="status">Связь прервалась. Как только она вернётся, игра обновится сама.</p>}
        {!game.drawn && <ErrorLine text={error}/>}
        <MyWish text={game.wish} edit={wish}/>
      </>}
    </div>
    {!recipient && <div className="room-people">
      {game.drawn && (owner ? <div className="draw-actions">
        <button type="button" disabled={busy} onClick={props.pairs} className="pairs-entry">
          <Art kind="star"/>
          <span><strong>Кто кому дарит</strong><small>Только для организатора</small></span><ChevronRight/>
        </button>
        <Delivery game={game} share={share} busy={busy} reset={()=>setFilter("")}/>
      </div> : <p className="hint center guest-help">Если нужна подсказка, организатор может посмотреть пары.</p>)}
      <Roster {...props} filter={filter} setFilter={setFilter}/>
    </div>}
  </div>;
}

export function Confirmation({choice,game,close,send,busy,error}:{
  choice:Confirm;game:Game;close:()=>void;send:Props["send"];busy:boolean;error:string;
}) {
  const {code,version}=game;
  const info = {
    draw:{title:"Все собрались?",body:"Санта распределит подарки один раз. Потом изменить список уже не получится.",button:"Да, провести жеребьёвку",back:"Ещё не все"},
    cancel:{title:"Отменить игру?",body:"Игра «"+game.title+"» исчезнет у всех участников. Восстановить её не получится.",button:"Да, отменить игру",back:"Оставить игру"},
    remove:{title:"Убрать из игры?",body:choice.action==="remove" && choice.member.manual ? "Запись «"+choice.member.name+"» и пожелание будут удалены. Личная ссылка перестанет работать.":(choice.action==="remove"?choice.member.name:"")+" больше не участвует в обмене, но сможет вернуться по приглашению до жеребьёвки.",button:"Убрать участника",back:"Оставить в игре"},
    leave:{title:"Выйти из игры?",body:"Ваше пожелание удалится. До жеребьёвки можно вернуться по ссылке или коду.",button:"Да, выйти",back:"Остаться в игре"}
  }[choice.action];
  return <Dialog close={close} title={info.title}>
    {choice.action==="draw" && <div className="check-roster"><strong>{people(game.count)}</strong><p>{game.members.map(m=>m.name).join(", ")}</p></div>}
    <p>{info.body}</p>
    {choice.action==="draw" && game.members.some(m=>m.manual) && <p>Тем, кого вы добавили вручную, передайте личную ссылку или телефон с конвертом.</p>}
    <ErrorLine text={error}/>
    <button className="cta primary" disabled={busy} onClick={()=>{
      if(choice.action==="remove") send({action:"remove",code,memberId:choice.member.id});
      else if(choice.action==="leave") send({action:"leave",code});
      else send({action:choice.action,code,version});
    }}>{busy?<><LoaderCircle className="spin"/>Минутку…</>:info.button}</button>
    <button className="text-btn" onClick={close} disabled={busy}>{info.back}</button>
  </Dialog>;
}
