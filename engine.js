/* Crackgammon rules engine — extracted verbatim from crackgammon-coach.html
   (the script block headed 'CRACKGAMMON — rules engine (pure logic, no DOM, no THREE)').
   Do not edit rules here; this file is generated from the shipped game. */
"use strict";
/* ================================================================
   CRACKGAMMON — rules engine (pure logic, no DOM, no THREE)
   Board: axial (q,r). Cell value in state.b: +n = n White checkers,
   -n = n Black checkers, absent = empty.
   ================================================================ */
function widthAt(q){ var a=Math.abs(q); return a<=1?1:(a<=3?2:3); }
var BOARD=new Set(), CELLS=[];
(function(){
  var q,r,y;
  for(q=-7;q<=7;q++) for(r=-16;r<=16;r++){
    y=-q-r;
    if(Math.abs(2*r+q)<=2*widthAt(q) && Math.abs(2*y+q)<=2*widthAt(q)) BOARD.add(q+","+r);
  }
  [[-5,-1],[-5,6],[-3,-1],[-3,4],[-1,-1],[-1,2],[1,-2],[1,1],[3,-4],[3,1],[5,-6],[5,1]]
    .forEach(function(c){ BOARD.add(c[0]+","+c[1]); });
  BOARD.forEach(function(k){ var p=k.split(","); CELLS.push([+p[0],+p[1]]); });
})();
/* Starting slots in slot-number order 1..6. White slot k = (-7,k);
   Black's are the 180-degree rotation: slot k = (7,-k). */
var W_SLOTS=[], B_SLOTS=[];
for(var si=1; si<=6; si++){ W_SLOTS.push("-7,"+si); B_SLOTS.push("7,"+(-si)); }
/* Forward only: every direction advances q toward the enemy end.
   There is no sideways step — the along-the-column move is gone. */
var DIRS={ W:[[1,0],[1,-1]], B:[[-1,0],[-1,1]] };
function opp(p){ return p==="W"?"B":"W"; }
function ownSlots(p){ return p==="W"?W_SLOTS:B_SLOTS; }       /* entry targets */
function targetSlots(p){ return p==="W"?B_SLOTS:W_SLOTS; }    /* slots to occupy to win */
function val(s,k){ return s.b[k]||0; }
function ownerOf(v){ return v>0?"W":(v<0?"B":null); }
function countOf(v,p){ return p==="W"?Math.max(0,v):Math.max(0,-v); }
function barOf(s,p){ return p==="W"?s.barW:s.barB; }
function offOf(s,p){ return (p==="W"?s.offW:s.offB)||0; }
function cloneState(s){ var b={},k; for(k in s.b) b[k]=s.b[k]; return {b:b, barW:s.barW, barB:s.barB, offW:offOf(s,"W"), offB:offOf(s,"B")}; }
function newState(){
  var s={b:{}, barW:0, barB:0, offW:0, offB:0};
  CELLS.forEach(function(c){
    if(c[0]<=-6) s.b[c[0]+","+c[1]]=1;
    if(c[0]>=6)  s.b[c[0]+","+c[1]]=-1;
  });
  return s;
}
function stateKey(s,p,dice){
  var ks=Object.keys(s.b).sort(), out=p+"|"+s.barW+","+s.barB+"|"+offOf(s,"W")+","+offOf(s,"B")+"|"+dice.join("."), i;
  for(i=0;i<ks.length;i++) out+="|"+ks[i]+":"+s.b[ks[i]];
  return out;
}
function heldCount(s,p){
  var ts=targetSlots(p), n=0, i;
  for(i=0;i<6;i++) if(ownerOf(val(s,ts[i]))===p) n++;
  return n;
}
function missingSlot(s,p){
  var ts=targetSlots(p), i;
  for(i=0;i<6;i++) if(ownerOf(val(s,ts[i]))!==p) return ts[i];
  return null;
}
/* THE BELT (Jesse's ruling, Dec 26, 2026 — replaces the Dec 25
   two-row home-board gate entirely): a line drawn across the board
   behind the opponent's sixth row, one at each end of the Ford.
   The RACE ZONE is the six files nearest the opponent's back edge —
   for White advancing toward +q with Black's back file at q=+7 the
   zone is q>=+2; for Black it is q<=-2. The race (bearing off)
   opens once ALL of a player's checkers still on the board are
   across their Belt, inside the zone, with none on the bar —
   checked continuously, exactly as the old gate was: a checker hit
   back across the Belt, or onto the bar, closes the race again
   until it returns. Borne-off checkers are off the board, so they
   never close the race. */
function inRaceZone(k,p){ var q=+k.split(",")[0]; return p==="W" ? q>=2 : q<=-2; }
function zoneCount(s,p){
  var n=0, k;
  for(k in s.b) if(ownerOf(s.b[k])===p && inRaceZone(k,p)) n+=countOf(s.b[k],p);
  return n;
}
function gateOpen(s,p){
  if(barOf(s,p)>0) return false;
  var k;
  for(k in s.b) if(ownerOf(s.b[k])===p && !inRaceZone(k,p)) return false;
  return true;
}
/* ANCHOR RULE (cemented Dec 26, 2026): a stack of two or more
   checkers is an anchor on EVERY hex, including both players' two
   back rows. An enemy checker can never land on an anchor, and no
   move or Slide ever sends an anchored stack to the bar — only a
   lone enemy checker can be hit. There is no back-rows exception. */
function canLand(s,p,k){
  var v=val(s,k), o=ownerOf(v);
  return o===null || o===p || countOf(v,opp(p))===1;
}
function addChecker(s,p,k,delta){
  var v=val(s,k)+(p==="W"?delta:-delta);
  if(v===0) delete s.b[k]; else s.b[k]=v;
}
/* Distance from (q,r) to (tq,tr) along unit direction dir, or -1. */
function rayDist(q,r,tq,tr,dir){
  var dq=dir[0], dr=dir[1], k=null, k2;
  if(dq!==0){ k=(tq-q)/dq; if(k!==Math.floor(k)) return -1; }
  if(dr!==0){ k2=(tr-r)/dr; if(k2!==Math.floor(k2)) return -1; if(k!==null && k2!==k) return -1; k=k2; }
  if(k===null) return -1;
  if(q+dq*k!==tq || r+dr*k!==tr) return -1;
  return k;
}
/* All single-die moves for player p. If p has checkers on the bar,
   only re-entry moves exist. Bear-off moves (type "off") appear only
   while the race is open (every checker across the Belt, none on the
   bar), and follow real backgammon exactly. A checker's DISTANCE OFF
   counts the step past the enemy's back file (White at file q: 8-q;
   Black: q+8). A checker bears off when its die move would carry it
   past that file: an EXACT die — equal to the distance off — bears
   that checker off, and a die HIGHER than a checker's distance off
   may bear off ONLY the checker farthest from the edge (the one with
   the largest distance off). While any checker sits farther back,
   the higher die must be used to move a checker instead — a normal
   in-zone move if one is legal — and may never take a nearer checker
   off. A die smaller than the distance off is a normal in-zone move,
   so a player may move within the zone rather than exiting whenever
   the dice offer both across the position. The exit must cross the
   enemy end (q beyond ±7) and every intermediate hex up to that file
   must be on the board. The old final-slot overshoot stays RETIRED:
   an over-long die never drops a checker onto the last slot — with
   the race closed it is simply not a move, and an exact-die landing
   on a slot stays an ordinary move. */
