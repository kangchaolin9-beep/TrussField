'use strict';
const T=require('./truss'),G=require('./render');
const {writeFileSync}=require('node:fs'),{join}=require('node:path');
const save=(name,text)=>writeFileSync(join(__dirname,name),text,'utf8');
const a=T.analyze(),b=a.bars.find(m=>m.id==='D3');
save('roof.svg',G.sheet(a,b)+'\n');
save('parameters.csv',T.inputCSV(a.s));
save('members.csv',T.barCSV(a));
save('nodes.csv',T.nodeCSV(a));
save('influence.csv',T.influenceCSV(a));
const rows=['case,web,left_kPa,right_kPa,point_kN,position,Ay_N,By_N,abs_peak_N,vertical_extreme_mm,max_euler_ratio'];
for(const [name,qL,qR,point,at] of [['symmetric',.5,.5,1,4],['offset',.5,.5,1,3],['left',.5,0,0,4],['uplift',-.5,-.5,0,4]]){
  for(const pattern of ['pratt','howe']){
    const v=T.analyze({...a.s,qL,qR,point,at,pattern});
    const values=[name,pattern,qL,qR,point,at,v.reaction.ay,v.reaction.by,Math.abs(v.maxForce.force),
      v.maxMove.uy,v.worst?.ratio??''];
    rows.push(values.map(x=>typeof x==='number'?Number(x.toPrecision(12)):x).join(','));
  }
}
save('cases.csv',rows.join('\n')+'\n');
console.log(rows.join('\n'));
