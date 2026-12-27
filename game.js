import * as THREE from './three.module.js';

// ABYSS-09 — a self-contained, procedural survival run.
const canvas = document.querySelector('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: innerWidth >= 700, alpha: false });
const renderPixelRatio = () => Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1 : 1.35);
renderer.setPixelRatio(renderPixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06161c);
scene.fog = new THREE.FogExp2(0x09252b, 0.0125);
const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 150);
const clock = new THREE.Clock();
const ui = Object.fromEntries(['hud','title-screen','pause-screen','end-screen','loading','start-button','resume-button','restart-button','again-button','pause-button','objective-title','objective-copy','objective-count','objective-progress','health-value','health-bar','oxygen-value','oxygen-bar','stamina-value','stamina-bar','scrap-count','core-count','sector-name','depth-readout','weapon-icon','weapon-slot','weapon-name','ammo-count','toast','interact-prompt','boss-hud','boss-name','boss-phase','boss-bar','boss-health','hit-flash','end-kicker','end-title','end-copy','run-stats'].map(id=>[id,document.getElementById(id)]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const geometryCache={box:new Map(),cylinder:new Map(),sphere:new Map()};
const material=(color,roughness=.8,metalness=.1,emissive=0x000000)=>new THREE.MeshStandardMaterial({color,roughness,metalness,emissive,emissiveIntensity:1});
const basicMaterials=new Map();
function basicMaterial(color){if(!basicMaterials.has(color))basicMaterials.set(color,new THREE.MeshBasicMaterial({color}));return basicMaterials.get(color);}
function cachedGeometry(type,key,create){const cache=geometryCache[type];if(!cache.has(key))cache.set(key,create());return cache.get(key);}
const mats={floor:material(0x243b3a),wall:material(0x344c49),dark:material(0x111f22),rust:material(0x684d3d),steel:material(0x607a77,.48,.72),yellow:material(0xc38d40,.6,.35,0x231300),cyan:material(0x65d8d0,.4,.25,0x46c9bd),glass:new THREE.MeshPhysicalMaterial({color:0x6ab5b0,roughness:.18,metalness:.1,transparent:true,opacity:.35}),red:material(0xdc584b,.4,.1,0x662219),coral:material(0x925c5d,.88,.05,0x22090e)};
scene.add(new THREE.HemisphereLight(0x7db5af,0x101a1d,1.15));
const ambient=new THREE.DirectionalLight(0x8ccac8,1.35); ambient.position.set(-14,28,8); scene.add(ambient);
const rimLight=new THREE.DirectionalLight(0x237984,1.15); rimLight.position.set(12,10,-22);scene.add(rimLight);
const pointLights=[];
function addLight(pos,color,intensity,distance){const l=new THREE.PointLight(color,intensity,distance,1.6);l.position.copy(pos);scene.add(l);pointLights.push(l);return l;}
let gameState='title',gameTime=0,elapsed=0,kills=0,lockTarget=null,toastTimer=0,flashTimer=0;
const keys=new Set(),enemies=[],projectiles=[],pickups=[],props=[],decor=[],effects=[];
const projectilePool=[], burstPool=[], projectileMaterials=new Map(), burstMaterials=new Map();
const smallSphereGeometry=cachedGeometry('sphere','pool|6|5',()=>new THREE.SphereGeometry(1,6,5));
const player={pos:vec(0,0,8),vel:vec(),health:100,oxygen:100,stamina:100,scrap:0,cores:0,weapon:0,face:vec(0,0,-1),fireCooldown:0,invuln:0,attack:0,boost:false,damage:18};
const weapons=[{name:'CUCHILLO DE BUCEO',icon:'⌁',damage:26,range:3.1,rate:.38},{name:'ARPÓN NEUMÁTICO',icon:'↗',damage:42,range:29,rate:.72},{name:'SONIDO / ELECTRICIDAD',icon:'ϟ',damage:65,range:24,rate:1.05},{name:'ARPÓN EXPLOSIVO',icon:'◈',damage:110,range:27,rate:1.3}];
let stage=0,craftUnlocked=false,finalSpawned=false,runEnded=false;
const stageNames=['ACCESO EXTERIOR','ANILLO HABITAT','SECTOR ELÉCTRICO','BLOQUEO DE PRESIÓN','POZO HADAL'];
const stageObjectives=[['Recupera suministros','Busca 3 contenedores de chatarra. El banco de fabricación sigue activo.'],['Equípate','Fabrica el arpón neumático en el banco de fabricación.'],['Recupera los núcleos','Tres guardianes custodian los núcleos del sector.'],['Abre la compuerta abisal','Regresa al bloqueo central de presión.'],['Derrota a Papayo','Acaba con el depredador superior. Usa las rejillas de oxígeno.']];
const env=new THREE.Group();scene.add(env);
const worldFloor=new THREE.Mesh(new THREE.CircleGeometry(54,96),mats.floor);worldFloor.rotation.x=-Math.PI/2;worldFloor.position.y=-.12;env.add(worldFloor);
const floorGrid=new THREE.GridHelper(106,44,0x52817c,0x315b58);floorGrid.position.y=-.09;floorGrid.material.transparent=true;floorGrid.material.opacity=.2;env.add(floorGrid);
const outerRing=new THREE.Mesh(new THREE.TorusGeometry(42,.45,8,128),mats.dark);outerRing.rotation.x=Math.PI/2;outerRing.position.y=.12;env.add(outerRing);
const innerRing=new THREE.Mesh(new THREE.TorusGeometry(24,.18,6,128),mats.cyan);innerRing.rotation.x=Math.PI/2;innerRing.position.y=.08;innerRing.material.transparent=true;innerRing.material.opacity=.3;env.add(innerRing);
function addBox(parent,pos,size,mat,rotY=0){const key=`${size[0]}|${size[1]}|${size[2]}`;const geometry=cachedGeometry('box',key,()=>new THREE.BoxGeometry(...size));const m=new THREE.Mesh(geometry,mat);m.position.copy(pos);m.rotation.y=rotY;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function addCylinder(parent,pos,rTop,rBot,h,mat,segments=12){const key=`${rTop}|${rBot}|${h}|${segments}`;const geometry=cachedGeometry('cylinder',key,()=>new THREE.CylinderGeometry(rTop,rBot,h,segments));const m=new THREE.Mesh(geometry,mat);m.position.copy(pos);m.castShadow=true;parent.add(m);return m;}
function addSphere(parent,pos,scale,mat,segments=16){const key=`${segments}|${Math.max(8,segments>>1)}`;const geometry=cachedGeometry('sphere',key,()=>new THREE.SphereGeometry(1,segments,Math.max(8,segments>>1)));const m=new THREE.Mesh(geometry,mat);m.position.copy(pos);m.scale.set(...scale);m.castShadow=true;parent.add(m);return m;}
let glowIndex=0;
function addGlow(pos,color=0x55dcd0,size=.16){const bulb=addSphere(env,pos,[size,size,size],basicMaterial(color));if(glowIndex++%4===0)addLight(pos,color,1.2,5);return bulb;}
function seeded(seed){let n=seed;return()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296;}}
const rand=seeded(90109);

// Broken station infrastructure: flooded halls, habitat ribs, lamps and pressure locks.
function makeArch(x,z,angle=0,scale=1){const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=angle;g.scale.setScalar(scale);env.add(g);
 addBox(g,vec(-3.2,2.4,0),[.55,4.8,1.15],mats.wall);addBox(g,vec(3.2,2.4,0),[.55,4.8,1.15],mats.wall);addBox(g,vec(0,4.85,0),[6.9,.55,1.2],mats.rust);
 addBox(g,vec(-2.2,.22,0),[1.4,.4,1.4],mats.dark);addBox(g,vec(2.2,.22,0),[1.4,.4,1.4],mats.dark);
 for(const x0 of [-3.2,3.2]){addBox(g,vec(x0,3.1,-.62),[.09,2.4,.07],mats.yellow);addGlow(vec(x0,4.35,.2),0x6edbd0,.09)}return g;}
for(let i=0;i<8;i++){const a=i*Math.PI/4;makeArch(Math.sin(a)*31,Math.cos(a)*31,a+Math.PI,0.82+(i%3)*.1)}
// Central habitat cylinder and broken glass galleries.
const habitat=addCylinder(env,vec(0,2,-1),8.6,9.4,4.3,mats.dark,32);habitat.rotation.y=.12;
const habitatRing=new THREE.Mesh(new THREE.TorusGeometry(8.7,.3,8,48),mats.steel);habitatRing.rotation.x=Math.PI/2;habitatRing.position.set(0,3.65,-1);env.add(habitatRing);
for(let i=0;i<12;i++){const a=i*Math.PI/6;const x=Math.sin(a)*8.55,z=-1+Math.cos(a)*8.55;addBox(env,vec(x,2,z),[.22,3.6,.34],i%3===0?mats.rust:mats.steel,a);if(i%2===0)addGlow(vec(x,3.75,z),i%4?0x56bdb5:0xff9f58,.12)}
for(const [x,z,r,h] of [[-13,-15,.6,8],[13,-14,.85,10],[-15,5,.7,7],[15,9,.6,9],[0,-26,.8,11],[-1,27,.7,8],[27,0,.7,9],[-27,1,.65,9],[20,23,.5,6],[-22,-24,.7,7]]){
 addCylinder(env,vec(x,h/2,z),r*.78,r,h,mats.rust,8);const cap=addCylinder(env,vec(x,h+.1,z),r*1.35,r*1.35,.25,mats.yellow,8);cap.rotation.y=rand()*2;addGlow(vec(x,h+.3,z),0xffbd63,.12);
 for(let k=0;k<3;k++)addBox(env,vec(x+(rand()-.5)*3,.2+rand()*.1,z+(rand()-.5)*3),[1+rand()*1.5,.4+rand()*.4,1+rand()],mats.dark,rand()*3);
}
// Corroded rocks and coral fan silhouettes ring the playable area.
for(let i=0;i<54;i++){const a=rand()*Math.PI*2,r=25+rand()*27,x=Math.sin(a)*r,z=Math.cos(a)*r;const rock=addSphere(env,vec(x,.35,z),[.5+rand()*1.7,.3+rand()*1.3,.5+rand()*1.8],i%3===0?mats.coral:mats.dark,8);rock.rotation.y=rand()*3;rock.rotation.z=(rand()-.5)*.4;}
for(let i=0;i<22;i++){const a=rand()*Math.PI*2,r=15+rand()*24,x=Math.sin(a)*r,z=Math.cos(a)*r;const coralGroup=new THREE.Group();coralGroup.position.set(x,0,z);env.add(coralGroup);for(let b=0;b<3;b++){const stem=addCylinder(coralGroup,vec((rand()-.5)*.6,.6+rand()*.5,(rand()-.5)*.5),.08,.25,1.8+rand()*1.1,mats.coral,6);stem.rotation.z=(rand()-.5)*.75;stem.rotation.x=(rand()-.5)*.3;} }
// Floating silt motes, animated in the render loop.
const particleGeo=new THREE.BufferGeometry(),particleCount=700,particlePos=new Float32Array(particleCount*3),particlePhase=new Float32Array(particleCount);
for(let i=0;i<particleCount;i++){const a=rand()*Math.PI*2,r=rand()*53;particlePos[i*3]=Math.sin(a)*r;particlePos[i*3+1]=rand()*12;particlePos[i*3+2]=Math.cos(a)*r;particlePhase[i]=rand()*6.28;}
particleGeo.setAttribute('position',new THREE.BufferAttribute(particlePos,3));const motes=new THREE.Points(particleGeo,new THREE.PointsMaterial({color:0x9de8d9,size:.075,transparent:true,opacity:.43,depthWrite:false}));scene.add(motes);
// Procedural rippling caustic shader projected over the floor.
const caustic=new THREE.Mesh(new THREE.PlaneGeometry(90,90),new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:{value:0}},vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,fragmentShader:`varying vec2 vUv; uniform float time; void main(){vec2 p=vUv*16.0; float a=sin(p.x+sin(p.y*1.3+time*.55)*1.8+time*.35); float b=sin(p.y+sin(p.x*1.6-time*.38)*1.7-time*.25); float c=sin((p.x+p.y)*.65+time*.3); float v=pow(max(0.0,a*b*c),5.0); gl_FragColor=vec4(.22,.82,.73,v*.18);}` }));caustic.rotation.x=-Math.PI/2;caustic.position.y=-.065;env.add(caustic);
// Fabrication bench, salvage caches, oxygen points and three sealed mini-boss sectors.
function beacon(pos,color=0x5de5d4,label=''){const g=new THREE.Group();g.position.copy(pos);env.add(g);addCylinder(g,vec(0,.35,0),.7,.85,.7,mats.dark,12);addCylinder(g,vec(0,.72,0),.3,.6,.14,mats.steel,12);const orb=addSphere(g,vec(0,1.18,0),[.25,.25,.25],basicMaterial(color));addLight(pos.clone().add(vec(0,1.2,0)),color,2,9);if(label){const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;const c=canvas.getContext('2d');c.fillStyle='#9ef3de';c.font='bold 22px monospace';c.textAlign='center';c.fillText(label,128,40);const tex=new THREE.CanvasTexture(canvas);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sprite.position.set(0,2.2,0);sprite.scale.set(3.2,.8,1);g.add(sprite);}return g;}
const bench=beacon(vec(0,0,-1),0xffbe63,'FAB / 01');
const ventPositions=[vec(-7,0,9),vec(8,0,-9),vec(-29,0,-2),vec(28,0,4),vec(0,0,-33)];
const vents=ventPositions.map((p,i)=>{const v=beacon(p,0x68dcd6,`O₂ / 0${i+1}`);const ring=new THREE.Mesh(new THREE.TorusGeometry(.8,.09,7,24),mats.cyan);ring.rotation.x=Math.PI/2;ring.position.y=.12;v.add(ring);return v;});
const cachePositions=[vec(-4,0,11),vec(5,0,7),vec(-8,0,-4),vec(12,0,-5),vec(-22,0,-12),vec(24,0,-12)];
for(let i=0;i<cachePositions.length;i++){const g=new THREE.Group();g.position.copy(cachePositions[i]);env.add(g);addBox(g,vec(0,.42,0),[1.2,.85,.9],i%2?mats.rust:mats.steel,rand());addBox(g,vec(0,.87,0),[1.28,.12,.98],mats.yellow);addGlow(cachePositions[i].clone().add(vec(0,1.25,0)),0xffc15e,.1);pickups.push({group:g,type:'scrap',active:true,amount:1});}
const sectorSpots=[vec(-19,0,-20),vec(20,0,-19),vec(0,0,27)];
const sectorPads=sectorSpots.map((p,i)=>{const g=beacon(p.clone(),[0x5ee6d7,0xffaa61,0x83aaff][i],`SECTOR 0${i+1}`);g.userData.sector=i;const ring=new THREE.Mesh(new THREE.TorusGeometry(2.4,.08,6,36),basicMaterial([0x53cfc1,0xe68c47,0x5586ce][i]).clone());ring.material.transparent=true;ring.material.opacity=.7;ring.rotation.x=Math.PI/2;ring.position.y=.14;g.add(ring);return g;});

