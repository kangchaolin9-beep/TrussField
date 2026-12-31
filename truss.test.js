'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./truss');
const calc=(data={})=>T.analyze({...T.defaults(),...data});
const near=(x,y,tol=1e-7)=>assert.ok(Math.abs(x-y)<=tol*Math.max(1,Math.abs(y)),`${x} vs ${y}`);
const bar=(a,id)=>a.bars.find(b=>b.id===id);
test('triangulations have 2j-3 distinct members and stable supports',()=>{
  for(const pattern of ['pratt','howe'])for(let n=4;n<=16;n+=2){
    const a=calc({n,at:n/2,pattern});
    assert.equal(a.joints.length,2*n);assert.equal(a.bars.length,2*a.joints.length-3);
    assert.equal(new Set(a.bars.map(b=>[b.i,b.j].sort().join(','))).size,a.bars.length);
    assert.equal(a.joints[0].ux,0);assert.equal(a.joints[0].uy,0);assert.equal(a.joints[n].uy,0);
    assert.ok(a.residual<1e-6);near(a.work,a.energy,1e-9);
  }
});
test('each interactive bar and roof load point has one target, static SVGs contain no controls',()=>{
  const G=require('./render');
  for(const s of [{},{n:16,span:8,rise:4.8},{n:4,span:8,rise:.4},{qL:0,qR:0,point:0}]){
    const a=calc(s),b=a.maxForce;
    for(const small of [true,false]){
      const diagram=G.roof(a,b.id,true,small),line=G.influence(a,b,small);
      assert.equal((diagram.match(/data-bar=/g)||[]).length,a.bars.length);
      assert.equal((line.match(/data-at=/g)||[]).length,a.s.n+1);
      assert.doesNotMatch(diagram+line,/NaN|Infinity|undefined/);
    }
    const sheet=G.sheet(a,b);
    assert.doesNotMatch(sheet,/data-at|data-bar|NaN|Infinity|undefined/);
    assert.ok(sheet.includes(b.id));
  }
});
test('movement from the ridge to its neighbor changes D3 compression by its influence',()=>{
  const a=calc(),b=bar(a,'D3'),other=bar(calc({at:3}),'D3');
  near(b.influence[4],0);near(b.force,-2343.07490277);near(other.force,-3319.356,1e-6);
  near((other.force-b.force)/1000,b.influence[3]);
  assert.equal(T.extremes(b).low,3);
});
test('tube geometry respects wall thickness and pinned Euler load',()=>{
  const s=T.section(50,5);
  near(s.A,Math.PI*(25**2-20**2));near(s.I,Math.PI*(25**4-20**4)/4);near(s.radius**2,s.I/s.A);
  const b=bar(calc({cd:50,ct:5}),'L1');
  near(b.euler,Math.PI**2*206000*s.I/1000**2);near(b.slender,1000/s.radius);
  assert.equal(b.ratio,null);
});
test('symmetric full loading matches both reactions and cut at the first joint',()=>{
  const a=calc(),s=a.s;
  near(a.sum,10600);near(a.reaction.ay,5300);near(a.reaction.by,5300);near(a.reaction.ax,0);
  const angle=Math.atan(2*s.rise/s.span),net=5300-600;
  near(bar(a,'U1').force,-net/Math.sin(angle));near(bar(a,'L1').force,net/Math.tan(angle));
  near(bar(a,'V1').force,0);near(bar(a,'V7').force,0);
  near(bar(a,'U1').force,bar(a,'U8').force);
  near(a.maxMove.uy,-2.7501877289);near(a.joints[3].uy,a.joints[5].uy);
  assert.ok(a.worst.id==='D3'||a.worst.id==='D4');near(a.worst.ratio,.13201688047);
});
test('projected half roof load is shared at the ridge and has a quarter-span resultant',()=>{
  const a=calc({qR:0,point:0});
  assert.deepEqual(a.loads,[600,1200,1200,1200,600,0,0,0,0]);
  near(a.reaction.ay,3600);near(a.reaction.by,1200);
});
test('a point on a support bypasses all members and causes no distortion',()=>{
  for(const at of [0,8]){
    const a=calc({at,qL:0,qR:0,point:5});
    near(a.reaction.ay,at?0:5000);near(a.reaction.by,at?5000:0);
    near(a.maxDisp,0);near(a.work,0);assert.equal(a.worst,null);
    assert.ok(a.bars.every(b=>b.force===0));
  }
});
test('every joint balances under mixed uplift and downward loading',()=>{
  for(const pattern of ['pratt','howe'])for(const n of [4,8,12,16]){
    const a=calc({pattern,n,at:n-1,qL:-.83,qR:1.2,point:-2,span:11,rise:1.1});
    const sums=a.joints.map(v=>[v.rx,v.ry+v.fy]);
    for(const b of a.bars){
      for(const k of [0,1]){
        sums[b.i][k]+=b.dir[k+2]*b.force;
        sums[b.j][k]-=b.dir[k+2]*b.force;
      }
    }
    for(const v of sums.flat())near(v,0,1e-6);
    near(a.balance.moment,0,1e-4);near(a.balance.vertical,0,1e-6);
  }
});
test('load reversal flips member forces and displacements exactly',()=>{
  const a=calc(),b=calc({qL:-.5,qR:-.5,point:-1});
  a.bars.forEach((m,i)=>near(m.force,-b.bars[i].force));
  a.joints.forEach((v,i)=>near(v.uy,-b.joints[i].uy));
  assert.equal(bar(b,'U1').ratio,null);assert.ok(bar(b,'L1').ratio>0);
});
test('doubling E halves displacement, halves Euler ratio and preserves forces',()=>{
  const a=calc(),b=calc({E:412});
  a.bars.forEach((m,i)=>near(m.force,b.bars[i].force));
  a.joints.forEach((v,i)=>near(v.uy,2*b.joints[i].uy));
  near(a.worst.ratio,2*b.worst.ratio);
});
test('changing sections on a determinate frame changes stiffness but not axial forces',()=>{
  const a=calc({qR:0,at:3}),b=calc({qR:0,at:3,cd:80,ct:5,wd:50,wt:3});
  assert.ok(b.maxDisp<a.maxDisp);
  a.bars.forEach((m,i)=>near(m.force,b.bars[i].force));
});
test('influence superposition matches a separate solve at every top joint',()=>{
  for(const pattern of ['pratt','howe']){
    const a=calc({pattern,qL:-.25,qR:.52,point:-1.3,n:10,at:6}),m=T.prepare(a.s);
    for(let i=0;i<=a.s.n;i++){
      const loads=T.panelLoads(a.s);loads[i]+=1000*a.s.point;
      const direct=m.solve(loads);
      for(const [j,b] of a.bars.entries())near(b.envelope[i],direct.bars[j].force,1e-6);
    }
    for(const b of a.bars){
      const {high,low}=T.extremes(b);
      near(b.envelope[high],Math.max(...b.envelope));
      near(b.envelope[low],Math.min(...b.envelope));
    }
  }
});
test('virtual work reciprocity holds at the loaded top joints',()=>{
  const s=T.defaults(),m=T.prepare(s),forces=Array(9).fill(0);
  forces[2]=1000;const left=m.solve(forces);
  forces[2]=0;forces[5]=1000;const right=m.solve(forces);
  near(left.joints[m.upper[5]].uy,right.joints[m.upper[2]].uy);
});
test('zero load gives finite render scales, neutral members and no Euler comparison',()=>{
  const a=calc({qL:0,qR:0,point:0});
  assert.equal(a.worst,null);near(a.maxDisp,0);near(a.scale,1);near(a.maxForce.force,0);
  assert.ok(a.bars.every(b=>!b.force&&b.ratio===null));
});
test('input and computed CSVs respect units and invalid fields fail',()=>{
  const s={...T.defaults(),pattern:'howe',at:0,qR:-.66},csv=T.inputCSV(s);
  assert.deepEqual(T.parse('\uFEFF'+csv.replaceAll('\n','\r\n')),s);
  for(const bad of [{n:5},{n:18},{rise:0},{ct:24},{wt:0},{span:0},{E:Infinity},{at:9},{qL:NaN},{pattern:'other'}])
    assert.throws(()=>calc(bad));
  for(const bad of [csv.replace('206,',','),csv.replace('206,','=206,'),csv+csv,csv.replace('top_position','at')])
    assert.throws(()=>T.parse(bad));
  const a=calc(s);
  for(const [data,lines] of [[T.nodeCSV(a),17],[T.barCSV(a),30],[T.influenceCSV(a),1+29*9]]){
    assert.doesNotMatch(data,/Infinity|NaN|undefined/);
    const widths=data.trim().split('\n').map(r=>r.split(',').length);
    assert.equal(widths.length,lines);assert.equal(new Set(widths).size,1);
  }
});
