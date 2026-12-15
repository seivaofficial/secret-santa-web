import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, HandHeart, ImageUp, Link2, LockKeyhole, Maximize2, MessageCircle, Minimize2, Send, Share2 } from "lucide-react";
import { encode } from "uqr";
import { invitation, personalInvitation, canSendImage, type Invite } from "@/lib/invitation";
import { invitationCard } from "@/lib/invitation-card";
import { copyText } from "@/lib/client";
import type { Game, Member } from "@/lib/game";
import { Art, Dialog } from "./Winter";
import "./InviteQR.css";

export function InviteQR({game,close}:{game:Game;close:()=>void}) {
  const invite = useMemo(()=>invitation(game),[game]);
  return <Dialog title="Приглашение" close={close} className="share-dialog">
    <ShareOptions invite={invite}/>
  </Dialog>;
}

export function PersonalLink({member,game,pass,back}:{
  member:Member;game:Game;pass:()=>void;back:()=>void;
}) {
  const { title, code, date, budget, drawn } = game;
  const { name, ticket } = member;
  const invite = useMemo(()=>{
    try {return personalInvitation({title,code,date,budget,drawn},{name,ticket})}
    catch {return null}
  },[title,code,date,budget,drawn,name,ticket]);
  if (!invite) return <div className="personal-missing">
    <h1>Личная ссылка недоступна</h1>
    <p>Вернитесь в игру и проверьте список участников.</p>
    <button className="cta primary" onClick={back}>Вернуться в игру</button>
  </div>;
  return <>
    <header className="personal-title">
      <span><LockKeyhole/>Личная ссылка</span>
      <h1><bdi>{name}</bdi></h1>
    </header>
    {game.drawn && <button type="button" className="cta ghost compact pass-here" onClick={pass}>
      <HandHeart/><span>Передать телефон</span><span>Открыть конверт на этом устройстве</span>
    </button>}
    <ShareOptions invite={invite} key={member.id}/>
  </>;
}

type CopyChoice = "text" | "link";