// Diver suit and beam. The helmet lamp is a real cone of light, not a screen overlay.
const diver=new THREE.Group();scene.add(diver);
const diverSuit=material(0x243b3d,.65,.25),diverDark=material(0x111f22,.45,.65),visor=new THREE.MeshPhysicalMaterial({color:0x8dd5ce,metalness:.45,roughness:.16,clearcoat:1,emissive:0x1e5655,emissiveIntensity:.35});
addSphere(diver,vec(0,1.35,0),[.49,.62,.34],diverSuit);
addSphere(diver,vec(0,2.1,0),[.46,.46,.46],diverDark);
addSphere(diver,vec(0,2.12,-.21),[.34,.3,.28],visor);
addBox(diver,vec(0,1.32,.37),[.56,.86,.27],mats.steel);
addCylinder(diver,vec(-.29,.82,0),.14,.18,.7,diverSuit,10).rotation.z=.22;
addCylinder(diver,vec(.29,.82,0),.14,.18,.7,diverSuit,10).rotation.z=-.22;
addSphere(diver,vec(-.29,.47,-.02),[.18,.25,.23],mats.dark);
addSphere(diver,vec(.29,.47,-.02),[.18,.25,.23],mats.dark);
addBox(diver,vec(0,1.31,-.34),[.63,.8,.24],mats.steel);
for(let s of [-1,1]){addCylinder(diver,vec(s*.52,1.35,0),.12,.17,.62,diverSuit,10).rotation.z=s*.3;addSphere(diver,vec(s*.6,1.04,-.03),[.16,.19,.16],mats.dark);}
const lamp=addSphere(diver,vec(0,2.13,-.53),[.1,.09,.08],new THREE.MeshBasicMaterial({color:0xd9ffe9}));
const flashlight=new THREE.SpotLight(0xc8f7df,36,32,Math.PI/7,.56,1.3);flashlight.position.set(0,2.1,-.55);flashlight.target.position.set(0,1.2,-9);diver.add(flashlight,flashlight.target);
const halo=new THREE.PointLight(0x71d9cb,2.4,8);halo.position.set(0,2.1,-.5);diver.add(halo);
const weaponModel=new THREE.Group();diver.add(weaponModel);weaponModel.position.set(.56,1.18,-.28);
function buildWeaponModel(){while(weaponModel.children.length)weaponModel.remove(weaponModel.children[0]);const base=weapons[player.weapon];const color=player.weapon===0?0xcbd6cb:player.weapon===2?0x75d8cf:player.weapon===3?0xff8d62:0xd8b37c;const body=addBox(weaponModel,vec(0,0,-.4),[.15,.18,1.05],material(color,.4,.55));body.rotation.x=-.08;addCylinder(weaponModel,vec(0,.01,-.95),.055,.055,.5,mats.dark,10).rotation.x=Math.PI/2;addBox(weaponModel,vec(0,-.15,-.2),[.12,.25,.15],mats.dark);}
buildWeaponModel();
function makeFish(kind='shark',boss=false){const group=new THREE.Group(),color=kind==='ray'?0x586f81:kind==='swarm'?0x8f9c87:boss?0x31464b:0x3c5960;const skin=material(color,.38,.35,kind==='ray'?0x102529:0x000000);group.userData.kind=kind;group.userData.parts=[];
 if(kind==='ray'){addSphere(group,vec(0,0,0),boss?[2.1,.34,1.5]:[1.2,.24,.92],skin);for(const s of [-1,1]){const fin=addSphere(group,vec(s*(boss?1.7:1),-.04,-.05),boss?[1.25,.12,.63]:[.73,.11,.44],skin);fin.rotation.y=s*.3;fin.rotation.z=-s*.18;group.userData.parts.push(fin);}const tail=addCylinder(group,vec(0,-.05,1.75),.04,.12,boss?3.7:2.2,skin,6);tail.rotation.x=Math.PI/2;addSphere(group,vec(0,.1,-.45),[.12,.12,.1],new THREE.MeshBasicMaterial({color:0xe7d59b}));}
 else if(kind==='swarm'){const count=boss?18:5;for(let i=0;i<count;i++){const f=new THREE.Group();addSphere(f,vec(0,0,0),[boss?.22:.18,.14,boss?.48:.35],skin,10);const tail=addSphere(f,vec(0,0,.4),[.05,.12,.2],mats.cyan,8);tail.rotation.x=.3;addSphere(f,vec(.08,.05,-.13),[.045,.045,.045],new THREE.MeshBasicMaterial({color:0xe8edbe}),6);f.position.set((rand()-.5)*(boss?2.3:1.2),(rand()-.5)*.8,(rand()-.5)*(boss?2.4:1.4));group.add(f);group.userData.parts.push(f);} }
 else {addSphere(group,vec(0,0,0),boss?[1.05,.86,2.15]:[.62,.52,1.4],skin);addSphere(group,vec(0,.05,-(boss?1.8:1.15)),boss?[.68,.58,.9]:[.4,.35,.58],skin);addSphere(group,vec(0,-.23,-(boss?2.05:1.48)),boss?[.6,.18,.86]:[.34,.12,.55],material(0x202c2e));
 const dorsal=addSphere(group,vec(0,boss?.78:.48,.08),boss?[.18,.58,.76]:[.13,.37,.45],skin);dorsal.rotation.x=.25;
 for(const s of [-1,1]){const pectoral=addSphere(group,vec(s*(boss?1.03:.56),-.2,-.25),boss?[.85,.13,.68]:[.48,.1,.48],skin);pectoral.rotation.z=-s*.27;const eye=addSphere(group,vec(s*(boss?.53:.31),.25,-(boss?2.05:1.38)),[.12,.12,.1],new THREE.MeshBasicMaterial({color:boss?0xff634a:0xe6be72}));addSphere(group,vec(s*(boss?.57:.34),.25,-(boss?2.1:1.42)),[.06,.06,.05],new THREE.MeshBasicMaterial({color:0x090d0d}));}
 const tail=addSphere(group,vec(0,.03,boss?2.65:1.85),boss?[.18,.22,1.05]:[.12,.16,.7],skin);tail.rotation.x=-.4;const fin=addSphere(group,vec(0,.3,boss?3.25:2.32),boss?[.1,.65,.68]:[.08,.42,.45],skin);fin.rotation.x=.2;group.userData.parts.push(tail,fin);
 if(boss){for(let i=0;i<8;i++){const tooth=addCylinder(group,vec((i-3.5)*.13,-.33,-2.36),.015,.075,.15,material(0xdacdb1),5);tooth.rotation.z=Math.PI;}}
 }
 return group;}
