import type { Invite } from "./invitation";

function artwork(name:string) {
  const image = new Image();
  image.src="/art/"+name+".webp";
  return image.decode().then(()=>image).catch(()=>null);
}

// Render once on the sender's device so a later share tap can run synchronously.
// Only the public game URL goes into the QR code. No names or account keys.
export async function invitationCard(invite:Invite, cells:boolean[][]):Promise<File> {
  const canvas = document.createElement("canvas");
  const w=1080, h=1440, mid=w/2;
  canvas.width=w; canvas.height=h;
  const context=canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  const ctx=context;
  const [village,gift] = await Promise.all([
    artwork("village"),artwork("gift"),
    document.fonts?.load("1000 90px Nunito", "Тайный Санта").catch(()=>{}),
    document.fonts?.load("600 42px Onest", "Код игры 123").catch(()=>{})
  ]);
  const bg=ctx.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,"#061541");bg.addColorStop(1,"#114591");
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,w,h);
  if (village) {
    const width=village.naturalWidth*h/village.naturalHeight;
    ctx.drawImage(village,(w-width)/2,0,width,h);
  }
  const glow=ctx.createRadialGradient(mid,146,8,mid,146,210);
  glow.addColorStop(0,"rgba(255,189,76,.46)");
  glow.addColorStop(1,"rgba(255,189,76,0)");
  ctx.fillStyle=glow;ctx.fillRect(0,0,w,410);
  function box(x:number,y:number,width:number,height:number,r:number){
    ctx.beginPath();
    ctx.moveTo(x+r,y);
    ctx.arcTo(x+width,y,x+width,y+height,r);
    ctx.arcTo(x+width,y+height,x,y+height,r);
    ctx.arcTo(x,y+height,x,y,r);
    ctx.arcTo(x,y,x+width,y,r);
    ctx.closePath();
  }
  box(29,29,w-58,h-58,58);
  ctx.lineWidth=3;ctx.strokeStyle="rgba(255,222,150,.65)";ctx.stroke();
  function star(x:number,y:number,r:number) {
    ctx.beginPath();
    for (let i=0;i<8;i++){
      const a=i*Math.PI/4, d=i%2?r*.29:r;
      ctx.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d*1.35);
    }
    ctx.closePath();ctx.fillStyle="#ffdf91";ctx.fill();
  }
  for(const [x,y,r] of [[341,132,12],[382,86,5],[692,179,9],[729,116,14],[126,600,20],[176,695,10],[961,932,17],[891,996,8],[130,1065,9],[939,540,8]])star(x,y,r);
  if(gift) ctx.drawImage(gift,423,34,234,234);
  else star(mid,145,55);
  ctx.textAlign="center";ctx.textBaseline="middle";
  function label(text:string,y:number,font:string,color:string,width=950){
    ctx.font=font;ctx.fillStyle=color;ctx.fillText(text,mid,y,width);
  }
  const gold="#ffdc75", white="#ffffff", pale="#deedff";
  ctx.font="1000 92px Nunito, sans-serif";
  const first="Тайный ", second="Санта";
  const start=(w-ctx.measureText(first+second).width)/2;
  ctx.textAlign="left";ctx.fillStyle=white;ctx.fillText(first,start,304);
  ctx.fillStyle=gold;ctx.fillText(second,start+ctx.measureText(first).width,304);
  ctx.textAlign="center";
  // Fit long family names on two lines without changing the invitation text.
  ctx.font="600 42px Onest, sans-serif";
  const chars=Array.from(invite.title);
  if (ctx.measureText(invite.title).width > 924) {
    const m=Math.ceil(chars.length/2);
    const split=chars.findIndex((c,i)=>c===" " && i>=m-4 && i<=m+5);
    const cut=split<0?m:split;
    label(chars.slice(0,cut).join("").trim(),379,"600 36px Onest, sans-serif",white,915);
    label(chars.slice(cut).join("").trim(),421,"600 36px Onest, sans-serif",white,915);
  } else label(invite.title,398,"600 42px Onest, sans-serif",white);
  label(invite.details,476,"500 36px Onest, sans-serif",pale);
  const scale=Math.floor(570/cells.length), side=scale*cells.length;
  const left=Math.floor((w-side)/2), top=526;
  box(left-6,top-6,side+12,side+12,36);
  ctx.fillStyle=white;ctx.fill();
  ctx.fillStyle="#07183c";
  cells.forEach((row,y)=>row.forEach((dark,x)=>{
    if(dark)ctx.fillRect(left+x*scale,top+y*scale,scale,scale);
  }));
  label("Наведите камеру телефона на QR-код",1136,"500 36px Onest, sans-serif",white);
  label("Код игры  "+invite.code.slice(0,3)+" "+invite.code.slice(3),1218,"900 58px Nunito, sans-serif",gold);
  label(new URL(invite.url).host,1294,"600 34px Onest, sans-serif",white,870);
  const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/png"));
  if(!blob)throw new Error("png");
  return new File([blob],"secret-santa.png",{type:"image/png"});
}
