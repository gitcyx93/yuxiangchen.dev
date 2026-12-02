import { Critter } from './critter.js';
const sides=[-1,1];

// Two pairs of wings, not crossed billboards. Dark outer cells on cabbage whites;
// in dragonflies the hindwing opens wide at its root and all four carry a dark stigma.
export function insect(C,r,dragon) {
  const s=new Critter(), k=r.range(.96,1.04),body=dragon?C.lacquer:C.ink;
  s.cord([[dragon?-.048:-.016,0,0],[-.01,0,0],[.007,.002,0],[.016,.002,0]],
    [dragon?.0016:.001,.003,dragon?.004:.0028,.002],body,7);
  s.oval(.014,.002,0,.004,.004,dragon?.007:.003,C.ink);
  for(const d of sides) {
    if(!dragon)s.cord([[.014,.004,d*.001],[.022,.012,d*.006],[.024,.014,d*.008]],[.0006,.0005,.00075],C.ink,4);
    else s.oval(.015,.004,d*.004,.0034,.003,.003,C.teal);
    s.joint=1;
    const at=(x,z,y=0)=>[x,y,d*z*k];
    if(dragon)for(const hind of [false,true]){
      const x=hind?-.004:.006, tip=hind?-.023:.012, w=hind?.038:.045;
      const rim=[at(x+.001,.002),at(tip+.003,w*.72,.002),at(tip+.001,w,.001),at(tip-.002,w*1.03),at(tip-.006,w*.69),at(x-(hind?.012:.008),w*.2),at(x-.002,.002)];
      s.fan(at(x-.002,w*.36,.002),rim,j=>j===2?C.rim:C.membrane);
      s.cord([rim[0],rim[1],rim[2]],[.00065,.00078,.00042],C.rim,4);
      s.cord([rim[1],at(tip+.002,w*.83,.002)],[.0014,.0011],C.ink,4);
    }else{
      s.fan(at(-.011,.012,.002),[at(0,.003),at(-.002,.02,.002),at(-.013,.024),at(-.022,.022),at(-.023,.014),at(-.012,.001)],C.sulphur);
      const shoulder=at(.005,.014,.002),tip=at(.016,.031),corner=at(.004,.032),mark=at(.010,.024,.001);
      s.fan(shoulder,[at(.006,.001),at(.014,.015,.001),mark,corner,at(-.012,.021),at(-.008,.001)],C.ivory);
      s.fan(mark,[at(.014,.015,.001),at(.018,.026),tip,corner],C.ink);
    }s.joint=0;
  } return s;
}

export function perchingBird(C,r,crow) {
  const s=new Critter(),b=crow?C.slate:C.buff,k=crow?2.68:1;
  // Tree sparrow has a russet cap, white collar and dark cheek spots. The crow
  // gets a longer wedge tail, heavier bill, more upright tarsus and no white parts.
  s.hull([[-.084,.08,.005,.005],[-.056,.075,.03,.027],[-.024,.076,.044,.036],[.012,.082,.042,.035],[.041,.092,.026,.024],[.049,.098,.01,.009]],b);
  for(const d of sides){
    s.oval(-.035,.084,d*.026,.064,.026,.014,crow?C.ink:C.chestnut,.18);
    if(!crow)s.oval(-.022,.090,d*.039,.005,.017,.002,C.ivory,-.30);
    s.oval(-.082,.078,d*.011,crow?.081:.044,.009,.016,crow?C.ink:C.chestnut,.17);
    const z=d*.013;s.cord([[.003,.054,z],[-.004,.034,z],[.006,.009,z]],[.005,.0034,.003],C.leg??C.rim,5);
    for(const toe of [-1,1])s.cord([[.006,.009,z],[.026,.005,z+toe*.007],[.024,0,z+toe*.008]],[.003,.002,.0013],C.rim,4);
  }
  s.joint=1;const h=.121+r.jit(.002);s.oval(.03,h,0,.039,.033,.032,crow?C.ink:C.ivory);
  if(!crow){s.oval(.026,h+.016,0,.039,.024,.032,C.chestnut);s.oval(.054,h-.022,0,.019,.015,.021,C.ink);}
  for(const d of sides){if(!crow)s.oval(.028,h-.004,d*.030,.009,.009,.004,C.ink);
    s.oval(.051,h+.008,d*.024,.004,.004,.0025,crow?C.rim:C.ink);}
  s.cord([[.052,h,0],[.07,h+.002,0],[crow?.103:.085,h-(crow?.008:.002),0]],[crow?.016:.012,.009,.0013],C.ink);
  if(crow){for(let i=0;i<s.pos.length;i++)s.pos[i]*=k;}return s;
}

export function koi(C,r,paint) {
  const s=new Critter(),rows=[],phase=r.jit(.45);
  // Blunt snout, deep shoulder, narrow peduncle. Red areas are patches of skin,
  // not balls pushed into the back: pigment follows the same continuous hull.
  const stations=[[-.235,.019,.014],[-.18,.031,.023],[-.12,.056,.044],[-.04,.076,.058],[.045,.084,.064],[.115,.078,.060],[.18,.057,.046],[.225,.032,.035],[.247,.014,.016]];
  for(let i=1;i<stations.length;i++)for(let j=0;j<(i===stations.length-1?5:4);j++){
    const a=stations[i-1],b=stations[i],v=a.map((n,k)=>n+(b[k]-n)*j/4);rows.push([v[0],-.004,v[1],v[2]]);}
  s.hull(rows,(x,y,z)=>{
    const dorsal=y>-.018; if(paint===1)return dorsal?C.slate:C.buff;
    if(paint===2)return y<-.025?C.ivory:C.gold;
    const q=x+z*.44+.008*Math.sin(z*98+phase);return dorsal&&((q>-.15&&q<-.094)||(q>-.051&&q<.048)||(q>.085&&q<.155))?C.lacquer:C.snow;
  },20);
  const fin=paint===1?C.ink:paint===2?C.ochre:C.ivory;
  s.fan([-.245,0,0],[[-.223,.014,0],[-.31,.066,.002],[-.342,.07,0],[-.312,.003,0],[-.339,-.056,0],[-.308,-.052,0],[-.22,-.015,0]],fin);
  s.fan([.015,.066,0],[[.09,.07,0],[.003,.11,0],[-.126,.057,0],[-.148,.036,0]],fin);
  for(const d of sides){s.fan([.105,-.022,d*.055],[[.139,-.009,d*.051],[.076,-.037,d*.116],[.039,-.04,d*.106],[.068,-.023,d*.058]],fin);
    s.oval(.178,.014,d*.043,.011,.011,.006,C.ochre);s.oval(.181,.014,d*.048,.006,.006,.003,C.ink);
    s.cord([[.225,-.014,d*.023],[.245,-.024,d*.036],[.25,-.031,d*.039]],[.003,.002,.001],fin,5);}
  return s;
}