function spawnEnemy(kind,pos,options={}){const boss=!!options.boss,group=makeFish(kind,boss);group.position.copy(pos);scene.add(group);const e={kind,group,pos:group.position,home:pos.clone(),hp:options.hp??(boss?460:kind==='swarm'?55:kind==='ray'?110:145),maxHp:options.hp??(boss?460:kind==='swarm'?55:kind==='ray'?110:145),speed:options.speed??(boss?2.35:kind==='swarm'?3.4:kind==='ray'?2.6:2),damage:options.damage??(boss?22:kind==='swarm'?6:kind==='ray'?12:14),boss,name:options.name||kind.toUpperCase(),active:options.active??true,dead:false,state:'patrol',timer:rand()*3,phase:1,attackType:'',attackCooldown:rand()*2+1,hitFlash:0,patrolAngle:rand()*6.28,seed:rand()*12,loot:options.loot??1};enemies.push(e);return e;}
// Immediate ambient patrols; larger guardians unlock after the fabricator.
for(let i=0;i<5;i++)spawnEnemy(i%3===0?'swarm':'shark',vec((rand()-.5)*34,0,(rand()-.5)*35),{hp:i%3===0?32:85,speed:1.45,damage:7,active:true,loot:0});
const bossSpecs=[{kind:'ray',name:'MATRIARCA ELÉCTRICA',hp:360,damage:17},{kind:'shark',name:'TIBURÓN ALFA BLINDADO',hp:490,damage:20},{kind:'swarm',name:'ENJAMBRE PIRÁNIDA GIGANTE',hp:390,damage:15}];
let papayo=null,miniBosses=[],pillarObjects=[];
// Four cracked support pylons can be shattered during Papayo's pressure-charge phases.
for(let i=0;i<4;i++){const a=i*Math.PI/2+.5,x=Math.sin(a)*10,z=-1+Math.cos(a)*10;const p=addCylinder(env,vec(x,3.8,z),.7,.85,7.6,i%2?mats.steel:mats.rust,10);const base=addCylinder(env,vec(x,.35,z),1.1,1.1,.7,mats.dark,10);pillarObjects.push({mesh:p,base,pos:vec(x,0,z),alive:true});}