function ShareOptions({invite}:{invite:Invite}) {
  const qr = useMemo(() => {
    const { data, size } = encode(invite.url, { ecc:"M", border:4 });
    const path = data.map((row,y) => row.map((dark,x) => dark ? "M"+x+" "+y+"h1v1h-1z" : "").join("")).join("");
    return { data,size,path };
  },[invite.url]);
  const [asset,setAsset]=useState<{url:string;file:File}|null>(null);
  const [failed,setFailed]=useState(false);
  const [enlarged,zoom]=useState(false);
  const [copied,setCopied]=useState<CopyChoice|null>(null);
  const [manual,setManual]=useState<CopyChoice|null>(null);
  const [message,setMessage]=useState("");
  const [sending,setSending]=useState(false);

  useEffect(()=>{
    let live=true, href="";
    setAsset(null);setFailed(false);
    invitationCard(invite, qr.data).then(file=>{
      if(!live)return;
      href=URL.createObjectURL(file);
      setAsset({file,url:href});
    }).catch(()=>{ if(live)setFailed(true); });
    return ()=>{live=false;if(href)URL.revokeObjectURL(href);};
  },[invite,qr]);

  useEffect(()=>{
    if(!copied) return;
    const timer=window.setTimeout(()=>setCopied(null),2600);
    return ()=>clearTimeout(timer);
  },[copied]);

  async function copy(choice:CopyChoice) {
    setMessage("");
    const done=await copyText(choice==="text"?invite.message:invite.url);
    setCopied(done?choice:null);
    setManual(done?null:choice);
  }

  async function share(image:boolean) {
    if (sending || (image && !asset)) return;
    setSending(true);setMessage("");
    try {
      // Open the OS chooser directly in the tap handler, while activation is valid.
      if (image && asset) {
        await navigator.share({files:[asset.file], title:"Тайный Санта", text:invite.message});
      } else {
        await navigator.share({title:"Тайный Санта", text:invite.text, url:invite.url});
      }
    } catch(error) {
      if ((error as Error).name !== "AbortError") {
        setMessage(image?"Сохраните картинку и прикрепите её к сообщению.":"Скопируйте текст и вставьте его в нужный чат.");
      }
    } finally { setSending(false); }
  }

  const native=typeof navigator.share==="function";
  const sendImage=!!asset && canSendImage(asset.file);
  const local=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  const personal=invite.personalName;
  return <div className="invitation">
    <section className="qr-preview">
      <div className={"qr-scene"+(enlarged?" large":"")}>
        <Art kind={personal?"letter":"gift"}/><Art kind="star"/>
        <button type="button" className="qr-zoom" onClick={()=>zoom(!enlarged)}
          aria-label={enlarged?"Уменьшить QR-код":"Увеличить QR-код"} aria-pressed={enlarged}>
          <svg className="qr" viewBox={"0 0 "+qr.size+" "+qr.size} role="img" aria-label={personal?"Личный QR-код · "+personal:"QR-код общей ссылки на игру"} shapeRendering="crispEdges">
            <rect width={qr.size} height={qr.size} fill="#fff"/>
            <path fill="#061536" d={qr.path}/>
          </svg>
          <span>{enlarged?<Minimize2/>:<Maximize2/>}</span>
        </button>
        {personal ? <div className="qr-code private-qr"><LockKeyhole/>Одноразовый вход</div> :
          <div className="qr-code">Код игры <strong>{invite.code.slice(0,3)} {invite.code.slice(3)}</strong></div>}
      </div>
      {personal && <p className="private-notice">Отправьте в личный чат. Место займёт тот, кто первым откроет приглашение.</p>}
      {local && <p className="local-warning">При локальном запуске ссылка и QR-код работают только на этом устройстве.</p>}
    </section>
    <div className="share-choices">
      <h3>{personal?"Отправить лично":"Отправить ссылку"}</h3>
      <div className="quick-share">
        <a className="via-tg" href={invite.telegram} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <Send aria-hidden="true"/> Telegram
        </a>
        <a className="via-max" href={invite.max} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <MessageCircle aria-hidden="true"/> MAX
        </a>
      </div>
      {native && <button type="button" className="cta ghost compact" disabled={sending} onClick={()=>share(false)}><Share2/>Другие приложения</button>}
      <div className="copy-options">
        <button type="button" className="text-btn copy-invite" onClick={()=>copy("text")} aria-live="polite">
          {copied==="text"?<><Check/>Текст со ссылкой скопирован</>:<><Copy/>Скопировать текст со ссылкой</>}
        </button>
        {personal && <button type="button" className="text-btn copy-invite" onClick={()=>copy("link")} aria-live="polite">
          {copied==="link"?<><Check/>Личная ссылка скопирована</>:<><Link2/>Скопировать ссылку</>}
        </button>}
      </div>
      {manual && <label className="copy-fallback">Выделите и скопируйте {manual==="text"?"текст":"ссылку"}
        <textarea rows={manual==="text"?5:3} readOnly value={manual==="text"?invite.message:invite.url} onFocus={e=>e.target.select()}/>
      </label>}
      {sendImage && <button type="button" className="cta primary compact" disabled={sending}
        onClick={()=>share(true)}><ImageUp/>Отправить QR-код</button>}
      {asset ? <a className={sendImage?"text-btn save-qr":"cta primary compact save-qr"} download={asset.file.name} href={asset.url}>
        <Download/>{sendImage?"Сохранить картинку":"Скачать QR-код"}</a> :
        <p role="status">{failed?"Картинку сохранить не удалось. Можно отправить ссылку или сделать снимок экрана.":"Готовим открытку…"}</p>}
      {message && <p role="status" className="share-help">{message}</p>}
    </div>
  </div>;
}
