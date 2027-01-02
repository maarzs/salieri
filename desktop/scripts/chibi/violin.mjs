import * as T from 'three';
import {ball,drum,line,mesh} from './forms.mjs';

const dark='#38201d', ebony='#211b20', amber='#d86c25', gold='#e7ad57', string='#eee2c7';

function plate(parent,shape,depth,color){
  const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.009,bevelThickness:.008,curveSegments:7});
  geo.translate(0,0,-depth/2);
  return mesh(parent,geo,color,0,0,0,.012);
}

function makeBody(parent){
  const s=new T.Shape();
  s.moveTo(-.35,0);
  s.bezierCurveTo(-.35,-.21,-.20,-.24,-.10,-.18);
  s.lineTo(-.057,-.19);
  s.bezierCurveTo(-.128,-.10,.104,-.09,.075,-.161);
  s.lineTo(.115,-.151);
  s.bezierCurveTo(.221,-.201,.316,-.139,.316,0);
  s.bezierCurveTo(.316,.139,.221,.201,.115,.151);
  s.lineTo(.075,.161);
  s.bezierCurveTo(.104,.09,-.128,.10,-.057,.19);
  s.lineTo(-.10,.18);
  s.bezierCurveTo(-.20,.24,-.35,.21,-.35,0);
  plate(parent,s,.105,amber);
  // The raised edge follows the bouts and the recessed waist.
  const rim=s.getPoints(6).map(v=>[v.x*.966,v.y*.95,.061]);
  line(parent,'#652519',.008,rim);
  line(parent,'#ffb34d',.009,[[-.306,.06,.063],[-.27,.138,.063],[-.20,.164,.063]]);
  ball(parent,dark,-.254,-.105,.075,.091,.065,.027,.01);
}

export function makeViolin(parent){
  const instrument=new T.Group(); parent.add(instrument);
  makeBody(instrument);
  // Waist cutout indications and classic paired f apertures.
  const hole='#241719';
  for(const side of [-1,1]){
    line(instrument,hole,.010,[[-.118,side*.112,.071],[-.092,side*.123,.071],
      [-.037,side*.087,.071],[.055,side*.082,.071],[.063,side*.066,.071]]);
    ball(instrument,hole,-.118,side*.112,.071,.017,.017,.005,0);
    ball(instrument,hole,.063,side*.066,.071,.014,.014,.005,0);
  }
  // Neck, ebony fingerboard and carved scroll, all on the +X axis.
  drum(instrument,'#79371e',.56,0,.018,.052,.061,.57,.94,.014).rotation.z=Math.PI/2;
  mesh(instrument,new T.BoxGeometry(.61,.088,.04),ebony,.477,0,.082,.018);
  mesh(instrument,new T.BoxGeometry(.022,.092,.043),gold,.79,0,.084);
  for(const y of [-.033,-.011,.011,.033]){
    line(instrument,string,.003,[[-.24,y,.098],[0,y,.13],[.80,y*.76,.11]]);
  }
  mesh(instrument,new T.BoxGeometry(.028,.127,.065),'#ffd694',0,0,.095,.012);
  drum(instrument,ebony,-.226,0,.083,.035,.055,.18,.48,.01).rotation.z=Math.PI/2;
  for(const side of [-1,1])for(const x of [.695,.789]){
    drum(instrument,dark,x,side*.066,.018,.014,.014,.084,1,0);
    ball(instrument,ebony,x,side*.109,.018,.032,.024,.028);
    ball(instrument,gold,x,side*.109,.043,.014,.011,.006,0);
  }
  // Scroll curl, terminating within the specified instrument envelope.
  line(instrument,'#8f4d2d',.027,[[.78,0,0],[.84,.045,0],[.90,.04,0],[.93,0,0],[.90,-.035,0],[.85,-.025,0],[.86,.005,0],[.90,.012,0]]);
  ball(instrument,'#9b542e',.91,0,0,.035,.045,.04,.01);

  const bow=new T.Group(); parent.add(bow);
  // Frog/grip at the origin; stick rises slightly left and toward the viewer.
  drum(bow,ebony,0,.055,.012,.025,.025,.115,.72,.012);
  ball(bow,'#8a5130',0,.13,.012,.035,.035,.026,.01);
  line(bow,'#74371c',.017,[[0,.11,.018],[-.041,.23,.029],[-.052,.76,.034],[-.068,1.145,.038]]);
  drum(bow,'#fff5c6',0,.575,0,.009,.009,1.15,1,0);
  line(bow,gold,.015,[[-.068,1.145,.038],[-.05,1.15,.021],[0,1.145,0]]);
  return {instrument,bow};
}