const raycaster=new THREE.Raycaster(),aimPlane=new THREE.Plane(vec(0,1,0),-1.25),mouseNdc=new THREE.Vector2(),aimPoint=vec(0,1.25,-8);
function currentAim(){if(lockTarget&&!lockTarget.dead){aimPoint.copy(lockTarget.pos).add(vec(0,1,0));return aimPoint;}raycaster.setFromCamera(mouseNdc,camera);raycaster.ray.intersectPlane(aimPlane,aimPoint);if(!aimPoint||!Number.isFinite(aimPoint.x))return player.pos.clone().add(player.face);return aimPoint;}
function nearestEnemy(max=50){let best=null,d=max;for(const e of enemies){if(!e.active||e.dead)continue;const q=e.pos.distanceTo(player.pos);if(q<d){d=q;best=e;}}return best;}
function setToast(text){ui.toast.textContent=text;ui.toast.classList.add('show');toastTimer=2.2;}
function setObjective(){const idx=Math.min(stage,4);ui['objective-title'].textContent=stageObjectives[idx][0];ui['objective-copy'].textContent=stage===0?`Chatarra recuperada ${Math.min(player.scrap,3)} / 3. ${stageObjectives[idx][1].split('. ').slice(1).join('. ')}`:stage===2?`Núcleos recuperados ${player.cores} / 3. Los guardianes convergen hacia tu señal.`:stageObjectives[idx][1];ui['objective-count'].textContent=`0${idx+1} / 05`;let p=stage===0?player.scrap/3:stage===2?player.cores/3:stage===4&&papayo?1-papayo.hp/papayo.maxHp:stage===4?0:stage===3?0.65:1;ui['objective-progress'].style.width=`${clamp(p*100,0,100)}%`;ui['sector-name'].textContent=stageNames[idx];}
function updateStats(){for(const [id,value] of [['health',player.health],['oxygen',player.oxygen],['stamina',player.stamina]]){ui[`${id}-value`].textContent=`${Math.ceil(value)}%`;ui[`${id}-bar`].style.width=`${clamp(value,0,100)}%`;ui[`${id}-bar`].style.background=id==='health'&&value<30?'#ff4e47':'';}ui['scrap-count'].textContent=String(player.scrap).padStart(2,'0');ui['core-count'].textContent=String(player.cores).padStart(2,'0');ui['weapon-slot'].textContent=String(player.weapon+1).padStart(2,'0');ui['weapon-name'].textContent=weapons[player.weapon].name;ui['weapon-icon'].textContent=weapons[player.weapon].icon;ui['ammo-count'].textContent=player.weapon===0?'∞':player.weapon===3?'03':'∞';ui['depth-readout'].textContent=`PROFUNDIDAD ${Math.round(1840+Math.sin(gameTime*.18)*12)} M`;}
function spawnGuardianWave(){miniBosses=bossSpecs.map((s,i)=>spawnEnemy(s.kind,sectorSpots[i].clone(),{boss:true,hp:s.hp,damage:s.damage,speed:s.kind==='swarm'?2.8:1.75,name:s.name,loot:1}));for(const e of miniBosses){e.state='patrol';e.active=true;}setToast('3 SEÑALES HOSTILES // NÚCLEOS DEL SECTOR LOCALIZADOS');}
function activatePapayo(){if(finalSpawned||papayo)return;if(stage!==3)return;finalSpawned=true;stage=4;papayo=spawnEnemy('shark',vec(0,0,-29),{boss:true,hp:1450,damage:26,speed:2.7,name:'PAPAYO // MOSASAURIO SUPERIOR'});papayo.kind='papayo';papayo.group.scale.set(1.75,1.55,1.8);papayo.attackCooldown=2.4;papayo.phase=1;ui['boss-hud'].classList.remove('hidden');ui['boss-name'].textContent='PAPAYO';ui['boss-phase'].textContent='FASE I';ui['boss-bar'].style.width='100%';setToast('SEÑAL SUPERIOR // PAPAYO TE HA VISTO');setObjective();}
function progressGame(){if(stage===0&&player.scrap>=3){stage=1;setObjective();setToast('SUMINISTROS ASEGURADOS // FABRICADOR ACTIVO');}else if(stage===2&&player.cores>=3){stage=3;setObjective();setToast('LOS 3 NÚCLEOS // REGRESA AL BLOQUEO DE PRESIÓN');}else if(stage===4&&papayo?.dead&&!runEnded){finishGame(true);}}
function finishGame(won){if(runEnded)return;runEnded=true;gameState='end';ui.hud.classList.add('hidden');ui['end-screen'].classList.remove('hidden');ui['end-kicker'].textContent=won?'MISIÓN COMPLETADA // ABYSS-09':'INFORME DE MISIÓN // ABYSS-09';ui['end-title'].innerHTML=won?'LA OSCURIDAD ESTÁ QUIETA<span>.</span>':'SEÑAL PERDIDA<span>.</span>';ui['end-copy'].textContent=won?'Papayo ha muerto. El bloqueo de presión está abierto. Tu baliza alcanza la superficie.':'La estación se ha llevado a otro buceador.';ui['run-stats'].innerHTML=`TIEMPO DE EJECUCIÓN &nbsp; ${Math.floor(elapsed/60).toString().padStart(2,'0')}:${Math.floor(elapsed%60).toString().padStart(2,'0')}<br>HOSTILES NEUTRALIZADOS &nbsp; ${kills}<br>NÚCLEOS DEL SECTOR &nbsp; ${player.cores} / 3`;
}
function damagePlayer(amount){if(player.invuln>0||gameState!=='play')return;player.health=clamp(player.health-amount,0,100);player.invuln=.45;flashTimer=.16;ui['hit-flash'].classList.add('active');if(player.health<=0)finishGame(false);updateStats();}
function createBurst(pos,color=0x9beee0,count=10){let mat=burstMaterials.get(color);if(!mat){mat=new THREE.MeshBasicMaterial({color,transparent:true,opacity:1,depthWrite:false});burstMaterials.set(color,mat);}count=Math.min(count,18);for(let i=0;i<count;i++){const m=burstPool.pop()||new THREE.Mesh(smallSphereGeometry,mat);m.material=mat;m.position.copy(pos);m.scale.setScalar(.07+rand()*.07);m.visible=true;scene.add(m);effects.push({mesh:m,burst:true,vel:vec((rand()-.5)*5,rand()*3,(rand()-.5)*5),life:.55+rand()*.45,max:.9});}}
function createProjectile(from,dir,weapon){let mat=projectileMaterials.get(weapon);if(!mat){mat=new THREE.MeshBasicMaterial({color:weapon===2?0x7affea:weapon===3?0xff7855:0xffd69a,transparent:false});projectileMaterials.set(weapon,mat);}const m=projectilePool.pop()||new THREE.Mesh(smallSphereGeometry,mat);m.material=mat;m.position.copy(from);m.scale.setScalar(weapon===3?.17:.09);m.visible=true;scene.add(m);projectiles.push({mesh:m,vel:dir.clone().multiplyScalar(weapon===3?22:31),life:2,damage:weapons[weapon].damage,weapon,owner:'player'});}
function attack(){if(gameState!=='play'||player.fireCooldown>0)return;const w=weapons[player.weapon],aim=currentAim(),direction=aim.clone().sub(player.pos.clone().add(vec(0,1.15,0))).normalize();player.face.copy(direction);player.face.y=0;player.face.normalize();player.fireCooldown=w.rate;player.attack=.16;
 if(player.weapon===0){const target=nearestEnemy(w.range+1);if(target&&target.pos.distanceTo(player.pos)<w.range+target.group.scale.x*.6){hitEnemy(target,w.damage,player.pos.clone().add(direction.clone().multiplyScalar(1.2)),false);}else createBurst(player.pos.clone().add(direction.clone().multiplyScalar(1.1)).add(vec(0,1,0)),0xd6e5d7,3);}
 else createProjectile(player.pos.clone().add(vec(0,1.35,0)).add(direction.clone().multiplyScalar(.8)),direction,player.weapon);
}
function hitEnemy(e,damage,at,explosive=false){if(e.dead)return;e.hp-=damage;e.hitFlash=.12;e.group.traverse(o=>{if(o.isMesh&&o.material?.emissive){o.material.emissive.setHex(0x521812);setTimeout(()=>{if(o.material)o.material.emissive.setHex(0x000000);},90);}});createBurst(at,e.kind==='ray'?0x7cf5eb:e.kind==='swarm'?0xb8e787:0xffaa74,explosive?18:7);if(e.hp<=0){e.hp=0;e.dead=true;e.state='dead';kills++;createBurst(e.pos.clone().add(vec(0,1,0)),0xc4e4d7,24);if(e.boss&&e!==papayo){player.cores++;player.scrap+=2;setToast(`${e.name} NEUTRALIZADO // NÚCLEO RECUPERADO`);progressGame();}else if(e===papayo){setToast('PAPAYO NEUTRALIZADO // BLOQUEO ABIERTO');progressGame();}else if(rand()<.38){spawnPickup(e.pos.clone(), 'scrap',1);}setObjective();}else if(e.state==='patrol')e.state='alert';}
function spawnPickup(pos,type,amount=1){const group=new THREE.Group();group.position.copy(pos);scene.add(group);const crystal=addSphere(group,vec(0,.55,0),[.22,.3,.22],new THREE.MeshStandardMaterial({color:0x84e8d8,emissive:0x317d73,emissiveIntensity:1.8,metalness:.2,roughness:.22}));crystal.rotation.z=.25;const ring=new THREE.Mesh(new THREE.TorusGeometry(.35,.035,6,20),new THREE.MeshBasicMaterial({color:0x8be7d6,transparent:true,opacity:.8}));ring.rotation.x=Math.PI/2;ring.position.y=.2;group.add(ring);pickups.push({group,type,amount,active:true,dropped:true});}

