'use strict';
const TrussView=(()=>{
  const paper='#fffef8',ink='#23382e',green='#145d46',soft='#52685d',grid='#dbe2d9';
  const compression='#2267ab',tension='#c04e27',neutral='#9ea9ac',accent='#7e4aa5';
  const n=x=>+x.toFixed(3);
  function fmt(x,d=3){
    if(x==null)return '—';
    if(Math.abs(x)<1e-10)return '0';
    if(Math.abs(x)>=1e5||+x.toFixed(d)===0)return x.toExponential(2);
    return String(+x.toFixed(d));
  }
  const color=f=>f===0?neutral:f>0?tension:compression;
  const txt=(x,y,t,c=ink,size=17,align='start',weight=500)=>`<text x="${n(x)}" y="${n(y)}" fill="${c}" font-size="${size}" text-anchor="${align}" font-weight="${weight}">${t}</text>`;
  const seg=(x,y,u,v,c=grid,w=1,dash='none')=>`<line x1="${n(x)}" y1="${n(y)}" x2="${n(u)}" y2="${n(v)}" stroke="${c}" stroke-width="${n(w)}" stroke-linecap="round" stroke-dasharray="${dash}"/>`;
  const rect=(x,y,w,h,c,r=0)=>`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${c}" rx="${r}"/>`;
  const dot=(x,y,r,c,stroke=ink,width=1.5)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${c}" stroke="${stroke}" stroke-width="${width}"/>`;
  const path=(d,c,w,fill='none')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" fill="${fill}"/>`;
  const svg=(w,h,desc,parts)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${desc}" font-family="Segoe UI, Microsoft YaHei, sans-serif">${rect(0,0,w,h,paper)}${parts.join('')}</svg>`;
  function bounds(a,small){
    const w=small?518:1008,left=small?39:72,right=w-left;
    const ratio=(right-left)/(a.s.span*1000);
    const bottom=Math.ceil(118+ratio*a.s.rise*1000),h=bottom+122;
    return {w,left,right,bottom,h,ratio};
  }
  function roof(a,selected,deform=true,small=false,active=true){
    const {w,left,right,h,ratio,bottom}=bounds(a,small),p=[];
    const X=j=>left+j.x*ratio,Y=j=>bottom-j.y*ratio;
    const maxLoad=Math.max(...a.loads.map(v=>Math.abs(v)),1e-9);
    for(let x=left;x<=right+1;x+=(right-left)/32)p.push(seg(x,44,x,bottom+26,'#ecf0e9'));
    for(let y=bottom;y>44;y-=(right-left)/32)p.push(seg(left,y,right,y,'#ecf0e9'));
    const status=deform&&a.maxDisp>1e-9?'位移放大 '+fmt(a.scale,1)+' 倍':'原始几何';
    p.push(txt(18,28,'节点荷载  ·  向下为正',soft,small?15:17),
      txt(w-18,28,status,accent,small?15:17,'end',600));
    // Left pin and right vertical roller.
    for(const [j,x,label,f] of [[0,left,'A',a.reaction.ay],[1,right,'B',a.reaction.by]]){
      p.push(path(`M${x} ${bottom}l-14 22h28Z`,ink,1.9,'#e6eee6'));
      const y=bottom+(j?32:23);
      if(j)for(const u of [-8,8])p.push(dot(x+u,bottom+27,4,paper));
      p.push(seg(x-19,y,x+19,y,ink,2));
      for(let k=-2;k<=2;k++)p.push(seg(x+k*7,y,x+k*7-5,y+6,soft,1));
      p.push(txt(x+(j?20:-20),bottom+68,label+'  '+(f<0?'↓ ':'↑ ')+fmt(Math.abs(f)/1000)+' kN',green,small?17:19,j?'end':'start',650));
    }
    p.push(seg(left,bottom+94,right,bottom+94,soft),seg(left,bottom+88,left,bottom+100,soft),
      seg(right,bottom+88,right,bottom+100,soft),rect(w/2-115,bottom+77,230,35,paper),
      txt(w/2,bottom+100,'跨度 '+fmt(a.s.span)+' m   ·   矢高 '+fmt(a.s.rise)+' m',ink,16,'middle',600));
    const maxForce=Math.max(1,Math.abs(a.maxForce.force));
    if(deform&&a.maxDisp>1e-9){
      for(const b of a.bars){
        const i=a.joints[b.i],j=a.joints[b.j],d=a.scale*ratio;
        p.push(seg(X(i)+i.ux*d,Y(i)-i.uy*d,X(j)+j.ux*d,Y(j)-j.uy*d,accent,small?1.5:2,'5 4'));
      }
    }
    const masks=[];
    for(const b of a.bars){
      const i=a.joints[b.i],j=a.joints[b.j],x=X(i),y=Y(i),u=X(j),v=Y(j);
      const width=(small?2.4:3.4)+(small?3.4:5.4)*Math.sqrt(Math.abs(b.force)/maxForce);
      if(b.id===selected){
        p.push(seg(x,y,u,v,ink,width+6),seg(x,y,u,v,'#ffda76',width+3.5));
      }
      p.push(seg(x,y,u,v,color(b.force),width));
      if(active)masks.push(`<g data-bar="${b.id}"><title>${b.id} ${b.type} · ${fmt(b.force/1000)} kN</title>${seg(x,y,u,v,'transparent',small?14:20)}</g>`);
    }
    for(const j of a.joints)p.push(dot(X(j),Y(j),small?3.2:4.4,paper,ink,1.7));
    for(const [i,k] of a.upper.entries()){
      const j=a.joints[k],x=X(j),y=Y(j);
      const load=a.loads[i],c=i===a.s.at?accent:green;
      const size=18+25*Math.abs(load)/maxLoad,head=y-12,tail=head-size;
      if(load){
        const ty=load>0?head:tail,h2=ty-Math.sign(load)*8;
        p.push(seg(x,tail,x,head,c,2.1),path(`M${n(x-4)} ${n(h2)}L${n(x)} ${n(ty)}L${n(x+4)} ${n(h2)}Z`,c,1,c));
      }
      if(i===a.s.at)p.push(dot(x,y-74,small?11:13,c,c));
      p.push(txt(x,y-68,i,i===a.s.at?paper:soft,small?14:16,'middle',650));
    }
    p.push(...masks);
    return svg(w,h,'温室屋架，蓝色受压，橙色受拉，灰色零力，紫色虚线为放大位移',p);
  }
  function influence(a,b,small=false,active=true){
    const w=small?518:1008,h=245,l=69,r=w-36,top=58,bot=h-52;
    const vals=b.influence,p=[];
    const low=Math.min(0,...vals),high=Math.max(0,...vals);
    const lo=low===high?-1:low,hi=low===high?1:high;
    const X=i=>l+(r-l)*i/a.s.n,Y=y=>bot-(bot-top)*(y-lo)/(hi-lo);
    p.push(txt(20,26,b.id+'   ·   轴力影响线',ink,small?17:19,'start',650),
      txt(w-18,26,'节点 '+a.s.at+'   /   系数 '+fmt(vals[a.s.at],4),accent,small?16:18,'end',600));
    for(let j=0;j<=4;j++){
      const v=lo+(hi-lo)*j/4;
      p.push(seg(l,Y(v),r,Y(v)),txt(l-12,Y(v)+5,fmt(v,3),soft,14,'end'));
    }
    p.push(seg(l,Y(0),r,Y(0),ink,1.4));
    for(let i=0;i<=a.s.n;i++){
      const x=X(i),y=Y(vals[i]),c=color(vals[i]);
      p.push(seg(x,top,x,bot,grid,1,'4 4'),seg(x,y,x,Y(0),c,small?3:5));
      if(i)p.push(seg(X(i-1),Y(vals[i-1]),x,y,green,2.4));
      if(i===a.s.at)p.push(seg(x,top-10,x,bot+8,accent,1.8,'4 4'));
      p.push(dot(x,y,i===a.s.at?6:4,i===a.s.at?accent:paper,i===a.s.at?accent:green,2));
      p.push(txt(x,bot+23,i,i===a.s.at?accent:soft,small?14:16,'middle',650));
    }
    p.push(txt((r+l)/2,h-6,'单位向下荷载所在的屋面节点',soft,14,'middle'));
    if(active){
      const width=(r-l)/a.s.n;
      for(let i=0;i<=a.s.n;i++){
        const x=X(i);
        p.push(`<g data-at="${i}"><title>节点 ${i} · ${fmt(vals[i],4)}</title>${rect(Math.max(0,x-width/2),38,width,185,'transparent')}</g>`);
      }
    }
    return svg(w,h,'所选杆件在单位向下荷载作用下的轴力影响线',p);
  }
  function sheet(a,b,deform=true){
    const {h}=bounds(a,false);
    const embed=(str,y,height)=>str.replace('<svg ',`<svg width="1008" height="${height}" y="${y}" `);
    const base=64+h,p=[txt(22,38,'TrussField',green,25,'start',750),
      txt(985,38,'蓝色受压   /   橙色受拉   /   灰色零力   /   '+(deform?'紫色虚线为放大位移':'原始几何'),soft,17,'end'),
      seg(18,53,990,53),embed(roof(a,b.id,deform,false,false),64,h),seg(18,base,990,base),
      txt(22,base+37,b.id+'   '+b.type+'   /   轴力 '+fmt(b.force/1000)+' kN   /   应力 '+fmt(b.stress)+' MPa',ink,20,'start',650),
      txt(985,base+37,'最大竖向位移 '+fmt(a.maxMove.uy)+' mm',green,18,'end',600),
      embed(influence(a,b,false,false),base+58,245),seg(18,base+315,990,base+315),
      txt(22,base+344,`左半 ${fmt(a.s.qL)} kPa   /   右半 ${fmt(a.s.qR)} kPa   /   榀距 ${fmt(a.s.pitch)} m   /   节点 ${a.s.at} 集中力 ${fmt(a.s.point)} kN   /   平面铰接教学模型`,soft,16)];
    return svg(1008,base+365,'屋架内力图与杆件影响线',p);
  }
  return {fmt,roof,influence,sheet};
})();
if(typeof module!=='undefined')module.exports=TrussView;
