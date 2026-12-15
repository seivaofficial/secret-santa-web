"use client";

import { useState } from "react";
import { Check, PencilLine, UserRound, UserRoundPlus } from "lucide-react";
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
    <Heading title={member?<>Изменить <span>данные</span></>:<>Новый <span>участник</span></>} kind="hat"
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
    <p className="hint center">Можно отправить участнику личную ссылку или дать ему открыть подарок на вашем устройстве после жеребьёвки.</p>
  </>;
}
