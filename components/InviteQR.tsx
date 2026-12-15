import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, ImageUp, Maximize2, MessageCircle, Minimize2, Send, Share2 } from "lucide-react";
import { encode } from "uqr";
import { invitation, canSendImage } from "@/lib/invitation";
import { invitationCard } from "@/lib/invitation-card";
import { copyText } from "@/lib/client";
import type { Game } from "@/lib/game";
import { Art, Dialog } from "./Winter";
import "./InviteQR.css";

export function InviteQR({game,close}:{game:Game;close:()=>void}) {
  const invite = useMemo(()=>invitation(game),[game]);
  const qr = useMemo(() => {
    const { data, size } = encode(invite.url, { ecc:"M", border:4 });
    const path = data.map((row,y) => row.map((dark,x) => dark ? "M"+x+" "+y+"h1v1h-1z" : "").join("")).join("");
    return { data,size,path };
  },[invite.url]);
  const [asset,setAsset]=useState<{url:string;file:File}|null>(null);
  const [failed,setFailed]=useState(false);
  const [enlarged,zoom]=useState(false);
  const [copied,setCopied]=useState(false);
  const [manual,setManual]=useState(false);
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

  async function copy() {
    setMessage("");
    const done=await copyText(invite.message);
    setCopied(done);
    setManual(!done);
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
  return <Dialog title="Приглашение" close={close}>
    <div className="invitation">
      <div className={"qr-scene"+(enlarged?" large":"")}>
        <Art kind="gift"/><Art kind="star"/>
        <button type="button" className="qr-zoom" onClick={()=>zoom(!enlarged)}
          aria-label={enlarged?"Уменьшить QR-код":"Увеличить QR-код"} aria-pressed={enlarged}>
          <svg className="qr" viewBox={"0 0 "+qr.size+" "+qr.size} role="img" aria-label="QR-код общей ссылки на игру" shapeRendering="crispEdges">
            <rect width={qr.size} height={qr.size} fill="#fff"/>
            <path fill="#061536" d={qr.path}/>
          </svg>
          <span>{enlarged?<Minimize2/>:<Maximize2/>}</span>
        </button>
        <div className="qr-code">Код игры <strong>{game.code.slice(0,3)} {game.code.slice(3)}</strong></div>
      </div>
      {local && <p className="local-warning">Тест на этом устройстве. Для приглашения с другого устройства нужен общий адрес игры.</p>}
      <h3>Отправить ссылку</h3>
      <div className="quick-share">
        <a className="via-tg" href={invite.telegram} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <Send aria-hidden="true"/> Telegram
        </a>
        <a className="via-max" href={invite.max} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <MessageCircle aria-hidden="true"/> MAX
        </a>
      </div>
      {native && <button type="button" className="cta ghost compact" disabled={sending} onClick={()=>share(false)}><Share2/>Другие приложения</button>}
      <button type="button" className="text-btn copy-invite" onClick={copy} aria-live="polite">
        {copied?<><Check/>Текст со ссылкой скопирован</>:<><Copy/>Скопировать текст со ссылкой</>}
      </button>
      {manual && <label className="copy-fallback">Выделите и скопируйте текст
        <textarea rows={5} readOnly value={invite.message} onFocus={e=>e.target.select()}/>
      </label>}
      {sendImage && <button type="button" className="cta primary compact" disabled={sending}
        onClick={()=>share(true)}><ImageUp/>Отправить QR-код</button>}
      {asset ? <a className={sendImage?"text-btn save-qr":"cta primary compact save-qr"} download={asset.file.name} href={asset.url}>
        <Download/>{sendImage?"Сохранить картинку":"Скачать QR-код"}</a> :
        <p role="status">{failed?"Картинку сохранить не удалось. Можно отправить ссылку или сделать снимок экрана.":"Готовим открытку…"}</p>}
      {message && <p role="status" className="share-help">{message}</p>}
    </div>
  </Dialog>;
}
