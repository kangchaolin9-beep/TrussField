'use strict';
const Truss=(()=>{
  const base={n:8,span:8,rise:1.6,pitch:2.4,qL:.5,qR:.5,point:1,at:4,pattern:'pratt',
    E:206,cd:48,ct:3,wd:32,wt:2};
  const names=['n','span','rise','pitch','qL','qR','point','at','pattern','E','cd','ct','wd','wt'];
  const inputHeader='panels,span_m,rise_m,spacing_m,left_kPa,right_kPa,point_kN,top_position,web,E_GPa,chord_OD_mm,chord_t_mm,web_OD_mm,web_t_mm';
  function defaults(){return {...base}}
  function section(d,t){
    const inside=d-2*t;
    if(!Number.isFinite(d)||!Number.isFinite(t)||d<8||d>500||t<.5||inside<=0)
      throw Error('圆管外径应为 8 至 500 mm，壁厚至少 0.5 mm 且小于半径。');
    const A=Math.PI*(d*d-inside*inside)/4,I=Math.PI*(d**4-inside**4)/64;
    return {d,t,A,I,radius:Math.sqrt(I/A)};
  }
  function validate(s){
    function bound(key,min,max,label){
      const v=s[key];
      if(!Number.isFinite(v)||v<min||v>max)throw Error(`${label}须在 ${+min.toFixed(6)} 至 ${+max.toFixed(6)} 之间。`);
    }
    if(!Number.isInteger(s.n)||s.n<4||s.n>16||s.n%2)throw Error('节间数应为 4 至 16 的偶数。');
    if(!['pratt','howe'].includes(s.pattern))throw Error('请指定斜杆方向。');
    bound('span',2,40,'跨度 / m ');
    bound('rise',s.span*.05,s.span*.6,'矢高 / m ');
    bound('pitch',.25,10,'榀距 / m ');
    bound('E',1,500,'弹性模量 / GPa ');
    bound('qL',-20,20,'左半面荷载 / kPa ');bound('qR',-20,20,'右半面荷载 / kPa ');
    bound('point',-100,100,'集中力 / kN ');
    if(!Number.isInteger(s.at)||s.at<0||s.at>s.n)throw Error('集中力须作用在屋面节点 0 至 '+s.n+'。');
    section(s.cd,s.ct);section(s.wd,s.wt);
    return s;
  }
  function layout(s){
    validate(s);
    const chord=section(s.cd,s.ct),web=section(s.wd,s.wt);
    const nodes=[],members=[],upper=[],dx=1000*s.span/s.n;
    const addNode=(name,x,y)=>nodes.push({name,x,y})-1;
    for(let i=0;i<=s.n;i++)addNode('B'+i,i*dx,0);
    upper[0]=0;
    for(let i=1;i<s.n;i++){
      const y=2000*s.rise*Math.min(i,s.n-i)/s.n;
      upper.push(addNode('T'+i,i*dx,y));
    }
    upper.push(s.n);
    function add(id,type,i,j,sec){
      const a=nodes[i],b=nodes[j],length=Math.hypot(b.x-a.x,b.y-a.y);
      const c=(b.x-a.x)/length,d=(b.y-a.y)/length;
      const E=1000*s.E;
      members.push({id,type,i,j,length,sec,dir:[-c,-d,c,d],dofs:[2*i,2*i+1,2*j,2*j+1],
        stiffness:E*sec.A/length,euler:Math.PI**2*E*sec.I/length**2});
    }
    for(let i=0;i<s.n;i++)add('U'+(i+1),'上弦',upper[i],upper[i+1],chord);
    for(let i=0;i<s.n;i++)add('L'+(i+1),'下弦',i,i+1,chord);
    for(let i=1;i<s.n;i++)add('V'+i,'竖杆',i,upper[i],web);
    for(let i=1;i<s.n-1;i++){
      const down=(i<s.n/2)===(s.pattern==='pratt');
      add('D'+i,'斜杆',down?upper[i]:i,down?i+1:upper[i+1],web);
    }
    return {nodes,members,upper,dx};
  }
  const matrix=n=>Array.from({length:n},()=>new Float64Array(n));
  const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
  function factor(K){
    const L=matrix(K.length),norm=Math.max(...K.map((r,i)=>Math.abs(r[i])));
    for(let i=0;i<K.length;i++)for(let j=0;j<=i;j++){
      let v=K[i][j];
      for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
      if(i===j){
        if(!(v>1e-12*norm))throw Error('刚度矩阵接近奇异，请检查几何和截面比例。');
        L[i][j]=Math.sqrt(v);
      }else L[i][j]=v/L[j][j];
    }
    return f=>{
      const u=Float64Array.from(f);
      for(let i=0;i<u.length;i++){
        for(let j=0;j<i;j++)u[i]-=L[i][j]*u[j];
        u[i]/=L[i][i];
      }
      for(let i=u.length-1;i>=0;i--){
        for(let j=i+1;j<u.length;j++)u[i]-=L[j][i]*u[j];
        u[i]/=L[i][i];
      }
      return u;
    };
  }
  function prepare(s){
    const {nodes,members,upper,dx}=layout(s),nd=2*nodes.length;
    const K=matrix(nd);
    for(const m of members){
      for(let i=0;i<4;i++)for(let j=0;j<4;j++)
        K[m.dofs[i]][m.dofs[j]]+=m.stiffness*m.dir[i]*m.dir[j];
    }
    const fixed=[0,1,2*s.n+1];
    const free=Array.from({length:nd},(_,i)=>i).filter(i=>!fixed.includes(i));
    const back=factor(free.map(i=>free.map(j=>K[i][j])));
    const clean=x=>Math.abs(x)<1e-6?0:x;
    function solve(loads){
      if(loads.length!==upper.length||!loads.every(Number.isFinite))throw Error('屋面节点荷载不完整。');
      const F=new Float64Array(nd),u=new Float64Array(nd);
      loads.forEach((v,i)=>{F[2*upper[i]+1]=-v});
      const sol=back(free.map(i=>F[i]));
      free.forEach((d,i)=>{u[d]=sol[i]});
      const r=K.map((row,i)=>dot(row,u)-F[i]);
      const residual=Math.max(...free.map(i=>Math.abs(r[i])));
      const reaction={ax:clean(r[0]),ay:clean(r[1]),by:clean(r[2*s.n+1])};
      const joints=nodes.map((v,i)=>({...v,ux:u[2*i],uy:u[2*i+1],fy:F[2*i+1],
        rx:i===0?reaction.ax:0,ry:i===0?reaction.ay:i===s.n?reaction.by:0}));
      let energy=0;
      const bars=members.map(m=>{
        const delta=dot(m.dir,m.dofs.map(k=>u[k])),force=clean(delta*m.stiffness);
        energy+=delta*delta*m.stiffness/2;
        return {...m,delta,force,stress:force/m.sec.A,ratio:force<0?-force/m.euler:null,
          slender:m.length/m.sec.radius};
      });
      const work=dot(F,u)/2;
      return {joints,bars,reaction,residual,work,energy};
    }
    return {nodes,members,upper,dx,solve};
  }
  function panelLoads(s){
    const forces=Array(s.n+1).fill(0);
    for(let i=0;i<s.n;i++){
      // One half of the load over a horizontal panel projection goes to each end.
      const half=(i<s.n/2?s.qL:s.qR)*1000*s.pitch*s.span/s.n/2;
      forces[i]+=half;forces[i+1]+=half;
    }
    return forces;
  }
  function analyze(input=defaults()){
    const s={...input},m=prepare(s);
    const base=panelLoads(s),loads=base.slice();
    loads[s.at]+=s.point*1000;
    const a=m.solve(loads);
    // Responses to a 1 kN downward moving load, reusing the same Cholesky factors.
    const units=loads.map((_,i)=>{
      const unit=Array(loads.length).fill(0);unit[i]=1000;
      return m.solve(unit).bars.map(b=>b.force/1000);
    });
    a.bars.forEach((bar,j)=>{
      bar.influence=units.map(v=>v[j]);
      bar.baseline=dot(base,bar.influence);
      bar.envelope=bar.influence.map(k=>bar.baseline+k*s.point*1000);
    });
    const choose=(items,fn)=>items.reduce((best,v)=>fn(v)>fn(best)+1e-10?v:best);
    const maxForce=choose(a.bars,b=>Math.abs(b.force));
    const maxMove=choose(a.joints,v=>Math.abs(v.uy));
    const maxDisp=Math.max(...a.joints.map(v=>Math.hypot(v.ux,v.uy)));
    const compressed=a.bars.filter(b=>b.force<0);
    const worst=compressed.length?choose(compressed,b=>b.ratio):null;
    const sum=loads.reduce((v,f)=>v+f,0);
    const moment=loads.reduce((v,f,i)=>v+f*i*m.dx,0);
    const balance={vertical:a.reaction.ay+a.reaction.by-sum,moment:a.reaction.by*s.span*1000-moment};
    return {...a,s,base,loads,sum,balance,upper:m.upper,dx:m.dx,maxForce,maxMove,maxDisp,worst,
      scale:maxDisp>1e-9?Math.min(1e6,.045*s.span*1000/maxDisp):1};
  }
  function extremes(bar){
    const values=bar.envelope;
    let high=0,low=0;
    values.forEach((v,i)=>{
      if(v>values[high]+1e-6)high=i;
      if(v<values[low]-1e-6)low=i;
    });
    return {high,low};
  }
  function csv(header,rows){
    return [header,...rows.map(row=>row.map(v=>typeof v==='number'?Number(v.toPrecision(12)):v??'').join(','))].join('\n')+'\n';
  }
  function barCSV(a){
    return csv('id,from,to,length_mm,A_mm2,I_mm4,delta_mm,force_N,stress_MPa,slenderness,euler_N,compression_ratio',
      a.bars.map(b=>[b.id,a.joints[b.i].name,a.joints[b.j].name,b.length,b.sec.A,b.sec.I,b.delta,b.force,b.stress,b.slender,b.euler,b.ratio]));
  }
  function nodeCSV(a){
    return csv('node,x_mm,y_mm,load_y_N,Rx_N,Ry_N,ux_mm,uy_mm',
      a.joints.map(v=>[v.name,v.x,v.y,v.fy,v.rx,v.ry,v.ux,v.uy]));
  }
  function influenceCSV(a){
    return csv('member,top_position,node,x_mm,force_per_downward_unit,roof_only_N,total_at_position_N',
      a.bars.flatMap(b=>b.influence.map((coef,i)=>[b.id,i,a.joints[a.upper[i]].name,i*a.dx,coef,b.baseline,b.envelope[i]])));
  }
  function inputCSV(s){
    validate(s);return inputHeader+'\n'+names.map(k=>s[k]).join(',')+'\n';
  }
  function parse(text){
    const [header,line,...rest]=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    if(header!==inputHeader||!line||rest.length)throw Error('请输入本项目导出的单行参数 CSV。');
    const cells=line.split(',').map(x=>x.trim());
    if(cells.length!==names.length)throw Error('输入列数错误。');
    const s={};
    for(const [i,key] of names.entries()){
      const c=cells[i];
      if(key==='pattern')s[key]=c;
      else s[key]=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(c)?Number(c):NaN;
    }
    return validate(s);
  }
  return {defaults,validate,section,layout,prepare,panelLoads,analyze,extremes,barCSV,nodeCSV,influenceCSV,inputCSV,parse};
})();
if(typeof module!=='undefined')module.exports=Truss;
