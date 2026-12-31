'use strict';
(()=>{
  const $=id=>document.getElementById(id),T=Truss,G=TrussView,f=G.fmt;
  const text=(id,v)=>{$(id).textContent=v};
  const ids=['span','rise','pitch','E','cd','ct','wd','wt','qL','qR','point'];
  let a,selected='D3',compact=false,version=0;
  const member=()=>a.bars.find(b=>b.id===selected);
  const yPeak=v=>f(v.maxMove.uy);
  function rebuildAt(position){
    const n=+$('n').value;
    $('at').replaceChildren();
    for(let i=0;i<=n;i++)$('at').add(new Option(i+(i===n/2?' · 屋脊':''),i));
    $('at').value=position;
  }
  function set(s){
    for(const k of [...ids,'n','pattern'])$(k).value=s[k];
    rebuildAt(s.at);update();
  }
  function form(){
    const s=Object.fromEntries(ids.map(k=>[k,$(k).valueAsNumber]));
    return {...s,n:+$('n').value,at:+$('at').value,pattern:$('pattern').value};
  }
  function draw(){
    if(!a)return;
    compact=$('roof').clientWidth<635;
    $('roof').innerHTML=G.roof(a,selected,$('deform').checked,compact);
    $('influence').innerHTML=G.influence(a,member(),compact);
  }
  function selectMember(id){
    selected=id;
    const b=member();
    $('member').value=id;
    text('memberSummary',`${b.id} 连接 ${a.joints[b.i].name} 和 ${a.joints[b.j].name}，长 ${f(b.length,2)} mm。${b.force===0?'当前为零力杆。':b.force>0?'当前受拉。':'当前受压，压力比为 '+f(b.ratio,4)+'。'}`);
    text('force',f(b.force/1000));text('stress',f(b.stress));text('delta',f(b.delta,5));text('euler',f(b.euler/1000));
    const ex=T.extremes(b),at=a.s.at;
    const effect=b.influence[at]*a.s.point;
    text('why',`屋面分布荷载贡献 ${f(b.baseline/1000)} kN。节点 ${at} 处的 ${f(a.s.point)} kN 集中力使轴力变化 ${f(effect)} kN，合计 ${f(b.force/1000)} kN。`);
    for(const k of ['low','high']){
      const i=ex[k];
      text(k,(k==='low'?'最小':'最大')+'轴力 '+f(b.envelope[i]/1000)+' kN · 节点 '+i);
      $(k).disabled=ex.low===ex.high||i===at;
      $(k).onclick=()=>move(i);
    }
    draw();
  }
  function move(i){
    $('at').value=i;update();
  }
  function display(other){
    const s=a.s;
    text('total',f(a.sum/1000));text('peak',f(Math.abs(a.maxForce.force)/1000));
    text('maxU',yPeak(a));text('ratio',f(a.worst?.ratio,4));
    const near=(x,y)=>Math.abs(x-y)<1e-7;
    const tied=a.joints.filter(j=>near(Math.abs(j.uy),Math.abs(a.maxMove.uy))).map(j=>j.name);
    const ids=a.bars.filter(b=>near(Math.abs(b.force),Math.abs(a.maxForce.force))).map(b=>b.id);
    text('extremes',(a.maxForce.force?`轴力绝对值最大的是 ${ids.join('、')}，竖向位移绝对值最大的是 ${tied.join('、')}。`:'当前杆件均无轴力。')+
      (a.worst?'压力比最大的杆件之一为 '+a.worst.id+'。':''));
    const notes=[];
    if(a.reaction.ay<0||a.reaction.by<0)notes.push('支座出现向下的反力，模型假定支座能抗拔。只承压的支座可能脱离。');
    if(a.worst?.ratio>=1)notes.push('有压杆达到或超过理想欧拉力，线性解仅供观察。');
    if(a.maxDisp>.02*s.span*1000)notes.push('位移超过跨度的 2%，请注意小变形假设。这是显示提示，非规范限值。');
    text('notice',notes.join(' '));
    text('count',a.joints.length+' 个节点 · '+a.bars.length+' 根杆');
    const table=$('compare');table.replaceChildren();
    for(const v of s.pattern==='pratt'?[a,other]:[other,a]){
      const tr=table.insertRow(),key=v.s.pattern;
      tr.className=v===a?'here':'';
      const side=key==='pratt'?'下倾':'上倾',button=document.createElement('button');
      button.className='link';
      button.textContent=side+(v===a?' · 当前':'');
      button.onclick=()=>{$('pattern').value=key;update()};
      tr.insertCell().append(button);
      const vals=[v.maxForce.force?v.maxForce.id+' · '+f(Math.abs(v.maxForce.force)/1000):'0',
        v.maxDisp?v.maxMove.name+' · '+yPeak(v):'0',v.worst?v.worst.id+' · '+f(v.worst.ratio,4):'—'];
      for(const [j,z] of vals.entries()){
        const cell=tr.insertCell();
        cell.dataset.label=['最大绝对轴力 / kN','竖向位移极值 / mm','最大压力比'][j];
        cell.textContent=z;
      }
    }
    text('balance',`并列极值各列一例。自由度最大残差 ${a.residual.toExponential(2)} N，竖向力平衡差 ${Math.abs(a.balance.vertical).toExponential(2)} N，力矩平衡差 ${(Math.abs(a.balance.moment)/1000).toExponential(2)} N·m。`);
    $('member').replaceChildren();
    for(const b of a.bars)$('member').add(new Option(b.id+' · '+b.type,b.id));
    selectMember(member()?selected:a.maxForce.id);
  }
  function update(){
    let other;
    try{
      const s=form();
      a=T.analyze(s);
      other=T.analyze({...s,pattern:s.pattern==='pratt'?'howe':'pratt'});
      text('error','');
    }catch(e){text('error',e.message);$('settings').open=true;a=null}
    text('summary',a?f(a.s.span)+' m 跨 · '+a.s.n+' 节间':'检查输入');
    $('results').hidden=$('audit').hidden=$('save').disabled=!a;
    if(a)display(other);
  }
  for(const id of ids)$(id).oninput=update;
  $('n').onchange=()=>{
    const x=+$('at').value/($('at').length-1);
    rebuildAt(Math.round(x*+$('n').value));update();
  };
  $('pattern').onchange=$('at').onchange=update;
  $('member').onchange=()=>selectMember($('member').value);
  $('deform').onchange=draw;
  $('roof').onclick=e=>{
    const node=e.target.closest('[data-bar]');
    if(node)selectMember(node.dataset.bar);
  };
  $('influence').onclick=e=>{
    const node=e.target.closest('[data-at]');
    if(node)move(+node.dataset.at);
  };
  for(const [id,qL,qR,point] of [['uniform',.5,.5,1],['left',.5,0,0],['up',-.5,-.5,0]]){
    $(id).onclick=()=>{
      $('qL').value=qL;$('qR').value=qR;$('point').value=point;$('at').value=+$('n').value/2;
      update();
    };
  }
  $('reset').onclick=()=>{
    version++;text('importAlert','');selected='D3';$('deform').checked=true;set(T.defaults());
  };
  $('load').onclick=()=>{$('file').value='';$('file').click()};
  $('file').onchange=async()=>{
    const file=$('file').files[0],v=++version;
    if(!file)return;
    try{
      if(file.size>16384)throw Error('请选择小于 16 KiB 的单行参数 CSV。');
      const s=T.parse(await file.text());
      if(v!==version)return;
      T.analyze(s);T.analyze({...s,pattern:s.pattern==='howe'?'pratt':'howe'});
      text('importAlert','');set(s);
    }catch(e){if(v===version)text('importAlert','未更改当前模型。'+e.message)}
  };
  $('save').onclick=()=>{
    const [name,body]=({
      svg:()=>['roof.svg',G.sheet(a,member(),$('deform').checked)],
      settings:()=>['parameters.csv',T.inputCSV(a.s)],
      bars:()=>['members.csv',T.barCSV(a)],nodes:()=>['nodes.csv',T.nodeCSV(a)],
      lines:()=>['influence.csv',T.influenceCSV(a)]
    })[$('format').value]();
    const type=name.endsWith('.svg')?'image/svg+xml':'text/csv';
    const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
  new ResizeObserver(()=>{if(a&&compact!==($('roof').clientWidth<635))draw()}).observe($('roof'));
  const mobile=matchMedia('(max-width:920px)');
  const adapt=()=>{$('settings').open=!mobile.matches||!!$('error').textContent};
  mobile.addEventListener('change',adapt);adapt();
  set(T.defaults());
})();