function genMoves(s,p,die){
  var ms=[], k, v;
  if(barOf(s,p)>0){
    var slot=ownSlots(p)[die-1];
    if(canLand(s,p,slot)) ms.push({type:"enter", from:null, to:slot, die:die});
    return ms;
  }
  var dirs=DIRS[p], parts, q, r, d, tk, gate=gateOpen(s,p);
  /* the largest distance off among p's checkers: while the race is
     open, a die higher than a checker's distance off may bear off
     only a checker sitting at this distance — farthest from the edge */
  var maxDist=0;
  if(gate){
    for(k in s.b){
      if(ownerOf(s.b[k])!==p) continue;
      var qd=+k.split(",")[0], dist0 = p==="W" ? 8-qd : qd+8;
      if(dist0>maxDist) maxDist=dist0;
    }
  }
  for(k in s.b){
    if(ownerOf(s.b[k])!==p) continue;
    parts=k.split(","); q=+parts[0]; r=+parts[1];
    for(d=0; d<dirs.length; d++){
      tk=(q+dirs[d][0]*die)+","+(r+dirs[d][1]*die);
      if(BOARD.has(tk)){
        if(canLand(s,p,tk)) ms.push({type:"move", from:k, to:tk, die:die});
      } else if(gate){
        /* off the board: a bear-off only if the move exits through
           the enemy end and the path stays on the board until it
           crosses the enemy back file */
        var dq=dirs[d][0], dr=dirs[d][1], tq2=q+dq*die;
        if((p==="W" ? tq2 : -tq2) <= 7) continue;
        var dist = p==="W" ? 8-q : q+8;
        /* real backgammon: an exact die bears this checker off; a
           higher die bears it off only when no checker of p's sits
           farther from the edge — otherwise the die must move */
        if(die>dist && dist<maxDist) continue;
        var pathOk=true, step, ck;
        for(step=1; step<=die; step++){
          ck=(q+dq*step)+","+(r+dr*step);
          if((p==="W" ? q+dq*step : -(q+dq*step)) <= 7 && !BOARD.has(ck)){ pathOk=false; break; }
        }
        if(!pathOk) continue;
        /* the first hex past the back file, where the UI shows the
           bear-off target and the checker leaves the board */
        var stepsOut = p==="W" ? 8-q : q+8;
        ms.push({type:"off", from:k, to:null, die:die, dir:dirs[d],
                 bearKey:(q+dq*stepsOut)+","+(r+dr*stepsOut)});
      }
    }
  }
  return ms;
}
function applyMove(s,p,m){
  var ns=cloneState(s), e=opp(p), v;
  if(m.type==="enter"){ if(p==="W") ns.barW--; else ns.barB--; }
  else addChecker(ns,p,m.from,-1);
  if(m.type==="off"){ if(p==="W") ns.offW++; else ns.offB++; return ns; }
  v=val(ns,m.to);
  /* only a lone enemy checker can be hit — an anchor (2+) is never
     landed on and is never swept to the bar */
  if(ownerOf(v)===e && countOf(v,e)===1){ if(e==="W") ns.barW+=1; else ns.barB+=1; delete ns.b[m.to]; }
  addChecker(ns,p,m.to,1);
  return ns;
}
/* THE SLIDE: a pair of exactly 2 slides dieValue (the number on one die, ruling Dec 31, 2026) in one straight
   forward line; lone enemy checkers on the path are hit; an enemy
   anchor (2+) anywhere in the path BLOCKS the Slide outright — it
   can neither hop over one nor land on one (ruling Dec 26, 2026).
   The pair's own checkers and anchors in the path never block.
   Every path hex must be on the board. */
function genSlides(s,p,dieValue){
  if(barOf(s,p)>0) return []; /* bar first: no Slide while a checker is on the bar */
  var out=[], dist=dieValue, dirs=DIRS[p], k, parts, q, r, d, step;
  for(k in s.b){
    if(ownerOf(s.b[k])!==p || countOf(s.b[k],p)!==2) continue;
    parts=k.split(","); q=+parts[0]; r=+parts[1];
    for(d=0; d<dirs.length; d++){
      var path=[], ok=true, ck;
      for(step=1; step<=dist; step++){
        ck=(q+dirs[d][0]*step)+","+(r+dirs[d][1]*step);
        if(!BOARD.has(ck)){ ok=false; break; }
        var pv=val(s,ck);
        if(ownerOf(pv)===opp(p) && countOf(pv,opp(p))>=2){ ok=false; break; } /* enemy anchor in the path blocks the Slide */
        path.push(ck);
      }
      if(!ok) continue;
      var land=path[path.length-1], lv=val(s,land);
      if(ownerOf(lv)===opp(p) && countOf(lv,opp(p))>=2) continue; /* an anchor anywhere is unlandable */
      out.push({type:"slide", from:k, to:land, die:dieValue, path:path});
    }
  }
  return out;
}
function applySlide(s,p,m){
  var ns=cloneState(s), e=opp(p);
  addChecker(ns,p,m.from,-2);
  m.path.forEach(function(ck){
    var v=val(ns,ck);
    /* path hits singles only, as always; an anchor is never swept
       to the bar (and Slide generation blocks any path with one) */
    if(ownerOf(v)===e && countOf(v,e)===1){
      if(e==="W") ns.barW+=1; else ns.barB+=1; delete ns.b[ck];
    }
  });
  addChecker(ns,p,m.to,2);
  return ns;
}
/* Backgammon legality: maximum number of the given dice that can be
   played from this state (memoized DFS over dice orders). */
var _memo={};
function maxUsable(s,p,dice){
  if(!dice.length) return 0;
  var key=stateKey(s,p,dice.slice().sort(function(a,b){return a-b;}));
  if(_memo[key]!==undefined) return _memo[key];
  var best=0, seen={}, i, j, d, rest, ms, cand, tried;
  for(i=0;i<dice.length;i++){
    d=dice[i]; if(seen[d]) continue; seen[d]=1;
    rest=dice.slice(0,i).concat(dice.slice(i+1));
    cand=maxUsable(s,p,rest); if(cand>best) best=cand;
    ms=genMoves(s,p,d); tried={};
    for(j=0;j<ms.length;j++){
      var ns=applyMove(s,p,ms[j]), nk=stateKey(ns,p,rest);
      if(tried[nk]) continue; tried[nk]=1;
      cand=1+maxUsable(ns,p,rest); if(cand>best) best=cand;
    }
  }
  _memo[key]=best;
  return best;
}
/* The set of first moves that belong to a maximum-use line. When only
   one of two different dice can be played at all, it must be the
   higher one (when the higher one is playable). */
function allowedMoves(s,p,dice){
  _memo={};
  var M=maxUsable(s,p,dice), out=[], seen={}, i, j, d, rest, ms;
  for(i=0;i<dice.length;i++){
    d=dice[i]; if(seen[d]) continue; seen[d]=1;
    rest=dice.slice(0,i).concat(dice.slice(i+1));
    ms=genMoves(s,p,d);
    for(j=0;j<ms.length;j++){
      if(1+maxUsable(applyMove(s,p,ms[j]),p,rest)===M) out.push(ms[j]);
    }
  }
  if(dice.length===2 && dice[0]!==dice[1] && M===1){
    var hi=Math.max(dice[0],dice[1]);
    var hiMoves=out.filter(function(m){ return m.die===hi; });
    if(hiMoves.length) out=hiMoves;
  }
  return out;
}
/* The full set of moves a roll offers: the single-die moves from
   allowedMoves, PLUS the Slide — but only for an unspent doubles
   roll (all four dice of the doubles still in hand). The Slide
   spends the whole roll, so it belongs to the roll exactly while
   the whole roll is still in hand: once any die is spent (a peel,
   a bar entry) it is no longer offered, and restoring the dice —
   which is what Undo does — offers it again. genSlides itself
   enforces the Slide's own limits: pairs of exactly two only, no
   Slide while a checker is on the bar, every path hex on the board,
   never landing on an enemy anchor, and never bearing off (a Slide
   whose line would leave the board is simply not generated). */
