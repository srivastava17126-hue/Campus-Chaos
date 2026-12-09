
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
app.use(express.static(path.join(__dirname, "public")));
app.get("/healthz", (_req, res) => res.status(200).json({ ok: true, app: "campus-chaos" }));

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const COLORS = ["#31d7ff", "#ff7b45", "#b58cff", "#a8ed62"];
const MAX_PLAYERS = 4;
const MATCH_MS = 120000;

function code() { return String(Math.floor(1000 + Math.random() * 9000)); }
function newRoom(hostId) {
  let id; do { id = code(); } while (rooms.has(id));
  const room = { id, hostId, status:"lobby", players:{}, startedAt:null, endsAt:null, lastTick:Date.now(), obstacles:[], event:"", eventAt:0 };
  rooms.set(id, room); return room;
}
function publicRoom(r) {
  return { id:r.id, status:r.status, players:Object.values(r.players).map(p=>({id:p.id,name:p.name,color:p.color,x:p.x,z:p.z,score:p.score,alive:p.alive,ready:p.ready,place:p.place,y:p.y||0})), startedAt:r.startedAt, endsAt:r.endsAt, event:r.event, eventAt:r.eventAt };
}
function emitRoom(r) { io.to(r.id).emit("state", publicRoom(r)); }
function cleanName(s) { return String(s||"PLAYER").replace(/[<>]/g,"").trim().slice(0,12) || "PLAYER"; }

io.on("connection", socket => {
  socket.on("host:create", (_, cb) => {
    const r = newRoom(socket.id); socket.join(r.id);
    cb && cb({ok:true, room:r.id, state:publicRoom(r), url:`/`});
  });
  socket.on("player:join", ({room,name}, cb) => {
    const r=rooms.get(String(room||""));
    if(!r) return cb && cb({ok:false,error:"Room not found. Ask the host to create a new room."});
    if(r.status!=="lobby") return cb && cb({ok:false,error:"This match has already started."});
    if(Object.keys(r.players).length>=MAX_PLAYERS) return cb && cb({ok:false,error:"Room is full. Maximum four players."});
    const idx=Object.keys(r.players).length;
    const p={id:socket.id,name:cleanName(name),color:COLORS[idx],x:-4.5+idx*3,z:5,score:0,alive:true,ready:false,place:null,vx:0,vz:0,boost:0,invuln:0,y:0,vy:0,grounded:true,jumpLatch:false,hitLock:0,cp1:false,cp2:false,finished:false};
    r.players[socket.id]=p; socket.join(r.id); socket.data.room=r.id; socket.data.role="player";
    cb && cb({ok:true, playerId:socket.id, color:p.color, state:publicRoom(r)});
    emitRoom(r);
  });
  socket.on("player:input", input => {
    const r=rooms.get(socket.data.room); if(!r||r.status!=="playing") return;
    const p=r.players[socket.id]; if(!p||!p.alive) return;
    p.input={x:clamp(Number(input.x)||0,-1,1),z:clamp(Number(input.z)||0,-1,1),jump:!!input.jump,dash:!!input.dash};
    if(p.input.dash && p.boost<=0){p.boost=650;p.invuln=350;}
  });
  socket.on("player:ready", () => {
    const r=rooms.get(socket.data.room); if(!r) return;
    const p=r.players[socket.id]; if(p) p.ready=true; emitRoom(r);
  });
  socket.on("host:start", roomId => {
    const r=rooms.get(String(roomId)); if(!r||r.hostId!==socket.id) return;
    if(Object.keys(r.players).length<1) return;
    r.status="playing"; r.startedAt=Date.now(); r.endsAt=r.startedAt+MATCH_MS;
    r.event="GO!"; r.eventAt=Date.now(); emitRoom(r);
  });
  socket.on("host:reset", roomId => {
    const r=rooms.get(String(roomId)); if(!r||r.hostId!==socket.id) return;
    r.status="lobby"; r.startedAt=null; r.endsAt=null; r.event=""; r.eventAt=0;
    Object.values(r.players).forEach((p,i)=>{p.x=-4.5+i*3;p.z=5;p.score=0;p.alive=true;p.place=null;p.vx=0;p.vz=0;p.boost=0;p.invuln=0;p.input=null;p.ready=false;p.y=0;p.vy=0;p.grounded=true;p.jumpLatch=false;p.hitLock=0;p.cp1=false;p.cp2=false;p.finished=false;});
    emitRoom(r);
  });
  socket.on("disconnect",()=>{
    for(const r of rooms.values()){
      if(r.players[socket.id]){ delete r.players[socket.id]; emitRoom(r); }
      if(r.hostId===socket.id && Object.keys(r.players).length===0) rooms.delete(r.id);
    }
  });
});
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}