function interact(){if(gameState!=='play')return;let candidate=null,best=2.9;const consider=(item,pos,kind)=>{const d=player.pos.distanceTo(pos);if(d<best){best=d;candidate={item,kind};}};
 for(const p of pickups)if(p.active)consider(p,p.group.position,'pickup');consider(bench,bench.position,'bench');for(let i=0;i<vents.length;i++)consider(vents[i],vents[i].position,'vent');if(stage===3)consider(sectorPads[0],vec(0,0,-1),'gate');
 if(!candidate){setToast('NO HAY OBJETOS INTERACTIVOS CERCA');return;}const {item,kind}=candidate;
 if(kind==='pickup'){item.active=false;item.group.visible=false;player.scrap+=item.amount;setToast(item.type==='scrap'?`CHATARRA ASEGURADA // ${player.scrap} PIEZAS`:'SUMINISTRO RECUPERADO');progressGame();updateStats();}
 else if(kind==='bench'){if(stage===0){setToast(`FABRICADOR // FALTAN ${Math.max(0,3-player.scrap)} PIEZAS`);}else if(stage===1){craftUnlocked=true;player.weapon=1;stage=2;spawnGuardianWave();setObjective();updateStats();}else if(stage===2){setToast('FABRICADOR // CAZADORES DE NÚCLEOS EN APROXIMACIÓN');}else setToast('FABRICADOR // TODOS LOS SISTEMAS OPERATIVOS');}
 else if(kind==='vent'){player.oxygen=100;player.health=Math.min(100,player.health+8);player.stamina=100;setToast('RESERVA DE O₂ // PRESIÓN RESTABLECIDA');updateStats();}
 else if(kind==='gate'){if(player.cores>=3)activatePapayo();else setToast(`BLOQUEO SELLADO // FALTAN ${3-player.cores} NÚCLEOS`);}
}
function nearestInteractive(){let best=2.75,found=false;for(const p of pickups)if(p.active&&player.pos.distanceTo(p.group.position)<best){best=player.pos.distanceTo(p.group.position);found=true;}for(const p of [bench,...vents])if(player.pos.distanceTo(p.position)<best){best=player.pos.distanceTo(p.position);found=true;}if(stage===3&&player.pos.distanceTo(vec(0,0,-1))<best)found=true;ui['interact-prompt'].classList.toggle('hidden',!found);}
function damagePillar(p){if(!p.alive)return;p.alive=false;p.mesh.visible=false;p.base.material=mats.rust;createBurst(p.pos.clone().add(vec(0,3,0)),0xffaa71,22);setToast('PILAR DE SOPORTE DESTRUIDO // COLAPSO DE ARENA');}
function bossAttack(e,type){e.attackType=type;e.state='windup';e.timer=type==='charge'?1.05:type==='whirlpool'?1.4:.75;e.attackCooldown=e.kind==='papayo'?3.7:2.6;e.group.userData.warning=createWarning(e.pos,type);}
function createWarning(pos,type){const color=type==='whirlpool'?0x73caff:0xff6d55;const ring=new THREE.Mesh(new THREE.TorusGeometry(type==='charge'?3.1:type==='whirlpool'?5:2.4,.08,6,38),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.65}));ring.rotation.x=Math.PI/2;ring.position.copy(pos).add(vec(0,.12,0));scene.add(ring);effects.push({mesh:ring,vel:vec(),life:1.5,max:1.5,warning:true});return ring;}
function resolveBossAttack(e){const type=e.attackType,dist=e.pos.distanceTo(player.pos);if(e.group.userData.warning){scene.remove(e.group.userData.warning);e.group.userData.warning=null;}
 if(type==='charge'){const dir=player.pos.clone().sub(e.pos).setY(0).normalize();e.chargeDir=dir;e.state='charge';e.timer=.8;if(dist<6.2)damagePlayer(e.damage*.7);for(const p of pillarObjects)if(p.alive&&p.pos.distanceTo(e.pos)<8)damagePillar(p);}
 else if(type==='whirlpool'){e.state='recover';e.timer=1.5;const dir=e.pos.clone().sub(player.pos);if(dist<8){player.vel.add(dir.setY(0).normalize().multiplyScalar(5));damagePlayer(e.damage);}for(const p of pillarObjects)if(p.alive&&p.pos.distanceTo(e.pos)<6)damagePillar(p);createBurst(e.pos.clone().add(vec(0,1,0)),0x4abbd1,26);}
 else {e.state='recover';e.timer=.8;if(dist<3.7)damagePlayer(e.damage);}
}
function updateEnemy(e,dt){if(e.dead){e.group.position.y=Math.max(-2,e.group.position.y-dt*1.25);e.group.rotation.z+=dt*.7;if(e.group.position.y<=-1.8){e.group.visible=false;}return;}if(!e.active)return;
 e.timer-=dt;e.attackCooldown-=dt;e.hitFlash=Math.max(0,e.hitFlash-dt);const dvec=player.pos.clone().sub(e.pos);dvec.y=0;const dist=dvec.length();const alerted=e.state==='alert'||e.state==='windup'||e.state==='charge'||e.state==='recover'||e.boss||dist<15;
 if(e.state==='windup'&&e.timer<=0){resolveBossAttack(e);}else if(e.state==='charge'){e.pos.add(e.chargeDir.clone().multiplyScalar(dt*(e.kind==='papayo'?17:12)));e.timer-=dt;if(e.timer<=0){e.state='recover';e.timer=.7;}}else if(e.state==='recover'){if(e.timer<=0)e.state='alert';}
 else if(alerted&&dist<34){e.state='alert';if(dist>(e.kind==='papayo'?5:2.5)){const dir=dvec.normalize();const speed=e.state==='alert'?e.speed:0;e.pos.add(dir.multiplyScalar(speed*dt));e.group.rotation.y=Math.atan2(-dir.x,-dir.z);}else{e.group.rotation.y=Math.atan2(-dvec.x,-dvec.z);}
 if(e.attackCooldown<=0){if(e.kind==='papayo'){const hp=e.hp/e.maxHp;e.phase=hp<.34?3:hp<.68?2:1;e.attackType=e.phase===3?'whirlpool':rand()<.62?'charge':'bite';bossAttack(e,e.attackType);}else if(e.boss&&e.kind==='ray'&&dist<8)bossAttack(e,'whirlpool');else if(e.boss&&e.kind==='shark'&&dist<13)bossAttack(e,'charge');else if(dist<2.8){e.attackCooldown=1.4;if(rand()<.7)damagePlayer(e.damage);}}
 }else{e.state='patrol';e.patrolAngle+=dt*.22;const tx=e.home.x+Math.sin(e.patrolAngle+e.seed)*3,tz=e.home.z+Math.cos(e.patrolAngle+e.seed)*3,dx=tx-e.pos.x,dz=tz-e.pos.z,len=Math.hypot(dx,dz);if(len>.3){e.pos.x+=dx/len*e.speed*.22*dt;e.pos.z+=dz/len*e.speed*.22*dt;e.group.rotation.y=Math.atan2(-dx,-dz);}}
 e.group.position.y=Math.sin(gameTime*2.7+e.seed)*.2+(e.kind==='ray'?.55:.35);if(e.kind==='swarm'){e.group.rotation.z=Math.sin(gameTime*3+e.seed)*.08;for(let i=0;i<e.group.userData.parts.length;i++){const f=e.group.userData.parts[i];f.position.y+=Math.sin(gameTime*5+i+e.seed)*dt*.18;f.rotation.y=Math.sin(gameTime*3+i)*.22;}}
 else if(e.kind==='ray'){for(const f of e.group.userData.parts)f.rotation.z=Math.sin(gameTime*3.1+e.seed)*.13;}
 else if(e.group.userData.parts[0]){e.group.userData.parts[0].rotation.x=Math.sin(gameTime*3+e.seed)*.22;e.group.userData.parts[1].rotation.x=Math.cos(gameTime*3+e.seed)*.18;}
 if(e.kind==='papayo'){const hp=e.hp/e.maxHp;e.phase=hp<.34?3:hp<.68?2:1;ui['boss-phase'].textContent=`FASE ${['I','II','III'][e.phase-1]} // ${e.phase===3?'FRENESÍ':e.phase===2?'CAZA':'DESPERTAR'}`;ui['boss-bar'].style.width=`${hp*100}%`;ui['boss-health'].textContent=`${Math.ceil(hp*100)}%`;if(e.phase===3)e.speed=3.5;else if(e.phase===2)e.speed=3.05;}
}