function offeredMoves(s,p,dice){
  var out=allowedMoves(s,p,dice), i, sl;
  if(dice.length===4 && dice[0]===dice[1] && dice[1]===dice[2] && dice[2]===dice[3]){
    sl=genSlides(s,p,dice[0]);
    for(i=0;i<sl.length;i++) out.push(sl[i]);
  }
  return out;
}
function hasWon(s,p){ return heldCount(s,p)===6 || offOf(s,p)>=13; }

/* ---------------- Computer opponent ---------------- */
function blotInDanger(s,k,owner){
  var e=opp(owner), parts=k.split(","), tq=+parts[0], tr=+parts[1], ek, ep, d, dist;
  for(ek in s.b){
    if(ownerOf(s.b[ek])!==e) continue;
    ep=ek.split(",");
    for(d=0; d<DIRS[e].length; d++){
      dist=rayDist(+ep[0],+ep[1],tq,tr,DIRS[e][d]);
      if(dist>=1 && dist<=6) return true;
    }
  }
  return false;
}
/* True when a checker on k has no on-board forward step at all: it is
   stuck there for good (the enemy starting slots — the whole far back
   row — are the only such cells, since there are no sideways moves). */
function firstStepBlocked(s,k,p){
  var parts=k.split(","), q=+parts[0], r=+parts[1], dirs=DIRS[p], d;
  for(d=0; d<dirs.length; d++) if(BOARD.has((q+dirs[d][0])+","+(r+dirs[d][1]))) return false;
  return true;
}
function scoreState(s,p){
  var e=opp(p), sc=0, held=heldCount(s,p), k, v, o, n, parts, q, prog, mine;
  var live={W:0, B:0}; /* checkers not parked on their owner's target slots */
  var liveKeys={W:[], B:[]};
  sc+=held*150;
  if(held===6) sc+=100000;
  sc-=heldCount(s,e)*170;
  sc+=barOf(s,e)*28 - barOf(s,p)*34;
  /* BEAR-OFF (the Belt race): a borne-off checker is permanent
     progress toward the second win, worth about a slot, and bearing
     off all 13 wins outright. Gathering across the Belt is worth
     more the closer it is to complete, so the computer brings its
     whole army across the line instead of leaving stragglers, and
     once the race is open it runs checkers off — hardest when it is
     behind on slots, since the off count is then the live path.
     Bear-off legality itself (exact die, oversize only from the
     checker farthest back) comes from the engine, so every move the
     computer weighs here is already a legal backgammon bear-off. */
  var offP=offOf(s,p), offE=offOf(s,e), gateP=gateOpen(s,p), gateE=gateOpen(s,e);
  var zoneP=zoneCount(s,p), zoneE=zoneCount(s,e);
  if(offP>=13) sc+=100000;
  sc += offP*160 - offE*160;
  sc += zoneP*zoneP*3.0 - zoneE*zoneE*3.0;
  if(gateP) sc+=250;
  if(gateE) sc-=250;
  if(gateP && heldCount(s,e)>held) sc += offP*40; /* race the exit when behind on slots */
  if(gateE && held>heldCount(s,e)) sc -= offE*40;
  for(k in s.b){
    v=s.b[k]; o=ownerOf(v); n=countOf(v,o); parts=k.split(","); q=+parts[0];
    prog = o==="W" ? q+7 : 7-q;
    if(prog>12) prog = 12+(prog-12)*0.3; /* staging near the far row is what counts; the back row itself is a commitment, not a reward */
    mine = o===p;
    if(targetSlots(o).indexOf(k)<0){ live[o]+=n; liveKeys[o].push(k); }
    sc += (mine?1:-1) * n * prog * 1.15;
    /* a checker parked on the far row is a dead end for the slot race
       — but once its owner's race is open it is one step from bearing
       off, so the waste penalty only applies while that race is shut */
    if(firstStepBlocked(s,k,o) && !(o===p ? gateP : gateE)) sc += (mine?-70:70) * n;
    if(n>=2){
      /* an anchor is an anchor everywhere, back rows included: every
         stack of 2+ earns the same protection bonus, and an enemy
         stack anywhere is scored as the same threat */
      sc += (mine?1:-1) * 10;
      /* ANCHOR IN HOME: two or more checkers on an enemy starting slot
         lock that slot for good. Nothing can ever knock them off — an
         anchor cannot be landed on, a bar re-entry onto an anchored
         slot is blocked, and no board move can reach the back row — so
         an anchored home slot is the strongest non-winning position in
         the game. The bonus is deliberately huge: it outweighs the
         dead-end penalty on both parked checkers and beats the value
         of taking one more fresh slot, so the computer anchors a home
         slot whenever it can, and fears the enemy doing the same. */
      if(targetSlots(o).indexOf(k)>=0) sc += (mine?1:-1) * 260; /* anchored occupation */
    }
    if(n===1 && blotInDanger(s,k,o)) sc += (mine?-13:13);
  }
  /* Far-column waste: on the enemy back row, the first checker on a
     held slot holds it and a second anchors it; every checker beyond
     that is stranded on a one-way column and out of the race. */
  ["W","B"].forEach(function(o){
    var ts=targetSlots(o), colN=0, useful=0, i, cv;
    for(i=0;i<6;i++){
      cv=countOf(val(s,ts[i]),o);
      colN+=cv;
      if(cv>=1) useful+=1;
      if(cv>=2) useful+=1;
    }
    var waste=colN-useful;
    /* with the race open the extra checkers are a queue to bear off,
       not waste — the penalty only applies while the race is shut */
    if(waste>0 && !(o===p ? gateP : gateE)) sc += (o===p ? -110 : 110) * waste;
  });
  /* Dead board: a side with no live checker and none on the bar can
     never take another slot — every checker it has is parked for good
     on the enemy back row. Heavy penalty, so in the endgame the
     computer keeps a runner alive instead of piling its last free
     checker onto a slot it already holds. */
  /* (with the race open, parked checkers can still bear off, so a
     board with no live runner is not dead — the penalty is waived) */
  if(barOf(s,p)===0 && live[p]===0 && held<6 && !gateP) sc-=2000;
  if(barOf(s,e)===0 && live[e]===0 && heldCount(s,e)<6 && !gateE) sc+=2000;
  /* Live checkers are the only way to take another slot, and they get
     precious as the count climbs: the more slots a side holds, the
     more each remaining runner is worth. This keeps the computer
     from rushing its whole army onto the back row early — it anchors
     what it takes, but it keeps runners coming for the slots it does
     not hold yet. */
  sc += live[p]*held*70 - live[e]*heldCount(s,e)*70;
  /* Endgame coverage: a missing slot can only be taken by a live
     checker lined up on one of its two approach rays (or by a checker
     coming off the bar, which starts the journey fresh). Once a side
     holds four or more slots, keeping a line on every missing slot is
     what keeps the win reachable — a runner parked on the wrong file
     can never come back for the slot it missed. */
  function coverage(side){
    if(barOf(s,side)>0) return 6-heldCount(s,side); /* a bar checker can still travel anywhere */
    var ts=targetSlots(side), cov=0, i, j, d;
    for(i=0;i<6;i++){
      if(ownerOf(val(s,ts[i]))===side) continue;
      var tp=ts[i].split(","), hit=false;
      for(j=0;j<liveKeys[side].length && !hit;j++){
        var cp=liveKeys[side][j].split(",");
        for(d=0; d<DIRS[side].length; d++){
          if(rayDist(+cp[0],+cp[1],+tp[0],+tp[1],DIRS[side][d])>=1){ hit=true; break; }
        }
      }
      if(hit) cov++;
    }
    return cov;
  }
  if(held>=4) sc += coverage(p)*150;
  if(heldCount(s,e)>=4) sc -= coverage(e)*150;
  return sc;
}
/* A "pile landing" drops a checker on a far-row slot that already holds
   two or more of the mover's own checkers: it adds nothing and strands
   the checker on the one-way back column. The computer avoids pile
   landings whenever a maximum-use alternative exists (legality itself
   is untouched — this only guides the computer's choices). */
