// The dark cat sings and accompanies the other lanes. Keep the keyboard
// on the riser while the singer lifts its head, with independent paws.
export function makePianist(THREE,cat,fur){
  const piano=new THREE.Group();
  cat.add(piano);
  const wood=new THREE.MeshLambertMaterial({color:0x602c33});
  const gold=new THREE.MeshBasicMaterial({color:0xffc765});
  const black=new THREE.MeshLambertMaterial({color:0x20162b});
  const ivory=new THREE.MeshLambertMaterial({color:0xfff4de});
  const cube=new THREE.BoxGeometry();
  function box(mat,x,y,z,w,h,d){
    const obj=new THREE.Mesh(cube,mat);
    obj.scale.set(w,h,d);obj.position.set(x,y,z);piano.add(obj);
    return obj;
  }
  box(wood,0,.32,.39,1.02,.23,.33);
  box(black,0,.34,.556,.94,.142,.009);
  box(gold,0,.418,.562,.96,.012,.012);
  box(gold,0,.263,.562,.96,.009,.012);
  for(const side of [-1,1]){
    box(wood,.48*side,.45,.39,.065,.095,.35);
    box(wood,.42*side,.115,.43,.075,.23,.19);
    box(gold,.42*side,.04,.43,.079,.018,.195);
  }
  const crest=box(gold,0,.34,.568,.068,.068,.014);
  crest.rotation.z=Math.PI/4;
  const keys=[],notes=[0,2,4,5,7,9,11];
  for(let j=0;j<14;j++){
    const x=(j-6.5)*.063;
    const key=box(ivory,x,.458,.39,.060,.046,.30);
    keys.push({key,base:.458});
    if(![4,11].includes(notes[j%7])){
      const sharp=box(black,x+.0315,.493,.325,.036,.04,.175);
      keys.push({key:sharp,base:.493});
    }
  }
  const ball=new THREE.SphereGeometry(1,12,8);
  const sleeve=new THREE.MeshLambertMaterial({color:fur});
  const paws=[-1,1].map(side=>{
    const arm=new THREE.Mesh(ball,sleeve),paw=new THREE.Mesh(ball,ivory);
    piano.add(arm,paw);paw.scale.set(.072,.052,.075);
    return {side,arm,paw,x:.17*side,key:null,t:-Infinity};
  });
  const target=new THREE.Vector3();
  function animate(events,now,dt){
    for(const {key,base} of keys) key.position.y=base;
    if(!events) for(const hand of paws){hand.key=null;hand.t=-Infinity;}
    if(events){
      for(let i=events.length-1;i>=0;i--){
        const e=events[i];
        if(e.t>now) continue;
        const hand=paws[e.m<57?0:1];
        if(e.t>hand.t){
          hand.key=keys[(e.m%12)+(e.m<57?0:12)];
          hand.t=e.t;
        }
        events.splice(i,1);
      }
    }
    for(const hand of paws){
      const {paw,arm,side,key}=hand;
      const age=now-hand.t;
      const press=age>=0?Math.max(0,1-age/.19):0;
      const x=key?key.key.position.x:.17*side;
      hand.x+=(x-hand.x)*(1-Math.exp(-dt*35));
      if(key) key.key.position.y=key.base-.019*press;
      paw.position.set(hand.x,.605-.075*press,key?key.key.position.z:.38);
      target.set(side*.19,.58,.10);
      arm.position.lerpVectors(target,paw.position,.5);
      arm.scale.set(.059,.057,target.distanceTo(paw.position)*.56);
      arm.quaternion.setFromUnitVectors(forward,target.subVectors(paw.position,target).normalize());
    }
  }
  const forward=new THREE.Vector3(0,0,1);
  animate(null,0,0);
  return animate;
}