setInterval(()=>{
  const now=Date.now();
  for(const r of rooms.values()){
    if(r.status!=="playing") continue;
    const dt=Math.min(0.05,(now-r.lastTick)/1000); r.lastTick=now;
    const elapsed=(now-r.startedAt)/1000;
    for(const p of Object.values(r.players)){
      if(!p.alive) continue;
      const inp=p.input||{x:0,z:0,jump:false,dash:false};
      const speed=p.boost>0?10.5:7.2;
      if(p.boost>0)p.boost=Math.max(0,p.boost-dt*1000);
      if(p.invuln>0)p.invuln=Math.max(0,p.invuln-dt*1000);
      const len=Math.hypot(inp.x,inp.z)||1;
      const targetX=(inp.x/len)*speed, targetZ=(inp.z/len)*speed;
      p.vx+=(targetX-p.vx)*Math.min(1,dt*9);
      p.vz+=(targetZ-p.vz)*Math.min(1,dt*9);
      p.x+=p.vx*dt; p.z+=p.vz*dt;
      p.x=clamp(p.x,-8.8,8.8);
      // Course progresses toward north (-Z); lateral boundary and course gaps.
      if(inp.jump && !p.jumpLatch && p.grounded){p.vy=7.8;p.grounded=false;}
      p.jumpLatch=inp.jump;
      if(!p.grounded){p.y+=p.vy*dt;p.vy-=20*dt;if(p.y<=0){p.y=0;p.vy=0;p.grounded=true;}}
      if(p.hitLock>0)p.hitLock-=dt*1000;
      const gap1 = elapsed>25 && elapsed<54 && p.z>-1.2 && p.z<1.2 && Math.abs(p.x)<3.5 && p.y<.55;
      const gap2 = elapsed>55 && elapsed<86 && p.z>-7.0 && p.z<-4.7 && (Math.floor((p.x+9)/3)%2===0) && p.y<.55;
      // Sweeper impact zone: jump over it or be knocked backwards.
      if(Math.abs(p.z+2.5)<.48 && Math.abs(p.x)<6.3 && p.y<1.15 && p.hitLock<=0 && p.invuln<=0){p.vz=6.5;p.vx+=(p.x>=0?-1:1)*2.4;p.hitLock=900;r.event=p.name+" GOT SWEPT!";r.eventAt=now;}
      if(p.z < -13.8 || p.z > 11.8 || gap1 || gap2){
        if(p.invuln<=0){p.alive=false;p.place=Object.values(r.players).filter(q=>!q.alive).length;}
      }
      if(inp.jump && p.z < -11.5){ p.score+=1; }
      // Scoring checkpoints and token lanes
      if(Math.abs(p.x)<1.3 && p.z<-2 && p.z>-4 && !p.cp1){p.score+=100;p.cp1=true;r.event="CHECKPOINT +100";r.eventAt=now;}
      if(Math.abs(p.x)>5.5 && p.z<-7 && p.z>-10 && !p.cp2){p.score+=150;p.cp2=true;r.event="BONUS TOKEN +150";r.eventAt=now;}
      if(p.z<-12.8 && !p.finished){p.finished=true;p.score+=500;p.place=1;p.alive=false;r.event=p.name+" FINISHED!";r.eventAt=now;}
    }
    if(now>=r.endsAt || Object.values(r.players).every(p=>!p.alive)){
      r.status="results"; r.event="MATCH COMPLETE"; r.eventAt=now;
      const ranked=Object.values(r.players).sort((a,b)=>(b.score-a.score));
      ranked.forEach((p,i)=>p.place=i+1);
    }
    emitRoom(r);
  }
},50);

server.listen(PORT,()=>console.log(`Campus Chaos running on http://localhost:${PORT}`));