function isPileLanding(s,p,m){
  return targetSlots(p).indexOf(m.to)>=0 && countOf(val(s,m.to),p)>=2;
}
function aiMoves(s,p,dice){
  var am=allowedMoves(s,p,dice);
  var filtered=am.filter(function(m){ return !isPileLanding(s,p,m); });
  return filtered.length? filtered : am;
}
function simulateGreedy(s,p,dice){
  var cur=s, rem=dice.slice(), guard=0;
  while(rem.length && guard++<6){
    var am=aiMoves(cur,p,rem);
    if(!am.length) break;
    var bm=null, bv=-Infinity, bns=null, i;
    for(i=0;i<am.length;i++){
      var ns=applyMove(cur,p,am[i]), vv=scoreState(ns,p)+Math.random()*2;
      if(vv>bv){ bv=vv; bm=am[i]; bns=ns; }
    }
    cur=bns; rem.splice(rem.indexOf(bm.die),1);
    if(hasWon(cur,p)) break;
  }
  return cur;
}
/* Plan a full AI turn. Returns a list of actions (moves, or a single
   slide) to apply in order. */
function planAITurn(s,dice){
  var p=s.turnPlayer, d1=dice[0], d2=dice[1], doubles=d1===d2;
  var full = doubles ? [d1,d1,d1,d1] : [d1,d2];
  if(doubles){
    var slides=genSlides(s.state,p,d1);
    var openSlides=slides.filter(function(sl){ return !isPileLanding(s.state,p,sl); });
    if(!openSlides.length && !allowedMoves(s.state,p,full.slice()).length) openSlides=slides;
    if(openSlides.length){
      var bs=-Infinity, bsl=null, i;
      for(i=0;i<openSlides.length;i++){
        var sv=scoreState(applySlide(s.state,p,openSlides[i]),p);
        if(sv>bs){ bs=sv; bsl=openSlides[i]; }
      }
      var greedyEnd=simulateGreedy(cloneState(s.state),p,full.slice());
      if(bs>=scoreState(greedyEnd,p)) return [bsl];
    }
  }
  var actions=[], cur=s.state, rem=full.slice(), guard=0;
  while(rem.length && guard++<6){
    var am=aiMoves(cur,p,rem);
    if(!am.length) break;
    var bm=null, bv=-Infinity, bns=null, j;
    for(j=0;j<am.length;j++){
      var ns=applyMove(cur,p,am[j]), vv=scoreState(ns,p)+Math.random()*3;
      if(vv>bv){ bv=vv; bm=am[j]; bns=ns; }
    }
    actions.push(bm); cur=bns; rem.splice(rem.indexOf(bm.die),1);
    if(hasWon(cur,p)) break;
  }
  return actions;
}

