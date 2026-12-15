"use client";

import { ArrowUpRight, Link2, PencilLine } from "lucide-react";
import { splitWish } from "@/lib/wish-links";
import { Art } from "./Winter";

function GiftLink({text,href,inline=false}:{text:string;href:string;inline?:boolean}) {
  // No previews or network requests to a shop until the participant taps.
  const shop=text.replace(/^https?:\/\//i,"").split(/[?#/]/)[0];
  return <a className={inline?"gift-url inline":"gift-url"} href={href}
    target="_blank" rel="noopener noreferrer nofollow ugc" referrerPolicy="no-referrer"
    title={text}>
    {!inline && <span className="link-symbol"><Link2 aria-hidden="true"/></span>}
    <span className="link-label">
      {!inline && <strong><bdi>{shop}</bdi></strong>}
      <bdi className="link-address" dir="ltr">{text}</bdi>
    </span>
    <ArrowUpRight aria-hidden="true"/>
  </a>;
}

/** A preview below the submit button keeps the textarea editable throughout. */
export function WishLinks({text}:{text:string}) {
  const links=splitWish(text).filter(part=>part.href);
  if (!links.length) return null;
  return <div className="wish-preview">
    <h3>{links.length>1?"Ссылки на подарки":"Ссылка на подарок"}</h3>
    {links.map(({text,href},i)=><GiftLink key={i} text={text} href={href!}/>)}
  </div>;
}

export function WishText({text}:{text:string}) {
  const parts=splitWish(text);
  const punctuation=/^[.,!?;:…»”’"')\]}]+/u;
  // Links on a separate line get a large button. In prose they stay right
  // where the author put them, including the surrounding punctuation.
  return <div className="wish-text">{parts.map((part,i)=>{
    if (!part.href) return parts[i-1]?.href ? part.text.replace(punctuation,"") : part.text;
    const prev=parts[i-1]?.text || "", next=parts[i+1]?.text || "";
    const inline=!!(prev.split("\n").pop()?.trim() || next.split("\n")[0].trim());
    const suffix=next.match(punctuation)?.[0];
    const link=<GiftLink key={i} text={part.text} href={part.href} inline={inline}/>;
    return suffix ? <span className="link-run" key={i}>{link}{suffix}</span> : link;
  })}</div>;
}

export function MyWish({text,edit}:{text:string;edit:()=>void}) {
  const links=splitWish(text).some(part=>part.href);
  const editButton=<button type="button" className="wish-line" onClick={edit}>
    <Art kind="letter"/><span><strong>{text?"Моё пожелание":"Что я хочу в подарок"}</strong>
      <span>{links?"Изменить пожелание":text || "Написать Санте · по желанию"}</span>
    </span><PencilLine/>
  </button>;
  return links ? <div className="linked-wish">{editButton}<WishText text={text}/></div> : editButton;
}
