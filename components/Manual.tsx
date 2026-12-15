"use client";

import { useState } from "react";
import { Check, Copy, HandHeart, Mail, PencilLine, Share2, UserRound, UserRoundPlus } from "lucide-react";
import { limits, type Game, type Member } from "@/lib/game";
import { ErrorLine, Submit, WishBox, type FormProps } from "./Forms";
import { Heading } from "./Winter";
import { WishLinks } from "./Wishes";

export function ManualEditor({member,game,busy,send,error,clear}: FormProps & {game:Game;member?:Member}) {
  const [name,setName] = useState(member?.name ?? "");
  const [wish,setWish] = useState(member?.manualWish ?? "");
  const [writing,setWriting] = useState(!!member?.manualWish);
  const [warning,setWarning] = useState("");
  return <>
    <Heading title={member?"Изменить данные":"Новый участник"} kind="hat"
      sub={member?"Изменения появятся в списке сразу.":"Достаточно имени. Так можно добавить даже тех, у кого нет своего телефона."}/>
    <form className="fields" onSubmit={e=>{
      e.preventDefault();
      if (!name.trim()) return setWarning("Напишите имя участника.");
      const input = {name:name.trim(),wish,code:game.code};
      send(member ? {action:"editManual",memberId:member.id,...input} : {action:"add",...input});
    }} noValidate onChange={()=>{setWarning("");clear()}}>
      <label className="field">
        <span>Имя участника</span>
        <span className="input-box"><UserRound/><input name="name" autoComplete="off" placeholder="Например, Бабушка Лена"
          value={name} onChange={e=>setName(e.target.value)} maxLength={limits.name} required/></span>
      </label>
      {writing ? <div className="manual-idea">
        <p>Что подарить <small>· по желанию</small></p>
        <WishBox value={wish} change={setWish} autoFocus={!member?.manualWish}/>
      </div> :
        <button type="button" className="text-btn left" onClick={()=>setWriting(true)}><PencilLine/>Добавить пожелание</button>}
      <ErrorLine text={warning||error}/>
      <Submit busy={busy} wait={member?"Сохраняем…":"Добавляем…"} icon={member?<Check/>:<UserRoundPlus/>}>
        {member?"Сохранить":"Добавить в игру"}
      </Submit>
      {writing && <WishLinks text={wish}/>}
    </form>
    <p className="hint center">Отправьте участнику личную ссылку или дайте ему открыть подарок на вашем телефоне после жеребьёвки.</p>
  </>;
}

export function PersonalLink({member,drawn,send,copy,pass}:{
  member:Member;drawn:boolean;send:()=>void;copy:()=>void;pass:()=>void;
}) {
  return <>
    <Heading kind="letter" title={<bdi>{member.name}</bdi>}
      sub={drawn?"Как передать секретное имя?":"Этот участник уже в игре. По личной ссылке он сможет сам написать пожелание и узнать результат."}/>
    <div className="personal-options">
      <div>
        <h2><Mail/>Личная ссылка</h2>
        <p>Отправьте ссылку только этому человеку. Вход сохранится в том браузере, где её откроют впервые.</p>
        <button className="cta primary" onClick={send}><Share2/>Отправить лично</button>
        <button className="text-btn" onClick={copy}><Copy/>Скопировать ссылку</button>
      </div>
      {drawn && <div>
        <h2><HandHeart/>Если вы рядом</h2>
        <p>Передайте телефон с закрытым конвертом. Участник сам нажмёт «Узнать имя».</p>
        <button className="cta ghost" onClick={pass}>Передать телефон</button>
      </div>}
    </div>
  </>;
}