// Input, player movement, UI lifecycle and render loop.
const touch={moveId:null,lookId:null,moveX:0,moveY:0,lookX:0,lookY:0,movePointerX:0,movePointerY:0};
function setGameView(){ui['title-screen'].classList.add('hidden');ui['pause-screen'].classList.add('hidden');ui['end-screen'].classList.add('hidden');ui.loading.classList.add('hidden');ui.hud.classList.remove('hidden');ui.toast.classList.remove('show');}
function startGame(){if(gameState==='title'||gameState==='end'||gameState==='pause'){}runEnded=false;gameState='play';elapsed=0;setGameView();setObjective();updateStats();player.pos.set(0,0,8);clock.start();}
function pauseGame(){if(gameState==='play'){gameState='pause';ui['pause-screen'].classList.remove('hidden');ui.hud.classList.remove('hidden');}else if(gameState==='pause'){gameState='play';ui['pause-screen'].classList.add('hidden');clock.getDelta();}}
function resetGame(){location.reload();}

addEventListener('keydown',(e)=>{const k=e.key.toLowerCase();if(['w','a','s','d','q','e',' ','escape'].includes(k)||e.code.startsWith('Digit'))e.preventDefault();keys.add(k);if(k==='escape')pauseGame();if(k==='e')interact();if(k==='q'){lockTarget=nearestEnemy();if(lockTarget)setToast('OBJETIVO FIJADO // '+lockTarget.name);}if(/^digit/i.test(e.code)){const n=Number(e.code.slice(5))-1;if(n>=0&&n<4){player.weapon=n;buildWeaponModel();updateStats();setToast(weapons[n].name+' EQUIPADO');}}});
addEventListener('keyup',(e)=>keys.delete(e.key.toLowerCase()));
addEventListener('mousemove',(e)=>{const rect=canvas.getBoundingClientRect();mouseNdc.x=((e.clientX-rect.left)/rect.width)*2-1;mouseNdc.y=-((e.clientY-rect.top)/rect.height)*2+1;if(gameState==='play'&&touch.moveId===null&&touch.lookId===null){const target=currentAim();const dx=target.x-player.pos.x,dz=target.z-player.pos.z;if(Math.hypot(dx,dz)>.1)player.face.set(dx,0,dz).normalize();}});
canvas.addEventListener('pointerdown',(e)=>{if(e.pointerType==='touch'){
e.preventDefault();const rect=canvas.getBoundingClientRect();const x=e.clientX-rect.left;if(x<rect.width*.5){touch.moveId=e.pointerId;touch.movePointerX=e.clientX;touch.movePointerY=e.clientY;touch.moveX=0;touch.moveY=0;}else{touch.lookId=e.pointerId;touch.lookX=e.clientX;touch.lookY=e.clientY;}canvas.setPointerCapture(e.pointerId);}else if(gameState==='play'){e.preventDefault();attack();}});
canvas.addEventListener('pointermove',(e)=>{if(e.pointerType!=='touch')return;e.preventDefault();const rect=canvas.getBoundingClientRect();if(e.pointerId===touch.moveId){touch.moveX=clamp((e.clientX-touch.movePointerX)/55,-1,1);touch.moveY=clamp((e.clientY-touch.movePointerY)/55,-1,1);}else if(e.pointerId===touch.lookId){const dx=e.clientX-touch.lookX,dy=e.clientY-touch.lookY;touch.lookX=e.clientX;touch.lookY=e.clientY;mouseNdc.x=clamp(mouseNdc.x+dx/rect.width*2,-1,1);mouseNdc.y=clamp(mouseNdc.y-dy/rect.height*2,-1,1);const target=currentAim();const fx=target.x-player.pos.x,fz=target.z-player.pos.z;if(Math.hypot(fx,fz)>.1)player.face.set(fx,0,fz).normalize();}});
canvas.addEventListener('pointerup',(e)=>{if(e.pointerType==='touch'){e.preventDefault();if(e.pointerId===touch.moveId){touch.moveId=null;touch.moveX=0;touch.moveY=0;}else if(e.pointerId===touch.lookId){touch.lookId=null;if(gameState==='play')attack();}}});
canvas.addEventListener('pointercancel',(e)=>{if(e.pointerId===touch.moveId){touch.moveId=null;touch.moveX=0;touch.moveY=0;}if(e.pointerId===touch.lookId)touch.lookId=null;});
canvas.addEventListener('contextmenu',(e)=>e.preventDefault());