/* ---------------- Self tests (run in browser console + node) ---------------- */
function runSelfTests(withSim){
  var fails=[];
  function t(name,cond){ if(!cond) fails.push(name); }
  t("board has exactly 89 cells", BOARD.size===89);
  var sym=true; CELLS.forEach(function(c){ if(!BOARD.has((-c[0])+","+(-c[1]))) sym=false; });
  t("board is 180-degree symmetric", sym);
  t("white slots on board", W_SLOTS.every(function(k){ return BOARD.has(k); }));
  t("black slots on board", B_SLOTS.every(function(k){ return BOARD.has(k); }));
  var s0=newState(), nw=0, nb=0, stacks=0;
  Object.keys(s0.b).forEach(function(k){ if(s0.b[k]>0) nw+=s0.b[k]; else nb-=s0.b[k]; if(Math.abs(s0.b[k])!==1) stacks++; });
  t("setup: 13 white checkers", nw===13);
  t("setup: 13 black checkers", nb===13);
  t("setup: all singles", stacks===0);
  t("setup: white can move with a 1", genMoves(s0,"W",1).length>0);
  t("setup: black can move with a 6", genMoves(s0,"B",6).length>0);
  var fwd=true;
  [1,2,3,4,5,6].forEach(function(die){
    genMoves(s0,"W",die).forEach(function(m){
      var a=m.from.split(","), b=m.to.split(",");
      var dq=+b[0]-+a[0], dr=+b[1]-+a[1], ok=false;
      DIRS.W.forEach(function(dd){ if(dq===dd[0]*die && dr===dd[1]*die) ok=true; });
      if(!ok) fwd=false;
    });
  });
  t("setup: all white moves go forward in a straight line", fwd);
  var noSide=true;
  [1,2,3,4,5,6].forEach(function(die){
    genMoves(s0,"W",die).forEach(function(m){
      var a=m.from.split(","), b=m.to.split(",");
      if(+b[0]-+a[0]!==die) noSide=false;
    });
    genMoves(s0,"B",die).forEach(function(m){
      var a=m.from.split(","), b=m.to.split(",");
      if(+a[0]-+b[0]!==die) noSide=false;
    });
    genSlides({b:{"-3,0":2,"3,0":-2}, barW:0, barB:0},"W",die).forEach(function(m){
      var a=m.from.split(","), b=m.to.split(",");
      if(+b[0]-+a[0]!==die) noSide=false;
    });
  });
  t("no sideways moves: every move and Slide advances the full die toward the enemy", noSide);
  /* bar entry */
  var se={b:{}, barW:1, barB:0};
  t("entry: die selects the slot", genMoves(se,"W",3).some(function(m){ return m.type==="enter" && m.to===W_SLOTS[2]; }));
  se.b[W_SLOTS[2]]=-2;
  t("entry: anchored slot blocks that die", genMoves(se,"W",3).length===0);
  se.b[W_SLOTS[2]]=-1;
  var seAfter=genMoves(se,"W",3).length? applyMove(se,"W",genMoves(se,"W",3)[0]) : null;
  t("entry: lone enemy on the slot is hit to the bar", !!seAfter && seAfter.barB===1 && seAfter.barW===0 && seAfter.b[W_SLOTS[2]]===1);
  /* slide */
  var ss={b:{"-3,0":2, "-1,0":-1, "0,0":-2}, barW:0, barB:0};
  var sl=genSlides(ss,"W",4);
  t("slide: an enemy anchor mid-path blocks the Slide in that direction",
    sl.filter(function(m){ return m.to==="1,0"; }).length===0);
  var ssHit={b:{"-3,0":2, "-1,0":-1, "0,0":-1}, barW:0, barB:0};
  var slHit=genSlides(ssHit,"W",4).filter(function(m){ return m.to==="1,0"; });
  t("slide: with only enemy singles in the path the Slide is offered", slHit.length===1);
  if(slHit.length){
    var ssA=applySlide(ssHit,"W",slHit[0]);
    t("slide: lone enemies on the path are hit", ssA.barB===2);
    t("slide: pair lands whole", ssA.b["1,0"]===2 && !ssA.b["-3,0"]);
  }
  var ssOwn={b:{"-3,0":2, "-1,0":2, "0,0":-1}, barW:0, barB:0};
  var slOwn=genSlides(ssOwn,"W",4).filter(function(m){ return m.to==="1,0"; });
  t("slide: the pair's own anchor mid-path does not block the Slide", slOwn.length===1);
  if(slOwn.length){
    var ssOA=applySlide(ssOwn,"W",slOwn[0]);
    t("slide: own anchor passed over stands, enemy single beyond it is hit",
      ssOA.b["-1,0"]===2 && ssOA.barB===1 && ssOA.b["1,0"]===2);
  }
  var ss3={b:{"-3,0":3}, barW:0, barB:0};
  t("slide: a stack of 3 cannot slide", genSlides(ss3,"W",2).length===0);
  var ssBar={b:{"-3,0":2}, barW:1, barB:0};
  t("slide: never available while a checker is on the bar", genSlides(ssBar,"W",2).length===0);
  var ssEdge={b:{"5,0":2}, barW:0, barB:0};
  t("slide: cannot run past the board edge", genSlides(ssEdge,"W",4).filter(function(m){
    var a=m.from.split(","), dx=DIRS.W.some(function(dd){ return m.to===(+a[0]+dd[0]*4)+","+(+a[1]+dd[1]*4); });
    return dx; }).length===0);
  /* ---- doubles Slide, offered as a legal move of the roll ----
     Regression tests for the reported glitch: pairs on the board and
     a double-2s roll must offer the Slide (the number on one die, 2)
     through the same move generation the game offers moves from —
     offeredMoves, which computeAllowed consumes — for BOTH colors,
     alongside the ordinary peel of one checker off the pair. */
  var d2w={b:{"-3,0":2, "-1,0":-1, "0,1":-2}, barW:0, barB:0, offW:0, offB:0};
  var offD2W=offeredMoves(d2w,"W",[2,2,2,2]);
  var slideD2W=offD2W.filter(function(m){ return m.type==="slide" && m.from==="-3,0" && m.to==="-1,0"; });
  t("double 2s: the Slide is offered for a White pair", slideD2W.length===1);
  t("double 2s: peeling one checker off the White pair with a 2 is offered too",
    offD2W.some(function(m){ return m.type==="move" && m.from==="-3,0" && m.die===2; }));
  if(slideD2W.length){
    var d2wA=applySlide(d2w,"W",slideD2W[0]);
    t("double 2s: the White Slide executes — pair lands whole 2 forward", d2wA.b["-1,0"]===2 && !d2wA.b["-3,0"]);
    t("double 2s: the White Slide hits the lone enemy on its path", d2wA.barB===1);
    t("double 2s: the enemy anchor off the path is untouched", d2wA.b["0,1"]===-2);
  }
  var d2b={b:{"3,0":-2, "1,0":1, "0,-1":2}, barW:0, barB:0, offW:0, offB:0};
  var offD2B=offeredMoves(d2b,"B",[2,2,2,2]);
  var slideD2B=offD2B.filter(function(m){ return m.type==="slide" && m.from==="3,0" && m.to==="1,0"; });
  t("double 2s: the Slide is offered for a Black pair", slideD2B.length===1);
  t("double 2s: peeling one checker off the Black pair with a 2 is offered too",
    offD2B.some(function(m){ return m.type==="move" && m.from==="3,0" && m.die===2; }));
  if(slideD2B.length){
    var d2bA=applySlide(d2b,"B",slideD2B[0]);
    t("double 2s: the Black Slide executes — pair lands whole 2 forward", d2bA.b["1,0"]===-2 && !d2bA.b["3,0"]);
    t("double 2s: the Black Slide hits the lone enemy on its path", d2bA.barW===1);
    t("double 2s: the enemy anchor off the path is untouched", d2bA.b["0,-1"]===2);
  }
  t("double 2s: every offered Slide lands on the board (never off the edge, never borne off)",
    offD2W.concat(offD2B).every(function(m){ return m.type!=="slide" || (m.to && BOARD.has(m.to)); }));
  t("double 2s: after one die is spent the Slide is gone (it spends the whole roll) but the peel remains",
    (function(){ var o=offeredMoves(d2w,"W",[2,2,2]);
      return !o.some(function(m){ return m.type==="slide"; }) &&
             o.some(function(m){ return m.type==="move" && m.from==="-3,0" && m.die===2; }); })());
  t("double 2s: no Slide is offered on a non-doubles roll",
    !offeredMoves(d2w,"W",[2,3]).some(function(m){ return m.type==="slide"; }));
  t("double 2s: no Slide is offered while a checker is on the bar (bar first)",
    !offeredMoves({b:{"-3,0":2}, barW:1, barB:0, offW:0, offB:0},"W",[2,2,2,2])
      .some(function(m){ return m.type==="slide"; }));
  t("double 2s: a pair across the Belt cannot Slide off the board even with the race open",
    !offeredMoves({b:{"6,-1":2}, barW:0, barB:0, offW:11, offB:0},"W",[2,2,2,2])
      .some(function(m){ return m.type==="slide"; }));
  /* final-slot overshoot: RETIRED under the dual win, exactly as
     simmed — an over-long die never drops a checker onto the last
     slot. An exact-die landing stays a normal move. */
  var so2={b:{}, barW:0, barB:0}, i;
  for(i=0;i<6;i++) if(B_SLOTS[i]!=="7,-1") so2.b[B_SLOTS[i]]=1;
  so2.b["5,-1"]=1;
  t("overshoot retired: die above distance no longer lands the final slot",
    !genMoves(so2,"W",5).some(function(m){ return m.to==="7,-1"; }));
  t("overshoot retired: no move carries the overshoot flag anymore",
    !genMoves(so2,"W",5).some(function(m){ return m.overshoot; }));
  t("overshoot retired: exact die still lands the slot as a normal move",
    genMoves(so2,"W",2).some(function(m){ return m.to==="7,-1" && m.type==="move"; }));
  var so3={b:{}, barW:0, barB:0};
  for(i=0;i<4;i++) so3.b[B_SLOTS[i]]=1;
  so3.b["5,-1"]=1;
  t("overshoot retired: never offered while holding only 4 slots either",
    !genMoves(so3,"W",5).some(function(m){ return m.to==="7,-1"; }));
  /* ---- bear-off: the Belt and the race zone (Dec 26, 2026) ---- */
  t("the Belt: White's race zone starts at file +2, Black's at file -2",
    inRaceZone("2,0","W") && !inRaceZone("1,0","W") &&
    inRaceZone("-2,0","B") && !inRaceZone("-1,0","B") &&
    inRaceZone("7,-1","W") && inRaceZone("-7,1","B"));
  var bz={b:{}, barW:0, barB:0, offW:0, offB:0};
  bz.b["2,0"]=2; bz.b["3,0"]=2; bz.b["4,0"]=2; bz.b["5,0"]=2; bz.b["6,0"]=2; bz.b["7,-1"]=3;
  t("the Belt: the race opens with all 13 spread across the six-file zone — files the old two-row gate would have shut out",
    gateOpen(bz,"W")===true && zoneCount(bz,"W")===13);
  var bz2={b:{}, barW:0, barB:0, offW:0, offB:0};
  bz2.b["2,0"]=2; bz2.b["3,0"]=2; bz2.b["4,0"]=2; bz2.b["5,0"]=2; bz2.b["6,0"]=2; bz2.b["7,-1"]=2; bz2.b["1,0"]=1;
  t("the Belt: one checker still short of the Belt keeps the race closed",
    gateOpen(bz2,"W")===false);
  var bz3={b:{}, barW:0, barB:0, offW:5, offB:0};
  bz3.b["2,0"]=2; bz3.b["4,0"]=2; bz3.b["6,0"]=2; bz3.b["7,-1"]=2;
  t("the Belt: borne-off checkers count as across — the race stays open with the rest in the zone",
    gateOpen(bz3,"W")===true);
  var bzB={b:{}, barW:0, barB:0, offW:0, offB:0};
  bzB.b["-2,0"]=-3; bzB.b["-4,0"]=-3; bzB.b["-5,0"]=-3; bzB.b["-7,1"]=-4;
  t("the Belt: mirrored — Black's race opens with all 13 across Black's Belt",
    gateOpen(bzB,"B")===true);
  var boBar={b:{}, barW:1, barB:0, offW:11, offB:0};
  boBar.b["7,-1"]=1; boBar.b["2,0"]=1;
  t("bear-off: a checker on the bar closes the race",
    gateOpen(boBar,"W")===false &&
    genMoves(boBar,"W",2).every(function(m){ return m.type==="enter"; }));
  var boClosed={b:{}, barW:0, barB:0, offW:0, offB:0};
  boClosed.b["7,-1"]=1; boClosed.b["0,0"]=1;
  t("bear-off: the race is closed while any checker is still short of the Belt",
    gateOpen(boClosed,"W")===false);
  t("bear-off: with the race closed a back-file checker has no move off the end",
    !genMoves(boClosed,"W",3).some(function(m){ return m.type==="off" || m.from==="7,-1"; }));
  /* backgammon bear-off legality: exact dice, and the oversize rule */
  var boE={b:{}, barW:0, barB:0, offW:11, offB:0};
  boE.b["6,-1"]=1; boE.b["7,-2"]=1;
  t("bear-off: an exact die bears a checker off (distance 2 with a 2, distance 1 with a 1)",
    genMoves(boE,"W",2).some(function(m){ return m.type==="off" && m.from==="6,-1"; }) &&
    genMoves(boE,"W",1).some(function(m){ return m.type==="off" && m.from==="7,-2"; }));
  t("bear-off: a die smaller than the distance off moves within the zone instead",
    genMoves(boE,"W",1).some(function(m){ return m.type==="move" && m.from==="6,-1" && m.to==="7,-1"; }) &&
    !genMoves(boE,"W",1).some(function(m){ return m.type==="off" && m.from==="6,-1"; }));
  var boDeep={b:{}, barW:0, barB:0, offW:12, offB:0};
  boDeep.b["2,0"]=1;
  t("bear-off: an exact 6 carries a checker off from the Belt line itself (distance 6)",
    genMoves(boDeep,"W",6).some(function(m){ return m.type==="off" && m.from==="2,0"; }));
  t("bear-off: a 5 from the Belt line is a normal move, not an exit",
    !genMoves(boDeep,"W",5).some(function(m){ return m.type==="off"; }) &&
    genMoves(boDeep,"W",5).some(function(m){ return m.type==="move" && m.from==="2,0"; }));
  var boFar={b:{}, barW:0, barB:0, offW:11, offB:0};
  boFar.b["5,-1"]=1; boFar.b["7,-2"]=1;
  t("bear-off: an oversize die takes the checker farthest from the edge",
    genMoves(boFar,"W",6).some(function(m){ return m.type==="off" && m.from==="5,-1"; }));
  t("bear-off: an oversize die may NOT take a nearer checker off while a farther one stands",
    !genMoves(boFar,"W",6).some(function(m){ return m.type==="off" && m.from==="7,-2"; }));
  var boMove={b:{}, barW:0, barB:0, offW:11, offB:0};
  boMove.b["3,1"]=1; boMove.b["6,-1"]=1;
  t("bear-off: while a farther checker can be moved, an oversize die may not take the nearer checker off — it must move",
    !genMoves(boMove,"W",4).some(function(m){ return m.type==="off" && m.from==="6,-1"; }) &&
    !genMoves(boMove,"W",4).some(function(m){ return m.type==="off" && m.from==="3,1"; }) &&
    genMoves(boMove,"W",4).some(function(m){ return m.type==="move" && m.from==="3,1" && m.to==="7,-3"; }));
  t("bear-off: the same roll can offer an exit and an in-zone move — the player chooses",
    genMoves(boMove,"W",2).some(function(m){ return m.type==="off" && m.from==="6,-1"; }) &&
    genMoves(boMove,"W",2).some(function(m){ return m.type==="move" && m.from==="3,1"; }));
  var boA=applyMove(boE,"W",genMoves(boE,"W",1).filter(function(m){ return m.type==="off" && m.from==="7,-2"; })[0]);
  t("bear-off: applying an off move removes the checker and counts it off",
    boA.offW===12 && !boA.b["7,-2"] && boA.b["6,-1"]===1);
  var boW={b:{}, barW:0, barB:0, offW:12, offB:0};
  boW.b["7,-3"]=1;
  var boWA=applyMove(boW,"W",genMoves(boW,"W",4).filter(function(m){ return m.type==="off"; })[0]);
  t("bear-off: bearing off the 13th checker wins", boWA.offW===13 && hasWon(boWA,"W"));
  var boS={b:{}, barW:0, barB:0, offW:11, offB:0};
  boS.b["6,-1"]=2;
  t("bear-off: the Slide can never bear a pair off, even with the race open",
    genSlides(boS,"W",1).concat(genSlides(boS,"W",3)).every(function(m){ return !!m.to && BOARD.has(m.to); }));
  var boB={b:{}, barW:0, barB:0, offW:0, offB:11};
  boB.b["-7,1"]=-1; boB.b["-6,1"]=-1;
  t("bear-off: mirrored for Black — exact dice bear off White's end, and an oversize die may not pass the farthest checker",
    gateOpen(boB,"B")===true &&
    genMoves(boB,"B",1).some(function(m){ return m.type==="off" && m.from==="-7,1"; }) &&
    genMoves(boB,"B",2).some(function(m){ return m.type==="off" && m.from==="-6,1"; }) &&
    !genMoves(boB,"B",2).some(function(m){ return m.type==="off" && m.from==="-7,1"; }));
  t("bear-off: Undo snapshot (clone) carries the off counts, so Undo restores a borne-off checker",
    (function(){ var c=cloneState(boA); return c.offW===12 && cloneState(boE).offW===11; })());
  t("strategy: AI bears off once its race is open (across the Belt)", (function(){
    var st={b:{}, barW:0, barB:0, offW:10, offB:0};
    st.b["7,-1"]=1; st.b["6,-1"]=1; st.b["6,0"]=1;
    var acts=planAITurn({state:st, turnPlayer:"W"}, [2,3]), end=st, a, sawOff=false;
    for(a=0;a<acts.length;a++){
      if(acts[a].type==="off") sawOff=true;
      end = acts[a].type==="slide" ? applySlide(end,"W",acts[a]) : applyMove(end,"W",acts[a]);
    }
    return sawOff && end.offW>10;
  })());
  t("win: holding all six target slots wins", (function(){
    var sw={b:{}, barW:0, barB:0}; B_SLOTS.forEach(function(k){ sw.b[k]=1; }); return hasWon(sw,"W");
  })());
  /* strategy: an anchor in the enemy home is a boss move — the second
     checker locks the slot forever, so it must far outscore leaving a
     lone checker there, for both colors, and the side facing an enemy
     anchor must score it as a serious threat. */
  var loneW={b:{}, barW:0, barB:0}; loneW.b[B_SLOTS[0]]=1;
  var anchW={b:{}, barW:0, barB:0}; anchW.b[B_SLOTS[0]]=2;
  t("strategy: anchor in home far outscores a lone checker there (White)",
    scoreState(anchW,"W")-scoreState(loneW,"W")>150);
  var loneB={b:{}, barW:0, barB:0}; loneB.b[W_SLOTS[0]]=-1;
  var anchB={b:{}, barW:0, barB:0}; anchB.b[W_SLOTS[0]]=-2;
  t("strategy: anchor in home far outscores a lone checker there (Black)",
    scoreState(anchB,"B")-scoreState(loneB,"B")>150);
  t("strategy: an enemy anchor in home scores as a serious threat",
    scoreState(loneB,"W")-scoreState(anchB,"W")>150);
  /* strategy, behavioral: with a checker already on an enemy slot and
     a second checker one step away, the AI spends the die to anchor
     the slot instead of taking a fresh slot or advancing elsewhere. */
  t("strategy: AI anchors a home slot when it can (White)", (function(){
    var st={b:{}, barW:0, barB:0};
    st.b[B_SLOTS[0]]=1; st.b["6,-1"]=1; st.b["0,0"]=1;
    var acts=planAITurn({state:st, turnPlayer:"W"}, [1,2]), end=st, a;
    for(a=0;a<acts.length;a++) end = acts[a].type==="slide" ? applySlide(end,"W",acts[a]) : applyMove(end,"W",acts[a]);
    return val(end,B_SLOTS[0])===2;
  })());
  t("strategy: AI anchors a home slot when it can (Black)", (function(){
    var st={b:{}, barW:0, barB:0};
    st.b[W_SLOTS[0]]=-1; st.b["-6,1"]=-1; st.b["0,0"]=-1;
    var acts=planAITurn({state:st, turnPlayer:"B"}, [1,2]), end=st, a;
    for(a=0;a<acts.length;a++) end = acts[a].type==="slide" ? applySlide(end,"B",acts[a]) : applyMove(end,"B",acts[a]);
    return val(end,W_SLOTS[0])===-2;
  })());
  /* anchors everywhere (cemented Dec 26, 2026): a stack of 2+ is an
     anchor on EVERY hex, including both players' two back rows. No
     move or Slide can land on one, nothing sweeps one to the bar,
     and the old back-rows exception is gone entirely. */
  var an1={b:{}, barW:0, barB:0}; an1.b[B_SLOTS[0]]=-3; an1.b["5,-1"]=1;
  t("anchors everywhere: an enemy single move cannot land on your anchored stack on your starting slot",
    !genMoves(an1,"W",2).some(function(m){ return m.to===B_SLOTS[0]; }) && !canLand(an1,"W",B_SLOTS[0]));
  t("anchors everywhere: the anchored stack on the back rows stays put",
    an1.b[B_SLOTS[0]]===-3 && an1.barB===0);
  var an2={b:{}, barW:0, barB:0}; an2.b["6,-1"]=-2; an2.b["4,-1"]=1;
  t("anchors everywhere: an enemy single move cannot land on your anchored stack on your second row either",
    !genMoves(an2,"W",2).some(function(m){ return m.to==="6,-1"; }) && an2.b["6,-1"]===-2 && an2.barB===0);
  var an3={b:{}, barW:0, barB:0}; an3.b["-6,1"]=2; an3.b["-4,1"]=-1;
  t("anchors everywhere: mirrored — Black cannot land on White's anchored second-row stack",
    !genMoves(an3,"B",2).some(function(m){ return m.to==="-6,1"; }) && an3.b["-6,1"]===2 && an3.barW===0);
  var an4={b:{}, barW:0, barB:0}; an4.b[W_SLOTS[0]]=2; an4.b["-5,1"]=-1;
  t("anchors everywhere: Black cannot land on White's anchored starting slot",
    !genMoves(an4,"B",2).some(function(m){ return m.to===W_SLOTS[0]; }) && an4.b[W_SLOTS[0]]===2 && an4.barW===0);
  t("anchors everywhere: for every die, no generated move lands on an anchored back-row stack", (function(){
    var st={b:{}, barW:0, barB:0}; st.b["-6,1"]=3; st.b["-4,1"]=-1; st.b["-5,2"]=-1;
    for(var d=1; d<=6; d++) if(genMoves(st,"B",d).some(function(m){ return m.to==="-6,1"; })) return false;
    return st.b["-6,1"]===3 && st.barW===0;
  })());
  t("anchors everywhere: an opposing stack on your starting slot still blocks re-entry", (function(){
    var se={b:{}, barW:0, barB:1}; se.b[B_SLOTS[2]]=2; return genMoves(se,"B",3).length===0;
  })());
  t("anchors everywhere: re-entry stacking on your own slot stays legal — and is now a real anchor", (function(){
    var se={b:{}, barW:0, barB:1}; se.b[B_SLOTS[2]]=-1;
    var ms=genMoves(se,"B",3);
    if(!ms.some(function(m){ return m.type==="enter" && m.to===B_SLOTS[2]; })) return false;
    var after=applyMove(se,"B",ms[0]);
    return after.b[B_SLOTS[2]]===-2 && !canLand(after,"W",B_SLOTS[2]);
  })());
  var anS={b:{"3,-1":2}, barW:0, barB:0}; anS.b[B_SLOTS[0]]=-3;
  t("anchors everywhere: a Slide cannot land on an anchored starting-slot stack",
    genSlides(anS,"W",4).filter(function(m){ return m.to===B_SLOTS[0]; }).length===0);
  var anS2={b:{"2,-1":2}, barW:0, barB:0}; anS2.b["6,-1"]=-2;
  t("anchors everywhere: a Slide cannot land on an anchored second-row stack",
    genSlides(anS2,"W",4).filter(function(m){ return m.to==="6,-1"; }).length===0);
  var anP={b:{"3,-1":2}, barW:0, barB:0}; anP.b["6,-1"]=-2;
  t("anchors everywhere: a Slide whose path crosses an anchored back-row stack is blocked, and the stack stands",
    genSlides(anP,"W",4).filter(function(m){ return m.to===B_SLOTS[0]; }).length===0 &&
    anP.b["6,-1"]===-2 && anP.barB===0);
  var anP2={b:{"-3,1":-2}, barW:0, barB:0}; anP2.b["-6,1"]=2;
  t("anchors everywhere: mirrored — a Black Slide cannot land on or cross White's anchored back-row stack",
    genSlides(anP2,"B",4).filter(function(m){ return m.to===W_SLOTS[0]; }).length===0 &&
    anP2.b["-6,1"]===2 && anP2.barW===0);
  t("anchors everywhere: no move application sends a whole back-row stack to the bar", (function(){
    /* applyMove/applySlide only ever hit a lone checker: even a
       hand-built "move" onto an anchored back-row stack leaves the
       stack standing and the bar untouched */
    var st={b:{}, barW:0, barB:0}; st.b["6,-1"]=-2; st.b["4,-1"]=1;
    var a=applyMove(st,"W",{type:"move", from:"4,-1", to:"6,-1", die:2});
    if(a.barB!==0) return false;
    var st2={b:{"3,-1":2}, barW:0, barB:0}; st2.b[B_SLOTS[0]]=-3;
    var path=["4,-1","5,-1","6,-1",B_SLOTS[0]];
    var b=applySlide(st2,"W",{type:"slide", from:"3,-1", to:B_SLOTS[0], die:2, path:path});
    return b.barB===0; /* the Slide's hit logic sweeps singles only — the stack never reaches the bar */
  })());
  var anN={b:{"0,0":-2, "-2,0":1}, barW:0, barB:0};
  t("anchors everywhere: a stack mid-board is an anchor too (rule is uniform)",
    !genMoves(anN,"W",2).some(function(m){ return m.to==="0,0"; }));
  t("strategy: stacking your own back rows earns the same anchor bonus as anywhere", (function(){
    var s1={b:{}, barW:0, barB:0}; s1.b[W_SLOTS[0]]=1;
    var s2={b:{}, barW:0, barB:0}; s2.b[W_SLOTS[0]]=2;
    var r1={b:{}, barW:0, barB:0}; r1.b["-6,1"]=1;
    var r2={b:{}, barW:0, barB:0}; r2.b["-6,1"]=2;
    var m1={b:{}, barW:0, barB:0}; m1.b["0,0"]=1;
    var m2={b:{}, barW:0, barB:0}; m2.b["0,0"]=2;
    return scoreState(s2,"W")-scoreState(s1,"W")>5 && scoreState(r2,"W")-scoreState(r1,"W")>5 &&
           Math.abs((scoreState(s2,"W")-scoreState(s1,"W"))-(scoreState(m2,"W")-scoreState(m1,"W")))<20;
  })());
  t("strategy: the AI treats the human's anchored back-row stack as unlandable", (function(){
    /* Black to move with a checker in range of White's anchored
       second-row stack: no planned action may land on it, and the
       stack must still stand when the turn ends */
    var st={b:{}, barW:0, barB:0}; st.b["-6,1"]=2; st.b["-4,1"]=-1; st.b["0,0"]=-1; st.b["5,0"]=-1;
    var acts=planAITurn({state:st, turnPlayer:"B"}, [2,3]), end=st, a;
    for(a=0;a<acts.length;a++){
      if(acts[a].to==="-6,1") return false;
      end = acts[a].type==="slide" ? applySlide(end,"B",acts[a]) : applyMove(end,"B",acts[a]);
    }
    return val(end,"-6,1")===2 && end.barW===0;
  })());
  /* stacking beyond two: a stack is NOT capped at a pair. A third and
     a fourth checker land on an own stack through the same offered
     moves the game deals from, the top checker peels off a tall stack,
     bar entry can grow a stack, and a Slide can land on an own pair
     to make four. (Regression suite for the report that the 3D game
     acted as if stacks stopped at two.) */
  var st3={b:{"0,0":2, "-2,0":1}, barW:0, barB:0, offW:0, offB:0};
  var st3mv=offeredMoves(st3,"W",[2,5]).filter(function(m){ return m.type==="move" && m.from==="-2,0" && m.to==="0,0"; });
  t("stacking: a third checker is offered onto an own pair", st3mv.length===1);
  if(st3mv.length) t("stacking: applying it makes a stack of 3", applyMove(st3,"W",st3mv[0]).b["0,0"]===3);
  var st4={b:{"0,0":3, "-2,0":1}, barW:0, barB:0, offW:0, offB:0};
  var st4mv=offeredMoves(st4,"W",[2,5]).filter(function(m){ return m.type==="move" && m.from==="-2,0" && m.to==="0,0"; });
  t("stacking: a fourth checker is offered onto an own triple", st4mv.length===1);
  if(st4mv.length) t("stacking: applying it makes a stack of 4", applyMove(st4,"W",st4mv[0]).b["0,0"]===4);
  t("stacking: the top checker peels off a stack of 4", (function(){
    var s5={b:{"0,0":4}, barW:0, barB:0, offW:0, offB:0};
    var ms=genMoves(s5,"W",1).filter(function(m){ return m.from==="0,0"; });
    return ms.length>0 && applyMove(s5,"W",ms[0]).b["0,0"]===3;
  })());
  t("stacking: bar entry grows an own triple to a stack of 4", (function(){
    var se={b:{}, barW:1, barB:0, offW:0, offB:0}; se.b[W_SLOTS[1]]=3;
    var ms=genMoves(se,"W",2).filter(function(m){ return m.type==="enter"; });
    return ms.length===1 && applyMove(se,"W",ms[0]).b[W_SLOTS[1]]===4;
  })());
  t("stacking: a Slide may land on an own pair, making a stack of 4", (function(){
    var ss={b:{"-3,0":2, "1,0":2}, barW:0, barB:0, offW:0, offB:0};
    var sl=genSlides(ss,"W",4).filter(function(m){ return m.to==="1,0"; });
    return sl.length===1 && applySlide(ss,"W",sl[0]).b["1,0"]===4;
  })());
  t("stacking: a Black stack grows past two the same way", (function(){
    var sb={b:{"0,0":-3, "2,0":-1}, barW:0, barB:0, offW:0, offB:0};
    var ms=offeredMoves(sb,"B",[2,5]).filter(function(m){ return m.type==="move" && m.from==="2,0" && m.to==="0,0"; });
    return ms.length===1 && applyMove(sb,"B",ms[0]).b["0,0"]===-4;
  })());
  /* legality engine */
  var sl1={b:{"-7,1":1}, barW:0, barB:0};
  t("legality: lone checker can spend both dice", maxUsable(sl1,"W",[1,2])===2);
  var sl2={b:{"7,-1":1}, barW:0, barB:0};
  t("legality: a lone back-file checker bears off through its open race (one die, then the board is empty)",
    maxUsable(sl2,"W",[3,4])===1 && genMoves(sl2,"W",3).some(function(m){ return m.type==="off"; }));
  var sl3={b:{}, barW:2, barB:0};
  sl3.b[W_SLOTS[0]]=-2; /* slot 1 anchored by black */
  t("legality: with dice 1-2 and slot 1 blocked, one entry lands",
    maxUsable(sl3,"W",[1,2])>=1 && allowedMoves(sl3,"W",[1,2]).every(function(m){ return m.type==="enter"; }));
  if(withSim){
    /* deterministic sims: seeded RNG, restored afterwards */
    var realRandom=Math.random, seedState=987654321;
    Math.random=function(){ seedState=(seedState*1103515245+12345)&0x7fffffff; return seedState/0x80000000; };
    var results=[];
    for(var g=0; g<60; g++){
      var gs={state:newState(), turnPlayer:"W"}, turns=0, winner=null;
      while(turns++<1500){
        var dd=[1+Math.floor(Math.random()*6), 1+Math.floor(Math.random()*6)];
        var acts=planAITurn(gs,dd), a;
        for(a=0;a<acts.length;a++){
          gs.state = acts[a].type==="slide" ? applySlide(gs.state,gs.turnPlayer,acts[a])
                                            : applyMove(gs.state,gs.turnPlayer,acts[a]);
          if(hasWon(gs.state,gs.turnPlayer)){ winner=gs.turnPlayer; break; }
        }
        if(winner) break;
        gs.turnPlayer=opp(gs.turnPlayer);
      }
      results.push(winner? winner+(offOf(gs.state,winner)>=13?" by bear-off":" by slots")+" in "+turns : "NO WINNER in "+turns);
    }
    Math.random=realRandom;
    t("simulation: all 60 AI-vs-AI games finish with a winner",
      results.length===60 && results.every(function(r){ return r.indexOf("NO WINNER")!==0; }));
    t("simulation: both win types occur across the 60 games (slots "+results.filter(function(r){ return r.indexOf("by slots")>=0; }).length+
      ", bear-off "+results.filter(function(r){ return r.indexOf("by bear-off")>=0; }).length+")",
      results.some(function(r){ return r.indexOf("by slots")>=0; }) &&
      results.some(function(r){ return r.indexOf("by bear-off")>=0; }));
  }
  return fails;
}

module.exports={BOARD,CELLS,W_SLOTS,B_SLOTS,DIRS,opp,ownSlots,targetSlots,val,ownerOf,countOf,barOf,offOf,cloneState,newState,stateKey,heldCount,missingSlot,inRaceZone,zoneCount,gateOpen,canLand,addChecker,rayDist,genMoves,applyMove,genSlides,applySlide,maxUsable,allowedMoves,offeredMoves,hasWon,scoreState,aiMoves,planAITurn,runSelfTests};