ui['start-button'].addEventListener('click',startGame);ui['resume-button'].addEventListener('click',pauseGame);ui['pause-button'].addEventListener('click',pauseGame);ui['restart-button'].addEventListener('click',resetGame);ui['again-button'].addEventListener('click',resetGame);

function updatePlayer(dt){
  if(gameState!=='play')return;
  const f=vec(Math.sin(0),0,-1),r=vec(1,0,0);
  const move=vec();
  if(keys.has('w'))move.z-=1;if(keys.has('s'))move.z+=1;if(keys.has('a'))move.x-=1;if(keys.has('d'))move.x+=1;
  if(touch.moveId!==null){move.x+=touch.moveX;move.z+=touch.moveY;}
  if(move.lengthSq()>0){move.normalize();const speed=(keys.has('shift')||move.lengthSq()>0&&player.stamina>5)?5.2:3.25;if(keys.has('shift')&&player.stamina>0){player.stamina=clamp(player.stamina-dt*18,0,100);}else player.stamina=clamp(player.stamina+dt*10,0,100);player.vel.lerp(move.multiplyScalar(speed),clamp(dt*8,0,1));player.face.lerp(move,clamp(dt*10,0,1)).normalize();}
  else player.vel.multiplyScalar(Math.pow(.001,dt));
  player.pos.add(player.vel.clone().multiplyScalar(dt));const radial=Math.hypot(player.pos.x,player.pos.z);if(radial>48){player.pos.x*=48/radial;player.pos.z*=48/radial;}player.pos.y=0;
  player.fireCooldown=Math.max(0,player.fireCooldown-dt);player.invuln=Math.max(0,player.invuln-dt);player.attack=Math.max(0,player.attack-dt);
  oxygenTick(dt);
  diver.position.copy(player.pos);diver.rotation.y=Math.atan2(player.face.x,player.face.z)+Math.PI;
  if(lockTarget&&lockTarget.dead)lockTarget=null;
}
function oxygenTick(dt){if(stage===4&&(!papayo||papayo.dead))return;if(player.oxygen>0){player.oxygen=clamp(player.oxygen-dt*.85,0,100);if(player.oxygen<=0)damagePlayer(dt*8);}else damagePlayer(dt*10);}

function updateProjectiles(dt){for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];p.life-=dt;p.mesh.position.add(p.vel.clone().multiplyScalar(dt));let remove=p.life<=0||p.mesh.position.length()>90;for(const e of enemies){if(remove||e.dead||!e.active)continue;if(p.mesh.position.distanceTo(e.pos.clone().add(vec(0,.8,0)))<(e.kind==='swarm'?.9:e.kind==='ray'?1.5:e.boss?2.2:1.6)){hitEnemy(e,p.damage,p.mesh.position,p.weapon===3);remove=true;if(p.weapon===3){for(const x of enemies)if(!x.dead&&x.pos.distanceTo(p.mesh.position)<4.5)hitEnemy(x,p.damage*.55,p.mesh.position,true);}}}if(remove){createBurst(p.mesh.position,p.weapon===3?0xff7c50:p.weapon===2?0x77ffee:0xffd69a,p.weapon===3?10:4);p.mesh.visible=false;p.mesh.scale.setScalar(.09);scene.remove(p.mesh);projectilePool.push(p.mesh);projectiles.splice(i,1);}}
}

function updateEffects(dt){for(let i=effects.length-1;i>=0;i--){const fx=effects[i];fx.life-=dt;if(fx.warning){fx.mesh.rotation.z+=dt*.8;fx.mesh.material.opacity=clamp(fx.life/fx.max,.15,.65);}else{fx.mesh.position.add(fx.vel.clone().multiplyScalar(dt));fx.vel.y-=dt*4.2;fx.mesh.scale.multiplyScalar(Math.pow(.985,dt*60));fx.mesh.material.opacity=clamp(fx.life/fx.max,0,1);}if(fx.life<=0){if(fx.burst){fx.mesh.visible=false;burstPool.push(fx.mesh);}else{scene.remove(fx.mesh);fx.mesh.geometry?.dispose?.();fx.mesh.material?.dispose?.();}scene.remove(fx.mesh);effects.splice(i,1);}}
}

function updateWorld(dt){gameTime+=dt;caustic.material.uniforms.time.value=gameTime;if(motes){const pos=motes.geometry.attributes.position.array;for(let i=0;i<particleCount;i++){pos[i*3]+=Math.sin(gameTime*.32+particlePhase[i])*dt*.018;pos[i*3+1]+=Math.cos(gameTime*.21+particlePhase[i])*dt*.012;if(pos[i*3+1]>12)pos[i*3+1]=0;}}for(const p of pickups)if(p.active&&p.group.visible){p.group.rotation.y+=dt*.7;p.group.position.y=Math.sin(gameTime*2+p.group.position.z)*.12;}
  for(const e of enemies)updateEnemy(e,dt);
  nearestInteractive();
  if(stage===1&&craftUnlocked===false){} 
  if(stage===3&&player.pos.distanceTo(vec(0,0,-1))<3&&player.cores>=3){} 
  if(stage===2&&miniBosses.length&&miniBosses.every(e=>e.dead)){} 
}

function updateCamera(dt){const target=player.pos.clone().add(vec(0,1.15,0));if(lockTarget&&!lockTarget.dead){const lp=lockTarget.pos.clone().add(vec(0,.9,0));camera.position.lerp(target.clone().add(vec(0,7.2,-10.5)),clamp(dt*3,0,1));camera.lookAt(target.clone().lerp(lp,.25));}else{const aim=player.face.clone();camera.position.lerp(target.clone().add(vec(-aim.x*6,6,-8-aim.z*3)),clamp(dt*3.4,0,1));camera.lookAt(target);}flashlight.position.set(0,2.1,-.55);flashlight.target.position.set(player.face.x*12,1.1,-8+player.face.z*12);}

function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.033);if(gameState==='play'){elapsed+=dt;updatePlayer(dt);updateProjectiles(dt);updateEffects(dt);updateWorld(dt);updateCamera(dt);updateStats();if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.remove('show');}if(flashTimer>0){flashTimer-=dt;if(flashTimer<=0)ui['hit-flash'].classList.remove('active');}}else if(gameState==='title'||gameState==='pause'||gameState==='end'){updateWorld(Math.min(dt,.016));updateCamera(dt);}
  renderer.render(scene,camera);
}
function onResize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(renderPixelRatio());renderer.setSize(innerWidth,innerHeight);}
addEventListener('resize',onResize);

setObjective();updateStats();diver.position.copy(player.pos);updateCamera(.016);animate();
