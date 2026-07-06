/* ============================================================
   Pilot Fuel Tanker Explorer — Made for Dad
   Interactive educational 3D gasoline tanker (procedural, Three.js)
   Educational model only — not a replacement for company/DOT training.
   ============================================================ */
(function () {
'use strict';

/* ---------------- basic setup ---------------- */
const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
} catch (e) {
  document.body.innerHTML = '<p style="padding:30px">Sorry — WebGL is not available on this device/browser.</p>';
  return;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const DAY_SKY = 0x9ec8e8, NIGHT_SKY = 0x0b1026;
scene.background = new THREE.Color(DAY_SKY);
scene.fog = new THREE.Fog(DAY_SKY, 90, 240);

const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 500);

/* soft studio-ish reflections so chrome reads as chrome */
(function makeEnv() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 32);
  g.addColorStop(0, '#cfe8ff'); g.addColorStop(0.48, '#f3f6f9');
  g.addColorStop(0.52, '#b8b1a2'); g.addColorStop(1, '#5d5c58');
  x.fillStyle = g; x.fillRect(0, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(tex).texture;
  tex.dispose(); pm.dispose();
})();

const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6b6156, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2df, 2.0);
sun.position.set(28, 42, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0015;
scene.add(sun);
const nightLight = new THREE.PointLight(0xffd9a0, 0, 60, 1.8);
nightLight.position.set(6, 8, 0);
scene.add(nightLight);

/* ---------------- tiny helpers ---------------- */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function std(color, opt) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.1 }, opt || {}));
}
function box(w, h, d, m) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); }
function cyl(rt, rb, h, m, seg) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 20), m); }
function at(mesh, x, y, z) { mesh.position.set(x, y, z); return mesh; }
function shadow(o) { o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } }); return o; }
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------------- shared materials ---------------- */
const M = {
  red:      std(0xb3121b, { roughness: 0.32, metalness: 0.22 }),
  redDark:  std(0x7d0d13, { roughness: 0.5 }),
  chrome:   std(0xffffff, { roughness: 0.14, metalness: 1.0 }),
  alu:      std(0xd4d8dc, { roughness: 0.3, metalness: 0.85 }),
  steel:    std(0x33373d, { roughness: 0.65, metalness: 0.5 }),
  dark:     std(0x1e2126, { roughness: 0.8, metalness: 0.2 }),
  rubber:   std(0x181a1c, { roughness: 0.95 }),
  glass:    std(0x9fc8dd, { roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  white:    std(0xf2f2f2, { roughness: 0.5 }),
  yellow:   std(0xffc60b, { roughness: 0.5 }),
  orange:   std(0xff7a1a, { roughness: 0.6 }),
  concrete: std(0xb9b6ae, { roughness: 0.95, metalness: 0 }),
  asphalt:  std(0x3c3f43, { roughness: 0.98, metalness: 0 }),
  green:    std(0x1f7a33, { roughness: 0.6 }),
  interior: std(0x4a4d52, { roughness: 0.85 }),
};
/* dedicated light materials (instances we toggle) */
function lightMat(base, emissive) {
  return new THREE.MeshStandardMaterial({ color: base, emissive, emissiveIntensity: 0, roughness: 0.3, metalness: 0.2 });
}
const LM = {
  head:  lightMat(0xdadfe2, 0xffffff),
  amber: lightMat(0xcc8a1a, 0xffb400),
  turn:  lightMat(0xcc8a1a, 0xffb400),
  tail:  lightMat(0x5a0d0d, 0xff2020),
  brake: lightMat(0x5a0d0d, 0xff2020),
};

/* ---------------- part registry ---------------- */
const partRoots = {};   // id -> [Object3D]
const pickables = [];
function tag(obj, id) {
  obj.userData.partId = id;
  (partRoots[id] = partRoots[id] || []).push(obj);
  pickables.push(obj);
  return obj;
}

const INFO = {
  hood: ['Tilt Hood', 'The whole fiberglass hood tilts forward to expose the engine.', 'Gives full access for daily engine checks.', 'Check latches are secured before driving; look for cracks or loose panels.'],
  grille: ['Grille', 'Chrome grille in front of the radiator.', 'Lets cooling air reach the radiator while blocking debris.', 'Check for damage and blockage (paper, ice, bugs).'],
  headlights: ['Headlights', 'Main forward lights of the tractor.', 'Let the driver see and be seen at night and in weather.', 'Both must work — high and low beam. Tap the Lights buttons to try them.'],
  foglights: ['Fog / Marker Lights', 'Low-mounted auxiliary lights in the bumper.', 'Cut glare in fog and mark the truck’s width.', 'Check lenses for cracks and proper operation.'],
  roofMarkers: ['Roof Marker Lights', 'Five amber lights on the cab roof.', 'Required on wide vehicles so others can judge the truck’s size at night.', 'All five must light with the marker switch.'],
  mirrors: ['Mirrors', 'West-coast flat mirrors plus convex spot mirrors.', 'The driver’s main view down both sides of a 70-ft rig.', 'Clean, adjusted, brackets tight, no cracks.'],
  windshield: ['Windshield & Wipers', 'Laminated glass with electric wipers.', 'Clear forward vision in all weather.', 'No cracks in the driver’s view; wipers and washers must work.'],
  doorL: ['Driver Door', 'Left-side cab door with window and mirror mount.', 'Driver entry — always maintain 3 points of contact climbing in.', 'Hinges, latch, window and seal in good shape. Tap the door button to open it.'],
  doorR: ['Passenger Door', 'Right-side cab door.', 'Secondary entry and exit.', 'Same checks as the driver door.'],
  steps: ['Cab Steps', 'Grip-textured steps below each door.', 'Safe climbing with 3 points of contact.', 'Secure, not bent, free of ice/fuel/grease.'],
  grabHandles: ['Grab Handles', 'Vertical handles beside the doors.', 'The other part of 3-point contact.', 'Tightly mounted, not bent.'],
  sleeper: ['Sleeper Berth', 'Compact sleeper compartment behind the seats.', 'Rest area for required off-duty time on long hauls.', 'Bunk restraint and exits in working order.'],
  exhaust: ['Exhaust Stack', 'Vertical chrome exhaust with heat shield.', 'Carries hot diesel exhaust above the cab — critical on a fuel truck.', 'Mounted tight, no leaks (sparks/heat near gasoline vapors are dangerous).'],
  frame: ['Chassis / Frame', 'The tractor’s steel frame rails.', 'Everything — cab, engine, fifth wheel — bolts to these rails.', 'No cracks, bends, loose bolts or shifted crossmembers.'],
  fuelTanks: ['Tractor Fuel Tanks', 'Polished aluminum saddle tanks (the truck’s own diesel).', 'Fuel for the tractor engine — separate from the cargo in the trailer!', 'Caps tight, straps secure, no leaks or dents.'],
  defTank: ['DEF Tank', 'Small tank for Diesel Exhaust Fluid.', 'DEF is injected into the exhaust to cut emissions.', 'Adequate level; cap sealed (blue cap = DEF).'],
  engine: ['Engine Block', 'Heavy-duty inline-6 diesel (typically 400–500 hp).', 'Moves 80,000 lbs of truck and fuel.', 'Look for oil/coolant/fuel leaks, loose wires, worn parts.'],
  radiator: ['Radiator', 'Large cooling core at the front of the engine bay.', 'Keeps the engine at operating temperature.', 'Coolant level, no leaks, fins clear of debris.'],
  fan: ['Cooling Fan', 'Engine-driven fan behind the radiator.', 'Pulls air through the radiator at low speed.', 'Blades intact; spins with the engine (start the engine to see it).'],
  belts: ['Belts & Hoses', 'Serpentine belt and coolant hoses.', 'Drive the alternator, water pump, and A/C.', 'No cracks, fraying, glazing or soft/bulging hoses.'],
  airfilter: ['Air Intake / Filter', 'Intake ducting with a large filter canister.', 'Clean air for the engine — a diesel swallows huge volumes of it.', 'Restriction indicator, clamps tight, no cracks in ducting.'],
  coolant: ['Coolant Reservoir', 'Translucent overflow bottle.', 'Shows coolant level at a glance.', 'Level between MIN and MAX marks; never open hot.'],
  batteries: ['Battery Box', 'Battery bank in a covered box on the frame.', 'Cranks the engine and powers electrical systems.', 'Terminals clean/tight, hold-downs secure, cover in place.'],
  oilCheck: ['Oil / Fluid Check Points', 'Dipstick and fill points, marked yellow.', 'Daily oil-level check keeps the engine alive.', 'Oil level in the safe range; no fresh drips under the truck.'],
  engLabel: ['Engine Warning Labels', 'Caution decals in the engine bay.', 'Warn about the fan, hot surfaces and pressurized coolant.', 'Read and respect them — a fan can start without warning.'],
  fifthWheel: ['Fifth Wheel', 'Greased steel plate with locking jaws over the rear axles.', 'This is what carries and locks the trailer to the tractor.', 'Properly greased, mounted tight, jaws locked around the kingpin, release arm in.'],
  kingpin: ['Kingpin & Coupling', 'Hardened steel pin under the trailer’s nose.', 'The fifth-wheel jaws close around it — the only thing holding the trailer.', 'No cracks or wear; jaws fully closed; no gap between trailer apron and fifth wheel.'],
  airLines: ['Air & Electrical Lines', 'Red (emergency) and blue (service) air lines plus the green electrical pigtail.', 'They supply the trailer’s brakes and lights.', 'No leaks, chafing or tangling; gladhand seals good; lines secured.'],
  wheelsTractor: ['Tractor Tires & Wheels', 'Steer singles up front, drive duals behind.', 'The contact patch for steering and 80,000 lbs of braking.', 'Tread depth (4/32 steer, 2/32 drive), inflation, no sidewall damage, lug nuts tight, no rust trails.'],
  mudflapsTractor: ['Mud Flaps', 'Rubber flaps behind the drive wheels.', 'Stop rocks and spray from hitting cars behind.', 'Present, secure, not torn.'],
  dash: ['Dashboard', 'Wrap-around dash with gauges and switches.', 'The driver’s command center.', 'Warning lights out after start; air pressure builds to ~120 psi.'],
  steeringWheel: ['Steering Wheel', 'Large-diameter wheel for leverage.', 'Steers roughly 12,000 lbs on the front axle.', 'No more than about 10° of free play.'],
  seat: ['Air-Ride Seat', 'Suspension seat with belts.', 'Absorbs road shock over a long shift.', 'Seat belt latches and retracts properly.'],
  gauges: ['Gauge Cluster', 'Speed, RPM, air pressure, fuel, temps.', 'Air pressure gauges matter most — brakes run on air.', 'Low-air warning must trigger before 60 psi. Start the engine and watch the needles.'],
  switches: ['Switch Panel', 'Lights, wipers, air suspension dump, PTO.', 'One place for every system.', 'Know each switch before rolling.'],
  radio: ['CB / Radio Panel', 'Communication radio in the console.', 'Terminal, dispatch and traffic info.', 'Working mic and antenna.'],
  logbook: ['Logbook / ELD', 'Clipboard and electronic logging device.', 'Records driving hours — federal law for fuel haulers too.', 'Up-to-date and accurate before driving.'],
  extinguisher: ['Fire Extinguisher', '10 B:C rated extinguisher behind the seat.', 'Required safety equipment on a hazmat vehicle.', 'Charged (gauge in green), secured, accessible.'],
  tankShell: ['Tanker Shell', 'Aluminum MC-406/DOT-406 cargo tank, about 9,500 gallons.', 'Holds the gasoline in separate internal compartments.', 'Walk the whole shell: dents, gouges, leaks, weeping seams. Try X-Ray view to see inside!'],
  frontCap: ['Front Head (Cap)', 'Rounded front end of the tank.', 'Domed heads handle liquid surge pressure better than flat walls.', 'No dents or cracks, placard holder intact.'],
  rearCap: ['Rear Head (Cap)', 'Rounded rear end of the tank.', 'Same pressure-handling job as the front head.', 'Check along with the ladder and rear lights.'],
  tankFrame: ['Tanker Frame & Saddles', 'Sub-frame and saddle supports under the shell.', 'Ties the tank to the running gear and kingpin.', 'No cracked welds or loose bolts where saddle meets shell.'],
  catwalk: ['Top Catwalk', 'Non-slip walkway along the tank top.', 'The only safe path when working at the hatches.', 'Grip surface intact, nothing loose. Fall protection is required at the rack in real life.'],
  hatch: ['Manholes / Top Hatches', 'One sealed hatch per compartment (4 here).', 'Access for cleaning and inspection; house the pressure/vacuum vents.', 'Covers closed and latched, gaskets sound, no product seepage.'],
  vaporRecovery: ['Vapor Recovery', 'Vapor line and hood connections.', 'Returns gasoline vapors to the terminal/station tank instead of the air.', 'Caps in place, hoses/couplers undamaged. Required at most sites.'],
  sidePiping: ['Side Piping', 'Product piping running under the shell.', 'Routes fuel from each compartment to the manifold.', 'No dents, kinks, or drips at the joints.'],
  valves: ['Product Valves / Manifold', 'Emergency (internal) valves per compartment feed API adapters at the manifold.', 'Where the delivery hose couples on. Internal valves stay shut unless delivering.', 'Dust caps on, no leaks, handles move freely. Tap the Valve button to work it.'],
  hose: ['Fuel Delivery Hose', '4-inch petroleum drop hose.', 'Gravity-drops fuel from the trailer into the station’s underground tank.', 'No cuts, soft spots, or damaged cam-lock couplers. Try the Hose buttons!'],
  hoseTubes: ['Hose Storage Tubes', 'Long tubes under the tank’s side.', 'Keep hoses clean, drained and secure between stops.', 'End caps latched so a hose can’t slide out on the highway.'],
  emergencyShutoff: ['Emergency Shutoff', 'Remote emergency valve control (red handle).', 'Instantly closes all internal valves if something goes wrong during a drop.', 'Clearly marked, reachable, tested. Know where it is BEFORE unloading.'],
  ladder: ['Rear Ladder', 'Fixed ladder up the rear head.', 'Access to the catwalk and hatches.', 'Rungs tight, no bends; keep boots clean of fuel.'],
  rearBumper: ['Rear Bumper (Underride Guard)', 'DOT bumper below the rear head.', 'Stops cars from sliding under the trailer in a crash.', 'Secure and undamaged — it’s also rear-impact protection for the tank.'],
  rearLights: ['Rear Lights', 'Tail, brake, and turn lamps.', 'Signal 40 tons of intentions to traffic.', 'All working, lenses intact. Try Brake and Hazard buttons.'],
  sideMarkers: ['Side Marker Lights', 'Amber (front/middle) and red (rear) markers.', 'Show the trailer’s length at night from the side.', 'All lit with markers on; none cracked.'],
  reflectiveTape: ['Reflective Conspicuity Tape', 'Red/white DOT-C2 tape along the sides and rear.', 'Makes the trailer visible in headlights even with dead bulbs.', 'Continuous coverage, not peeling or painted over.'],
  landingGear: ['Landing Gear', 'Crank-down support legs.', 'Hold the loaded trailer when the tractor unhooks.', 'Fully raised before driving! Legs straight, crank handle stowed. Try the Gear button.'],
  wheelsTrailer: ['Trailer Tires, Axles & Suspension', 'Tandem axles with air-ride suspension and dual wheels.', 'Carry most of the cargo weight.', 'Tread/inflation/duals not touching, airbags sound, no leaking hubs.'],
  mudflapsTrailer: ['Trailer Mud Flaps', 'Flaps behind the trailer tandems.', 'Protect traffic from spray and stones.', 'Present and secure.'],
  placard: ['Hazmat Placards', 'Diamond placards on all four sides. Gasoline = red Class 3 flammable, UN 1203. Diesel = UN 1993.', 'Tell responders exactly what’s in the tank from 100 ft away. The CARGO decides the placard — switch Cargo mode to see.', 'Correct number for the product, all 4 visible and legible. Educational model only — placarding rules come from 49 CFR and company training.'],
  compartments: ['Internal Compartments', 'The tank is split into 4 separate compartments (about 2,500 + 2,500 + 2,000 + 2,500 gal).', 'Lets one trailer carry different grades — regular, premium, diesel — and controls surge.', 'Drivers track exactly which product is in which compartment for every drop.'],
  port: ['Underground Tank Fill Port', 'Ground-level fill and vapor connections at the station (dummy training port here).', 'Where the drop hose couples to send fuel to the station’s underground tank.', 'Confirm the RIGHT port for the RIGHT product — a mixed drop is a catastrophic (and career-ending) mistake.'],
  pump: ['Fuel Dispenser', 'Retail dispenser on the island.', 'Pulls fuel up from the same underground tanks this truck fills.', 'Delivery drivers park clear of dispenser traffic.'],
  cones: ['Safety Cones', 'Orange cones from the truck’s kit.', 'Mark the delivery safety zone around hoses.', 'Set out before the drop, collected after.'],
  chocks: ['Wheel Chocks', 'Wedges placed against the tires.', 'Insurance against any rolling while parked and unloading.', 'Used along with parking brakes during every drop.'],
  sign: ['Travel Center Sign', 'The high sign visible from the interstate.', 'How drivers (and Dad) find a Pilot Flying J from miles out.', 'Just for looks here — tap the truck for the real lessons!'],
  exhaustStack: null,
};
function infoHTML(id) {
  const e = INFO[id];
  if (!e) return null;
  return '<p><b>' + e[0] + '</b></p>' +
    '<p><span class="lbl">What it is:</span> ' + e[1] + '</p>' +
    '<p><span class="lbl">Why it matters:</span> ' + e[2] + '</p>' +
    '<p><span class="lbl">Driver check:</span> ' + e[3] + '</p>';
}

/* ---------------- canvas textures ---------------- */
function drawSwooshText(x, W2, H2) {
  // banner space: origin center, x: -W2..W2 (front..rear), y: -H2..H2 (up..down on tank)
  // white under-swoosh
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.moveTo(-W2, H2 * 0.30);
  x.bezierCurveTo(-W2 * 0.3, H2 * 0.42, W2 * 0.25, H2 * 0.05, W2, -H2 * 0.28);
  x.lineTo(W2, -H2 * 0.02);
  x.bezierCurveTo(W2 * 0.25, H2 * 0.32, -W2 * 0.3, H2 * 0.70, -W2, H2 * 0.60);
  x.closePath(); x.fill();
  // yellow swoosh on top
  x.fillStyle = '#ffc60b';
  x.beginPath();
  x.moveTo(-W2, H2 * 0.40);
  x.bezierCurveTo(-W2 * 0.3, H2 * 0.52, W2 * 0.25, H2 * 0.15, W2, -H2 * 0.18);
  x.lineTo(W2, 0);
  x.bezierCurveTo(W2 * 0.25, H2 * 0.34, -W2 * 0.3, H2 * 0.72, -W2, H2 * 0.62);
  x.closePath(); x.fill();
  // PILOT wordmark
  x.save();
  x.transform(1, 0, -0.22, 1, 0, 0); // italic shear
  x.fillStyle = '#ffffff';
  x.font = '900 ' + Math.round(H2 * 0.62) + 'px "Arial Black", Arial, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 8; x.shadowOffsetY = 5;
  x.fillText('PILOT', -W2 * 0.36, -H2 * 0.28);
  x.shadowColor = 'transparent';
  x.restore();
  // Flying J script
  x.save();
  x.fillStyle = '#ffd23f';
  x.font = 'italic bold ' + Math.round(H2 * 0.34) + 'px Georgia, "Times New Roman", serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('Flying J', W2 * 0.30, -H2 * 0.30);
  x.restore();
  // small fleet text
  x.fillStyle = '#ffffff';
  x.font = 'bold ' + Math.round(H2 * 0.10) + 'px Arial, sans-serif';
  x.textAlign = 'center';
  x.fillText('E N E R G Y  •  F U E L  T R A N S P O R T', W2 * 0.30, -H2 * 0.06);
  x.font = 'bold ' + Math.round(H2 * 0.09) + 'px Arial, sans-serif';
  x.fillText('UNIT 91', -W2 * 0.82, -H2 * 0.62);
}
function makeTankTexture() {
  // canvas: width = around circumference (u), height = along tank length (v, top=front)
  const W = 1024, H = 2048;
  return canvasTex(W, H, (x) => {
    x.fillStyle = '#b3121b'; x.fillRect(0, 0, W, H);
    // faint horizontal weld seams (rings around tank => lines across u at fixed v)
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 3;
    for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(0, H * i / 5); x.lineTo(W, H * i / 5); x.stroke(); }
    // banner drawing: banner-x = along length(2048), banner-y = around(1024)
    // canvas(cx,cy) = (W - by, bx)
    x.save();
    x.translate(W, 0); x.rotate(Math.PI / 2);
    // now drawing coords are (bx, by), bx: 0..2048 front->rear, by: 0..1024 around
    const W2 = 940, H2 = 195;
    // right/curbside of tank centered at by=768
    x.save(); x.translate(1024, 768); drawSwooshText(x, W2, H2); x.restore();
    // left/road side at by=256 — rotate 180° so it reads upright there
    x.save(); x.translate(1024, 256); x.rotate(Math.PI); drawSwooshText(x, W2, H2); x.restore();
    x.restore();
  });
}
function makePlacardTexture(mode) {
  return canvasTex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    // aluminum placard holder
    x.fillStyle = '#c8ccd0'; x.fillRect(8, 8, 240, 240);
    x.strokeStyle = '#8a8f94'; x.lineWidth = 4; x.strokeRect(8, 8, 240, 240);
    if (mode === 'empty') {
      x.fillStyle = '#6a6f75'; x.font = 'bold 26px Arial'; x.textAlign = 'center';
      x.fillText('NO CARGO', 128, 120);
      x.font = '18px Arial';
      x.fillText('(cleaned / purged)', 128, 150);
      return;
    }
    const un = mode === 'diesel' ? '1993' : '1203';
    // red diamond
    x.save();
    x.translate(128, 128); x.rotate(Math.PI / 4);
    const s = 148;
    x.fillStyle = '#d21f26'; x.fillRect(-s / 2, -s / 2, s, s);
    x.strokeStyle = '#ffffff'; x.lineWidth = 6; x.strokeRect(-s / 2 + 8, -s / 2 + 8, s - 16, s - 16);
    x.restore();
    // flame symbol
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.moveTo(128, 42);
    x.bezierCurveTo(140, 62, 156, 68, 152, 88);
    x.bezierCurveTo(150, 100, 140, 106, 128, 108);
    x.bezierCurveTo(116, 106, 106, 100, 104, 88);
    x.bezierCurveTo(100, 68, 116, 62, 128, 42);
    x.closePath(); x.fill();
    // UN number band
    x.fillStyle = '#ffffff'; x.fillRect(70, 116, 116, 34);
    x.fillStyle = '#111'; x.font = 'bold 30px Arial'; x.textAlign = 'center';
    x.fillText(un, 128, 142);
    // class 3
    x.fillStyle = '#ffffff'; x.font = 'bold 34px Arial';
    x.fillText('3', 128, 200);
  });
}
const placardTex = { gasoline: makePlacardTexture('gasoline'), diesel: makePlacardTexture('diesel'), empty: makePlacardTexture('empty') };
function makePilotSignTexture(sub) {
  return canvasTex(512, 256, (x) => {
    x.fillStyle = '#b3121b'; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = '#ffd23f'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 244);
    x.save();
    x.transform(1, 0, -0.2, 1, 30, 0);
    x.fillStyle = '#fff'; x.font = '900 110px "Arial Black", Arial, sans-serif';
    x.textAlign = 'center'; x.fillText('PILOT', 256, 128);
    x.restore();
    x.fillStyle = '#ffd23f'; x.font = 'italic bold 56px Georgia, serif';
    x.textAlign = 'center'; x.fillText(sub || 'Flying J', 276, 200);
  });
}
function makeGaugeTexture(running) {
  return canvasTex(256, 128, (x) => {
    x.fillStyle = '#15171b'; x.fillRect(0, 0, 256, 128);
    const dial = (cx, cy, label, frac) => {
      x.strokeStyle = '#aab2bb'; x.lineWidth = 3;
      x.beginPath(); x.arc(cx, cy, 40, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = '#555'; x.lineWidth = 2;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.75 + i / 8 * Math.PI * 1.5;
        x.beginPath();
        x.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
        x.lineTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38);
        x.stroke();
      }
      const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
      x.strokeStyle = '#ff5330'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30); x.stroke();
      x.fillStyle = '#cfd4da'; x.font = 'bold 12px Arial'; x.textAlign = 'center';
      x.fillText(label, cx, cy + 28);
    };
    dial(64, 62, 'MPH', 0);
    dial(192, 62, 'RPM', running ? 0.22 : 0);
    x.fillStyle = running ? '#39d353' : '#333'; x.beginPath(); x.arc(128, 30, 6, 0, 7); x.fill();
    x.fillStyle = '#8a919a'; x.font = '10px Arial'; x.textAlign = 'center';
    x.fillText(running ? 'ENGINE RUNNING • AIR 120 PSI' : 'ENGINE OFF', 128, 110);
  });
}
const gaugeMat = new THREE.MeshBasicMaterial({ map: makeGaugeTexture(false) });
const stripeTex = canvasTex(128, 16, (x) => {
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#e02020'; x.fillRect(i * 16, 0, 16, 16); }
});
stripeTex.wrapS = THREE.RepeatWrapping; stripeTex.repeat.set(4, 1);
const tapeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.35, metalness: 0.2, emissive: 0x552222, emissiveIntensity: 0.25 });
const doorDecalTex = canvasTex(256, 128, (x) => {
  x.clearRect(0, 0, 256, 128);
  x.fillStyle = '#ffd23f'; x.font = '900 36px "Arial Black", Arial'; x.textAlign = 'center';
  x.fillText('PILOT', 128, 44);
  x.fillStyle = '#ffffff'; x.font = 'bold 22px Arial';
  x.fillText('ENERGY  •  UNIT 91', 128, 78);
  x.font = 'italic bold 20px Georgia';
  x.fillStyle = '#ffd23f';
  x.fillText('Made for Dad ❤', 128, 110);
});
const asphaltTex = canvasTex(256, 256, (x) => {
  x.fillStyle = '#3c3f43'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = 'rgba(' + (40 + Math.random() * 50) + ',' + (40 + Math.random() * 50) + ',' + (44 + Math.random() * 50) + ',0.5)';
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
});
asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping; asphaltTex.repeat.set(40, 40);

/* ================= RIG ================= */
const rig = new THREE.Group();
scene.add(rig);
const spinWheels = [];
const steerPivots = [];

function makeWheel(width, single) {
  const g = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, width, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, M.rubber);
  g.add(tire);
  const rimGeo = new THREE.CylinderGeometry(0.30, 0.30, width + 0.02, 18);
  rimGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(rimGeo, M.chrome));
  const hubGeo = new THREE.CylinderGeometry(0.12, 0.14, width + 0.16, 12);
  hubGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(hubGeo, M.chrome));
  return g;
}
function addAxle(parent, z, y, width, tagId, steer) {
  const axGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.1, 10); axGeo.rotateZ(Math.PI / 2);
  const axle = new THREE.Mesh(axGeo, M.steel); axle.position.set(0, y, z); parent.add(axle);
  [-1, 1].forEach(side => {
    const w = makeWheel(width);
    w.position.set(side * (width > 0.5 ? 0.95 : 1.02), y, z);
    if (steer) {
      const piv = new THREE.Group(); piv.position.copy(w.position); w.position.set(0, 0, 0);
      piv.add(w); parent.add(piv); steerPivots.push(piv);
    } else parent.add(w);
    spinWheels.push(w);
    tag(w, tagId);
  });
}

/* ---------------- tractor ---------------- */
const tractor = new THREE.Group();
rig.add(tractor);

// frame
const frameG = new THREE.Group();
[-0.45, 0.45].forEach(x => frameG.add(at(box(0.12, 0.28, 7.6, M.dark), x, 0.85, 5.2)));
frameG.add(at(box(1.0, 0.1, 0.5, M.dark), 0, 0.85, 3.0));
frameG.add(at(box(2.3, 0.42, 0.2, M.chrome), 0, 0.6, 9.12)); // bumper
tag(frameG, 'frame');
tractor.add(frameG);

// hood (tilts forward, pivot at front bottom)
const hoodG = new THREE.Group();
hoodG.position.set(0, 0.98, 8.95);
tractor.add(hoodG);
const hoodShell = new THREE.Group();
hoodShell.add(at(box(1.7, 0.85, 1.9, M.red), 0, 0.62, -0.95));
hoodShell.add(at(box(2.15, 0.55, 1.9, M.red), 0, 0.28, -0.95)); // fenders
const grille = new THREE.Group();
grille.add(at(box(1.45, 0.75, 0.06, M.chrome), 0, 0.5, 0.01));
for (let i = 0; i < 5; i++) grille.add(at(box(1.3, 0.05, 0.08, M.dark), 0, 0.24 + i * 0.13, 0.02));
tag(grille, 'grille');
hoodShell.add(grille);
const headG = new THREE.Group();
[-0.85, 0.85].forEach(x => headG.add(at(box(0.32, 0.2, 0.08, LM.head), x, 0.42, 0.02)));
tag(headG, 'headlights'); hoodShell.add(headG);
const fogG = new THREE.Group();
[-0.7, 0.7].forEach(x => fogG.add(at(box(0.18, 0.12, 0.08, LM.turn), x, 0.62, 9.24)));
tag(fogG, 'foglights'); tractor.add(fogG);
// chrome air intake on hood + exhaust of hood emblem
hoodShell.add(at(box(0.5, 0.06, 1.2, M.chrome), 0, 1.07, -0.9));
tag(hoodShell, 'hood');
hoodG.add(hoodShell);

// engine bay (revealed under hood)
const bay = new THREE.Group();
tractor.add(bay);
const engBlock = at(box(0.9, 0.9, 1.5, std(0x555a60, { roughness: 0.6, metalness: 0.6 })), 0, 1.25, 8.0);
tag(engBlock, 'engine'); bay.add(engBlock);
bay.add(tag(at(box(0.85, 0.12, 1.4, std(0xb8860b, { metalness: 0.7, roughness: 0.4 })), 0, 1.86, 8.0), 'engine'));
const radiator = at(box(1.35, 0.95, 0.12, std(0x23262a, { roughness: 0.9 })), 0, 1.35, 8.82);
tag(radiator, 'radiator'); bay.add(radiator);
const fan = new THREE.Group();
for (let i = 0; i < 6; i++) {
  const b = box(0.09, 0.42, 0.03, M.alu);
  b.position.y = 0.24;
  const h = new THREE.Group(); h.rotation.z = i * Math.PI / 3; h.add(b); fan.add(h);
}
fan.position.set(0, 1.35, 8.66);
tag(fan, 'fan'); bay.add(fan);
const beltMesh = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 24), M.rubber);
beltMesh.position.set(0, 1.2, 8.78);
tag(beltMesh, 'belts'); bay.add(beltMesh);
const airFilterGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.55, 14); airFilterGeo.rotateX(Math.PI / 2);
const airFilter = new THREE.Mesh(airFilterGeo, M.alu);
airFilter.position.set(-0.62, 1.6, 7.7);
tag(airFilter, 'airfilter'); bay.add(airFilter);
const coolantRes = at(box(0.25, 0.3, 0.25, std(0xe8e2d2, { transparent: true, opacity: 0.85 })), 0.62, 1.7, 8.5);
tag(coolantRes, 'coolant'); bay.add(coolantRes);
const dip = at(cyl(0.02, 0.02, 0.3, M.yellow, 8), 0.5, 1.85, 7.9);
tag(dip, 'oilCheck'); bay.add(dip);
const engLabel = at(box(0.3, 0.18, 0.01, new THREE.MeshBasicMaterial({ color: 0xffd23f })), -0.46, 1.55, 8.45);
engLabel.rotation.y = -0.5;
tag(engLabel, 'engLabel'); bay.add(engLabel);
const batBox = at(box(0.72, 0.34, 0.5, M.dark), -0.95, 0.75, 4.5);
tag(batBox, 'batteries'); tractor.add(batBox);

// cab
const cabG = new THREE.Group();
tractor.add(cabG);
cabG.add(at(box(2.4, 1.6, 1.5, M.red), 0, 1.7, 6.3));
cabG.add(at(box(2.3, 0.55, 1.4, M.red), 0, 2.77, 6.25)); // roof
const sleeper = at(box(2.4, 1.5, 1.05, M.red), 0, 1.68, 5.1);
tag(sleeper, 'sleeper'); cabG.add(sleeper);
cabG.add(at(box(2.3, 0.75, 1.0, M.red), 0, 2.72, 5.12)); // roof fairing base
const fairing = at(box(2.2, 0.7, 1.15, M.red), 0, 3.12, 5.45);
fairing.rotation.x = 0.35; cabG.add(fairing);
// windshield
const wsGeo = new THREE.BoxGeometry(2.05, 0.75, 0.05);
const windshield = new THREE.Mesh(wsGeo, M.glass);
windshield.position.set(0, 2.35, 7.06); windshield.rotation.x = -0.13;
tag(windshield, 'windshield'); cabG.add(windshield);
const wiperG = new THREE.Group();
[-0.5, 0.35].forEach(x => { const w = at(box(0.04, 0.42, 0.02, M.dark), x, 2.1, 7.1); w.rotation.z = 0.5; wiperG.add(w); });
tag(wiperG, 'windshield'); cabG.add(wiperG);
// roof markers
const roofMk = new THREE.Group();
for (let i = -2; i <= 2; i++) roofMk.add(at(cyl(0.05, 0.06, 0.06, LM.amber, 10), i * 0.42, 3.07, 6.9));
tag(roofMk, 'roofMarkers'); cabG.add(roofMk);
// mirrors
const mirrorG = new THREE.Group();
[-1, 1].forEach(s => {
  const arm = at(cyl(0.02, 0.02, 0.5, M.chrome, 8), s * 1.32, 2.45, 7.02);
  arm.rotation.z = s * 1.2; mirrorG.add(arm);
  mirrorG.add(at(box(0.06, 0.55, 0.28, M.chrome), s * 1.52, 2.25, 7.0));
  mirrorG.add(at(box(0.05, 0.18, 0.18, M.chrome), s * 1.5, 1.85, 7.0));
});
tag(mirrorG, 'mirrors'); cabG.add(mirrorG);
// doors (front-hinged)
function makeDoor(side) { // side -1 = driver/left
  const piv = new THREE.Group();
  piv.position.set(side * 1.21, 1.75, 6.95);
  const d = new THREE.Group();
  d.add(at(box(0.06, 1.35, 1.15, M.red), 0, -0.12, -0.58));
  d.add(at(box(0.05, 0.55, 1.0, M.glass), 0, 0.62, -0.58));
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4),
    new THREE.MeshBasicMaterial({ map: doorDecalTex, transparent: true }));
  decal.position.set(side * 0.035, -0.05, -0.58);
  decal.rotation.y = side * Math.PI / 2;
  d.add(decal);
  d.add(at(box(0.04, 0.5, 0.06, M.chrome), side * 0.05, 0.1, -1.1)); // inner grab
  piv.add(d);
  cabG.add(piv);
  return piv;
}
const doorLPiv = makeDoor(-1); tag(doorLPiv, 'doorL');
const doorRPiv = makeDoor(1); tag(doorRPiv, 'doorR');
// steps & handles
const stepsG = new THREE.Group();
[-1, 1].forEach(s => {
  stepsG.add(at(box(0.55, 0.06, 0.4, M.steel), s * 1.1, 0.42, 6.4));
  stepsG.add(at(box(0.55, 0.06, 0.4, M.steel), s * 1.1, 0.78, 6.4));
});
tag(stepsG, 'steps'); tractor.add(stepsG);
const grabG = new THREE.Group();
[-1, 1].forEach(s => grabG.add(at(cyl(0.025, 0.025, 1.1, M.chrome, 8), s * 1.24, 1.6, 7.06)));
tag(grabG, 'grabHandles'); cabG.add(grabG);
// exhaust
const exhaustG = new THREE.Group();
exhaustG.add(at(cyl(0.09, 0.09, 2.5, M.chrome, 14), 1.15, 2.5, 4.45));
exhaustG.add(at(cyl(0.13, 0.13, 1.1, M.alu, 14), 1.15, 1.8, 4.45));
tag(exhaustG, 'exhaust'); tractor.add(exhaustG);
// tractor fuel tanks
const tFuelG = new THREE.Group();
[-1, 1].forEach(s => {
  const g = new THREE.CylinderGeometry(0.33, 0.33, 1.5, 18); g.rotateX(Math.PI / 2);
  tFuelG.add(at(new THREE.Mesh(g, M.chrome), s * 1.0, 0.66, 5.9));
  tFuelG.add(at(box(0.75, 0.06, 0.3, M.steel), s * 1.0, 1.02, 5.9));
});
tag(tFuelG, 'fuelTanks'); tractor.add(tFuelG);
const defGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.7, 14); defGeo.rotateX(Math.PI / 2);
const defTank = new THREE.Mesh(defGeo, std(0xe8eef2, { roughness: 0.4 }));
defTank.position.set(-1.0, 0.62, 4.4);
tag(defTank, 'defTank'); tractor.add(defTank);
// fifth wheel
const fwG = new THREE.Group();
const fwGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.09, 24, 1, false, Math.PI * 0.15, Math.PI * 1.7);
const fwPlate = new THREE.Mesh(fwGeo, std(0x3a3d42, { roughness: 0.45, metalness: 0.8 }));
fwPlate.position.set(0, 1.14, 2.9);
fwG.add(fwPlate);
fwG.add(at(box(0.9, 0.12, 0.5, M.steel), 0, 1.05, 2.9));
tag(fwG, 'fifthWheel'); tractor.add(fwG);
// air/electrical lines to trailer
const lineColors = [0xcc2222, 0x2255cc, 0x22aa44];
const airLinesG = new THREE.Group();
lineColors.forEach((col, i) => {
  const curve = new THREE.CatmullRomCurve3([
    V3(-0.3 + i * 0.3, 2.35, 5.55), V3(-0.3 + i * 0.3, 1.9, 4.2), V3(-0.25 + i * 0.25, 2.5, 3.2)
  ]);
  airLinesG.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.025, 6), std(col, { roughness: 0.7 })));
});
tag(airLinesG, 'airLines'); tractor.add(airLinesG);
// wheels
addAxle(tractor, 8.0, 0.52, 0.36, 'wheelsTractor', true);
addAxle(tractor, 3.5, 0.52, 0.62, 'wheelsTractor');
addAxle(tractor, 2.2, 0.52, 0.62, 'wheelsTractor');
const mudTracG = new THREE.Group();
[-1, 1].forEach(s => mudTracG.add(at(box(0.55, 0.6, 0.03, M.rubber), s * 0.95, 0.35, 1.7)));
tag(mudTracG, 'mudflapsTractor'); tractor.add(mudTracG);

/* cab interior */
const interior = new THREE.Group();
cabG.add(interior);
interior.add(at(box(2.2, 0.05, 2.4, M.interior), 0, 0.95, 5.9)); // floor
const dashG = new THREE.Group();
dashG.add(at(box(2.15, 0.4, 0.35, M.dark), 0, 1.62, 6.82));
tag(dashG, 'dash'); interior.add(dashG);
const gaugePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), gaugeMat);
gaugePlane.position.set(-0.55, 1.78, 6.66); gaugePlane.rotation.x = -0.35; gaugePlane.rotation.y = Math.PI;
gaugePlane.rotation.order = 'YXZ';
tag(gaugePlane, 'gauges'); interior.add(gaugePlane);
const switchPanel = at(box(0.4, 0.18, 0.04, std(0x2b2f36)), 0.05, 1.7, 6.68);
tag(switchPanel, 'switches'); interior.add(switchPanel);
const radio = at(box(0.3, 0.12, 0.1, std(0x111318)), 0.05, 1.5, 6.7);
tag(radio, 'radio'); interior.add(radio);
const logbook = at(box(0.22, 0.02, 0.3, M.white), 0.6, 1.84, 6.7);
logbook.rotation.z = 0.1;
tag(logbook, 'logbook'); interior.add(logbook);
const wheelG = new THREE.Group();
const swTorus = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 8, 24), M.dark);
wheelG.add(swTorus);
wheelG.add(at(cyl(0.03, 0.04, 0.35, M.dark, 8), 0, 0, 0));
wheelG.children[1].rotation.x = Math.PI / 2;
wheelG.position.set(-0.55, 1.62, 6.45); wheelG.rotation.x = -1.1;
tag(wheelG, 'steeringWheel'); interior.add(wheelG);
const seatG = new THREE.Group();
[-0.55, 0.55].forEach(x => {
  const s = new THREE.Group();
  s.add(at(box(0.5, 0.12, 0.5, M.interior), 0, 0, 0));
  s.add(at(box(0.5, 0.6, 0.12, M.interior), 0, 0.35, -0.25));
  s.position.set(x, 1.35, 5.9);
  seatG.add(s);
});
tag(seatG, 'seat'); interior.add(seatG);
const ext = at(cyl(0.06, 0.06, 0.3, std(0xcc1111), 10), -0.95, 1.25, 5.45);
tag(ext, 'extinguisher'); interior.add(ext);

/* ---------------- trailer ---------------- */
const trailer = new THREE.Group();
rig.add(trailer);
const TANK_R = 1.04, TANK_Y = 2.34;

const tankG = new THREE.Group();
tankG.position.set(0, TANK_Y, -3.75);
trailer.add(tankG);
const shellGeo = new THREE.CylinderGeometry(TANK_R, TANK_R, 11.6, 44, 1, true);
shellGeo.rotateX(Math.PI / 2);
const tankTexture = makeTankTexture();
const shellMat = new THREE.MeshStandardMaterial({ map: tankTexture, roughness: 0.28, metalness: 0.35 });
const shell = new THREE.Mesh(shellGeo, shellMat);
tag(shell, 'tankShell'); tankG.add(shell);
const capMatF = std(0xb3121b, { roughness: 0.3, metalness: 0.3 });
const frontCap = new THREE.Mesh(new THREE.SphereGeometry(TANK_R, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), capMatF);
frontCap.rotation.x = Math.PI / 2; frontCap.scale.set(1, 1, 0.55);
frontCap.position.z = 5.8;
tag(frontCap, 'frontCap'); tankG.add(frontCap);
const rearCap = frontCap.clone();
rearCap.rotation.x = -Math.PI / 2; rearCap.position.z = -5.8;
tag(rearCap, 'rearCap'); tankG.add(rearCap);

// internal compartments (x-ray / exploded)
const compG = new THREE.Group();
compG.position.copy(tankG.position);
trailer.add(compG);
const compSpecs = [[3.9, 2.6, '2,500 gal'], [1.05, 2.6, '2,500 gal'], [-1.6, 2.1, '2,000 gal'], [-4.2, 2.6, '2,500 gal']];
const compColors = [0xd7a13c, 0xc98a2e, 0xd7a13c, 0xc98a2e];
compSpecs.forEach((cs, i) => {
  const g = new THREE.CylinderGeometry(0.88, 0.88, cs[1], 22); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, std(compColors[i], { roughness: 0.5, transparent: true, opacity: 0.95 }));
  m.position.z = cs[0];
  compG.add(m);
  const lab = canvasTex(128, 64, (x) => {
    x.fillStyle = '#101216'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#ffd23f'; x.font = 'bold 26px Arial'; x.textAlign = 'center';
    x.fillText('C' + (i + 1), 64, 28);
    x.fillStyle = '#fff'; x.font = '16px Arial'; x.fillText(cs[2], 64, 52);
  });
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: lab }));
  spr.scale.set(0.9, 0.45, 1); spr.position.set(0, 1.35, cs[0]);
  compG.add(spr);
  // divider disk
  if (i < 3) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 22), M.alu);
    d.rotation.x = Math.PI / 2; d.position.z = cs[0] - cs[1] / 2 - 0.18;
    compG.add(d);
  }
});
tag(compG, 'compartments');
compG.visible = false;

// tanker frame / saddles / kingpin
const tFrameG = new THREE.Group();
tFrameG.add(at(box(2.2, 0.14, 1.7, M.dark), 0, 1.24, 2.6)); // kingpin apron
const kingpin = at(cyl(0.06, 0.06, 0.22, M.steel, 10), 0, 1.1, 2.9);
tag(kingpin, 'kingpin'); trailer.add(kingpin);
[-0.5, 0.5].forEach(x => tFrameG.add(at(box(0.12, 0.24, 4.6, M.dark), x, 1.1, -8.0)));
tag(tFrameG, 'tankFrame'); trailer.add(tFrameG);
const saddleG = new THREE.Group();
[-8.9, -6.2, 2.2].forEach(z => saddleG.add(at(box(2.0, 0.42, 0.28, M.redDark), 0, 1.42, z)));
tag(saddleG, 'saddles'); trailer.add(saddleG);

// catwalk + rail
const catwalkG = new THREE.Group();
const cwMesh = at(box(0.55, 0.05, 7.6, std(0x2c2f33, { roughness: 0.95 })), 0, 3.42, -2.6);
catwalkG.add(cwMesh);
for (let i = 0; i < 12; i++) catwalkG.add(at(box(0.55, 0.055, 0.03, M.steel), 0, 3.425, -6.0 + i * 0.62));
const rail = at(cyl(0.02, 0.02, 7.4, M.alu, 8), 0.35, 3.75, -2.6);
rail.rotation.x = Math.PI / 2;
catwalkG.add(rail);
[-6.2, 1.0].forEach(z => catwalkG.add(at(cyl(0.02, 0.02, 0.6, M.alu, 8), 0.35, 3.55, z)));
tag(catwalkG, 'catwalk'); trailer.add(catwalkG);

// hatches + vapor vents
const hatchG = new THREE.Group();
[1.15, -1.35, -3.85, -6.35].forEach(z => {
  hatchG.add(at(cyl(0.29, 0.32, 0.14, M.alu, 18), 0, 3.42, z));
  hatchG.add(at(cyl(0.24, 0.24, 0.05, M.chrome, 18), 0, 3.51, z));
  const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 18), M.steel);
  clamp.rotation.x = Math.PI / 2; clamp.position.set(0, 3.4, z);
  hatchG.add(clamp);
});
tag(hatchG, 'hatch'); trailer.add(hatchG);
const vaporG = new THREE.Group();
[1.15, -1.35, -3.85, -6.35].forEach(z => vaporG.add(at(cyl(0.06, 0.06, 0.12, M.alu, 10), 0.42, 3.42, z)));
const vaporPipeCurve = new THREE.CatmullRomCurve3([V3(0.42, 3.42, 1.15), V3(0.72, 3.2, -5.0), V3(1.0, 1.35, -6.6), V3(1.0, 1.15, -3.9)]);
vaporG.add(new THREE.Mesh(new THREE.TubeGeometry(vaporPipeCurve, 30, 0.045, 8), M.alu));
const vaporPort = at(cyl(0.09, 0.09, 0.18, std(0xcc7722, { metalness: 0.7, roughness: 0.35 }), 12), 1.02, 1.15, -3.85);
vaporPort.rotation.z = Math.PI / 2;
vaporG.add(vaporPort);
tag(vaporG, 'vaporRecovery'); trailer.add(vaporG);

// side piping + manifold + valves
const pipeG = new THREE.Group();
[-0.85, 0.85].forEach(x => {
  const g = new THREE.CylinderGeometry(0.05, 0.05, 7.5, 10); g.rotateX(Math.PI / 2);
  pipeG.add(at(new THREE.Mesh(g, M.alu), x, 1.32, -4.4));
});
tag(pipeG, 'sidePiping'); trailer.add(pipeG);
const manifoldG = new THREE.Group();
manifoldG.add(at(box(1.5, 0.42, 0.8, M.steel), 0, 1.05, -3.3));
for (let i = 0; i < 4; i++) {
  const a = cyl(0.09, 0.09, 0.3, M.chrome, 12);
  a.rotation.z = Math.PI / 2;
  a.position.set(0.85, 1.0, -2.7 - i * 0.4);
  manifoldG.add(a);
  const lever = at(box(0.05, 0.16, 0.03, std(0xcc1111)), 0.78, 1.3, -2.7 - i * 0.4);
  manifoldG.add(lever);
}
tag(manifoldG, 'valves'); trailer.add(manifoldG);
const valveWheel = new THREE.Group();
const vw = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 8, 18), std(0xcc1111));
valveWheel.add(vw);
valveWheel.add(at(box(0.24, 0.02, 0.02, std(0xcc1111)), 0, 0, 0));
valveWheel.position.set(1.03, 1.35, -3.3);
valveWheel.rotation.z = Math.PI / 2;
tag(valveWheel, 'valves'); trailer.add(valveWheel);
// emergency shutoffs
const emerG = new THREE.Group();
[[-1.02, 1.9, 2.0], [0.7, 1.35, -3.0]].forEach(p => {
  const e = new THREE.Group();
  e.add(at(box(0.16, 0.22, 0.06, std(0xd21f26)), 0, 0, 0));
  e.add(at(box(0.04, 0.14, 0.04, M.yellow), 0, 0.02, 0.05));
  e.position.set(p[0], p[1], p[2]);
  emerG.add(e);
});
tag(emerG, 'emergencyShutoff'); trailer.add(emerG);
// hose tubes
const hoseTubeG = new THREE.Group();
[1.44, 1.7].forEach(y => {
  const g = new THREE.CylinderGeometry(0.14, 0.14, 3.4, 14); g.rotateX(Math.PI / 2);
  hoseTubeG.add(at(new THREE.Mesh(g, std(0xdcdfe2, { roughness: 0.4, metalness: 0.5 })), 1.06, y, -6.6));
  hoseTubeG.add(at(cyl(0.15, 0.15, 0.06, M.steel, 14), 1.06, y, -4.9)).children;
});
tag(hoseTubeG, 'hoseTubes'); trailer.add(hoseTubeG);

/* hose (dynamic) */
const PORT_POS = V3(6.2, 0.14, -4.2);
const HOSE_START = V3(0.98, 1.0, -3.1);
const hoseMat = std(0x232527, { roughness: 0.75 });
let hoseMesh = null;
const hoseGroup = new THREE.Group();   // world coords — hose ops require rig parked at origin
scene.add(hoseGroup);
tag(hoseGroup, 'hose');
const coupler = cyl(0.11, 0.11, 0.22, M.chrome, 12);
coupler.visible = false;
hoseGroup.add(coupler);
let hoseCurve = null;
function hoseEndFor(t) { // t: 0 stored->deployed near port, 1 connected
  return V3(PORT_POS.x - 0.4 + 0.4 * t, 0.5 - 0.36 * t, PORT_POS.z + 0.5 - 0.5 * t);
}
function setHose(endPos, frac) {
  if (hoseMesh) { hoseGroup.remove(hoseMesh); hoseMesh.geometry.dispose(); }
  hoseCurve = new THREE.CatmullRomCurve3([
    HOSE_START.clone(),
    V3(1.9, 0.5, -3.2),
    V3(3.6, 0.16, -3.6),
    endPos.clone()
  ]);
  const geo = new THREE.TubeGeometry(hoseCurve, 48, 0.085, 10);
  if (frac < 1) geo.setDrawRange(0, Math.floor(48 * frac) * 10 * 6);
  hoseMesh = new THREE.Mesh(geo, hoseMat);
  hoseMesh.userData.partId = 'hose';
  hoseGroup.add(hoseMesh);
  coupler.position.copy(hoseCurve.getPoint(Math.min(frac, 1)));
  coupler.visible = frac > 0.05;
  const tangent = hoseCurve.getTangent(Math.min(frac, 1));
  coupler.quaternion.setFromUnitVectors(V3(0, 1, 0), tangent);
}
/* flow indicator */
const flowG = new THREE.Group();
scene.add(flowG);
const flowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
for (let i = 0; i < 8; i++) flowG.add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), flowMat));
flowG.visible = false;

// rear: ladder, bumper, lights
const ladderG = new THREE.Group();
[-0.25, 0.25].forEach(x => ladderG.add(at(cyl(0.025, 0.025, 2.2, M.alu, 8), x, 2.3, -9.95)));
for (let i = 0; i < 6; i++) {
  const r = at(cyl(0.02, 0.02, 0.5, M.alu, 8), 0, 1.35 + i * 0.38, -9.95);
  r.rotation.z = Math.PI / 2; ladderG.add(r);
}
tag(ladderG, 'ladder'); trailer.add(ladderG);
const bumperG = new THREE.Group();
bumperG.add(at(box(2.3, 0.22, 0.12, M.steel), 0, 0.55, -10.35));
[-0.8, 0.8].forEach(x => bumperG.add(at(box(0.1, 0.6, 0.1, M.steel), x, 0.9, -10.28)));
const bumpTape = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.14), tapeMat);
bumpTape.position.set(0, 0.55, -10.42); bumpTape.rotation.y = Math.PI;
bumperG.add(bumpTape);
tag(bumperG, 'rearBumper'); trailer.add(bumperG);
const rearLightsG = new THREE.Group();
[-0.95, 0.95].forEach(x => {
  rearLightsG.add(at(box(0.2, 0.14, 0.05, LM.tail), x, 0.92, -10.4));
  rearLightsG.add(at(box(0.14, 0.14, 0.05, LM.turn), x, 1.12, -10.4));
});
tag(rearLightsG, 'rearLights'); trailer.add(rearLightsG);
// side markers
const sideMarkG = new THREE.Group();
[-1, 1].forEach(s => {
  [1.8, -1.5, -4.8].forEach(z => sideMarkG.add(at(box(0.04, 0.08, 0.16, LM.amber), s * 1.05, 1.42, z)));
  sideMarkG.add(at(box(0.04, 0.08, 0.16, LM.tail), s * 1.02, 1.3, -9.4));
});
tag(sideMarkG, 'sideMarkers'); trailer.add(sideMarkG);
// reflective tape strips along tank sides
const tapeG = new THREE.Group();
[-1, 1].forEach(s => {
  const t = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.1), tapeMat);
  t.position.set(s * 0.9, 1.8, -3.4);
  t.rotation.y = s * Math.PI / 2;
  tapeG.add(t);
});
tag(tapeG, 'reflectiveTape'); trailer.add(tapeG);
// landing gear
const gearG = new THREE.Group();
const gearFeet = [];
[-0.7, 0.7].forEach(x => {
  const leg = new THREE.Group();
  leg.add(at(box(0.15, 0.75, 0.15, M.steel), 0, -0.38, 0));
  const inner = new THREE.Group();
  inner.add(at(box(0.1, 0.6, 0.1, M.alu), 0, -0.3, 0));
  inner.add(at(box(0.26, 0.06, 0.3, M.steel), 0, -0.62, 0));
  inner.position.y = -0.35;
  leg.add(inner);
  gearFeet.push(inner);
  leg.position.set(x, 1.55, 0.9);
  gearG.add(leg);
});
gearG.add(at(box(1.4, 0.08, 0.08, M.steel), 0, 1.15, 0.9));
const crank = new THREE.Group();
crank.add(at(cyl(0.02, 0.02, 0.25, M.steel, 8), 0, 0, 0.1));
crank.children[0].rotation.x = Math.PI / 2;
crank.add(at(box(0.03, 0.12, 0.03, M.steel), 0, -0.07, 0.22));
crank.position.set(0.82, 1.35, 0.9);
gearG.add(crank);
tag(gearG, 'landingGear'); trailer.add(gearG);
// trailer axles/suspension
const suspG = new THREE.Group();
[-8.1, -9.4].forEach(z => {
  [-0.6, 0.6].forEach(x => {
    const bag = cyl(0.16, 0.16, 0.22, std(0x26282c, { roughness: 0.9 }), 12);
    bag.position.set(x, 0.95, z);
    suspG.add(bag);
  });
});
tag(suspG, 'wheelsTrailer'); trailer.add(suspG);
addAxle(trailer, -8.1, 0.52, 0.62, 'wheelsTrailer');
addAxle(trailer, -9.4, 0.52, 0.62, 'wheelsTrailer');
const mudTrailG = new THREE.Group();
[-1, 1].forEach(s => mudTrailG.add(at(box(0.55, 0.6, 0.03, M.rubber), s * 0.95, 0.35, -10.0)));
tag(mudTrailG, 'mudflapsTrailer'); trailer.add(mudTrailG);
// placards (4 sides)
const placardMeshes = [];
function addPlacard(pos, rotY) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5),
    new THREE.MeshBasicMaterial({ map: placardTex.gasoline, transparent: true }));
  m.position.copy(pos); m.rotation.y = rotY;
  tag(m, 'placard');
  trailer.add(m);
  placardMeshes.push(m);
}
addPlacard(V3(0, 2.3, 2.65), 0);            // front cap
addPlacard(V3(0, 1.6, -10.44), Math.PI);    // rear
addPlacard(V3(TANK_R + 0.015, 2.34, -8.2), Math.PI / 2);
addPlacard(V3(-TANK_R - 0.015, 2.34, -8.2), -Math.PI / 2);

shadow(rig);

/* headlight spotlights */
const headSpots = [];
[-0.85, 0.85].forEach(x => {
  const sp = new THREE.SpotLight(0xfff4d0, 0, 30, 0.5, 0.5, 1.2);
  sp.position.set(x, 1.4, 9.0);
  sp.target.position.set(x, 0.6, 20);
  tractor.add(sp); tractor.add(sp.target);
  headSpots.push(sp);
});

/* ================= environment ================= */
const env = new THREE.Group();
scene.add(env);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320),
  new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.97 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
env.add(ground);
const pad = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), M.concrete);
pad.rotation.x = -Math.PI / 2; pad.position.set(2, 0.012, 0); pad.receiveShadow = true;
env.add(pad);
// underground fill port
const portG = new THREE.Group();
portG.add(at(cyl(0.3, 0.3, 0.05, M.green, 18), 0, 0.025, 0));
portG.add(at(cyl(0.32, 0.34, 0.02, M.alu, 18), 0, 0.005, 0));
portG.add(at(cyl(0.2, 0.2, 0.06, std(0xcc7722, { metalness: 0.6 }), 14), 0, 0.05, 0.6)); // vapor port (orange)
[-0.9, 0.9].forEach(x => portG.add(at(cyl(0.07, 0.07, 0.7, M.yellow, 10), x, 0.35, 0)));
portG.position.set(PORT_POS.x, 0, PORT_POS.z);
tag(portG, 'port'); env.add(portG);
// fuel island + canopy
const islandG = new THREE.Group();
islandG.position.set(-9, 0, -1);
const curb = at(box(9, 0.22, 3.2, M.concrete), 0, 0.11, 0); islandG.add(curb);
const pumpTex = canvasTex(128, 256, (x) => {
  x.fillStyle = '#e8e9eb'; x.fillRect(0, 0, 128, 256);
  x.fillStyle = '#b3121b'; x.fillRect(0, 0, 128, 60);
  x.fillStyle = '#fff'; x.font = '900 30px Arial'; x.textAlign = 'center'; x.fillText('PILOT', 64, 42);
  x.fillStyle = '#15171b'; x.fillRect(14, 80, 100, 70);
  x.fillStyle = '#39d353'; x.font = 'bold 20px monospace'; x.fillText('088.8', 64, 112);
  x.fillStyle = '#ffd23f'; x.fillText('$2.99', 64, 140);
});
[-2.6, 2.6].forEach(xx => {
  const p = box(0.75, 1.7, 0.5, new THREE.MeshStandardMaterial({ map: pumpTex, roughness: 0.6 }));
  p.position.set(xx, 1.07, 0);
  tag(p, 'pump'); islandG.add(p);
});
[-4, 4].forEach(xx => islandG.add(at(cyl(0.16, 0.18, 5.6, M.steel, 12), xx, 2.8, 0)));
const canopy = new THREE.Group();
canopy.add(at(box(12, 0.35, 7, M.white), 0, 5.75, 0));
const fasciaTex = makePilotSignTexture('Flying J');
[[0, 3.6], [0, -3.6]].forEach(p => {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 1.1),
    new THREE.MeshStandardMaterial({ map: fasciaTex, emissive: 0xffffff, emissiveMap: fasciaTex, emissiveIntensity: 0 }));
  f.position.set(p[0], 5.35, p[1]);
  if (p[1] < 0) f.rotation.y = Math.PI;
  canopy.add(f);
});
islandG.add(canopy);
env.add(shadow(islandG));
// high sign
const signG = new THREE.Group();
signG.position.set(16, 0, 22);
signG.add(at(cyl(0.3, 0.4, 13, M.steel, 12), 0, 6.5, 0));
const signTex = makePilotSignTexture('Flying J  •  Travel Center');
const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0 });
[[0.16, 0], [-0.16, Math.PI]].forEach(p => {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), signMat);
  s.position.set(0, 13.5, p[0] * 2); s.rotation.y = p[1];
  signG.add(s);
});
signG.add(at(box(6.2, 3.2, 0.3, M.steel), 0, 13.5, 0));
tag(signG, 'sign'); env.add(shadow(signG));
// store building
const store = new THREE.Group();
store.position.set(-26, 0, -10);
store.add(at(box(16, 4.6, 9, std(0xcfc4ae, { roughness: 0.9 })), 0, 2.3, 0));
store.add(at(box(16.2, 0.8, 9.2, std(0xb3121b)), 0, 4.6, 0));
const storeSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.6), new THREE.MeshStandardMaterial({ map: makePilotSignTexture('Travel Center'), emissive: 0xffffff, emissiveMap: makePilotSignTexture('Travel Center'), emissiveIntensity: 0 }));
storeSign.position.set(0, 3.6, 4.56);
store.add(storeSign);
store.add(at(box(10, 2.0, 0.06, M.glass), 0, 1.2, 4.52));
env.add(shadow(store));
// road
const road = new THREE.Mesh(new THREE.PlaneGeometry(320, 9), std(0x2e3134, { roughness: 0.98 }));
road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, 32);
env.add(road);
for (let i = 0; i < 26; i++) {
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.22), std(0xd8d8cf));
  dash.rotation.x = -Math.PI / 2; dash.rotation.z = Math.PI / 2;
  dash.position.set(-150 + i * 12, 0.02, 32);
  env.add(dash);
}
// cones
const conesG = new THREE.Group();
[[3.6, -1.2], [3.6, -7.5], [4.8, -4.2]].forEach(p => {
  const c = new THREE.Group();
  c.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 12), M.orange), 0, 0.25, 0));
  c.add(at(box(0.3, 0.03, 0.3, M.orange), 0, 0.015, 0));
  c.position.set(p[0], 0, p[1]);
  conesG.add(c);
});
tag(conesG, 'cones'); env.add(shadow(conesG));
// chocks (hidden until used)
const chocksG = new THREE.Group();
[[-0.95, -7.4], [0.95, -7.4]].forEach(p => {
  const c = at(box(0.3, 0.22, 0.3, M.yellow), p[0], 0.11, p[1]);
  c.rotation.x = 0.3;
  chocksG.add(c);
});
tag(chocksG, 'chocks');
chocksG.visible = false;
env.add(chocksG);

/* ================= camera controls ================= */
const ctrl = {
  theta: 0.9, phi: 1.25, radius: 22,
  target: V3(2.5, 1.8, 0),
  gTheta: 0.9, gPhi: 1.25, gRadius: 22, gTarget: V3(2.5, 1.8, 0),
};
function ctrlUpdate(dt) {
  const k = Math.min(1, dt * 8);
  ctrl.theta += (ctrl.gTheta - ctrl.theta) * k;
  ctrl.phi += (ctrl.gPhi - ctrl.phi) * k;
  ctrl.radius += (ctrl.gRadius - ctrl.radius) * k;
  ctrl.target.lerp(ctrl.gTarget, k);
  ctrl.gPhi = Math.max(0.15, Math.min(1.52, ctrl.gPhi));
  ctrl.gRadius = Math.max(3, Math.min(90, ctrl.gRadius));
  camera.position.set(
    ctrl.target.x + ctrl.radius * Math.sin(ctrl.phi) * Math.sin(ctrl.theta),
    ctrl.target.y + ctrl.radius * Math.cos(ctrl.phi),
    ctrl.target.z + ctrl.radius * Math.sin(ctrl.phi) * Math.cos(ctrl.theta)
  );
  camera.lookAt(ctrl.target);
}
const pointers = new Map();
let downPos = null, moved = false, pinchDist = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
  if (pointers.size === 1) { downPos = { x: e.clientX, y: e.clientY }; moved = false; }
  if (pointers.size === 2) {
    const p = [...pointers.values()];
    pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }
  state.showcase = false;
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 7) moved = true;
  if (pointers.size === 1) {
    if (p.button === 2) { // right-drag pan
      panBy(dx, dy);
    } else {
      ctrl.gTheta -= dx * 0.006;
      ctrl.gPhi -= dy * 0.006;
    }
  } else if (pointers.size === 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchDist > 0) ctrl.gRadius *= pinchDist / d;
    pinchDist = d;
    panBy(dx * 0.5, dy * 0.5);
  }
});
function panBy(dx, dy) {
  const right = V3(Math.cos(ctrl.theta), 0, -Math.sin(ctrl.theta));
  const fwd = V3(-Math.sin(ctrl.theta), 0, -Math.cos(ctrl.theta));
  const s = ctrl.radius * 0.0015;
  ctrl.gTarget.addScaledVector(right, -dx * s).addScaledVector(fwd, -dy * s);
  ctrl.gTarget.x = Math.max(-60, Math.min(60, ctrl.gTarget.x));
  ctrl.gTarget.z = Math.max(-60, Math.min(60, ctrl.gTarget.z));
  ctrl.gTarget.y = Math.max(0.3, Math.min(16, ctrl.gTarget.y));
}
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0 && downPos && !moved && e.type === 'pointerup') pick(e.clientX, e.clientY);
  if (pointers.size === 0) downPos = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  ctrl.gRadius *= (1 + Math.sign(e.deltaY) * 0.1);
  state.showcase = false;
}, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

/* ================= picking ================= */
const raycaster = new THREE.Raycaster();
let highlightBox = null;
let selectedId = null;
function clearHighlight() {
  if (highlightBox) { scene.remove(highlightBox); highlightBox = null; }
  selectedId = null;
}
function highlightObj(obj) {
  if (highlightBox) scene.remove(highlightBox);
  const b = new THREE.Box3().setFromObject(obj);
  highlightBox = new THREE.Box3Helper(b, 0xffd23f);
  scene.add(highlightBox);
}
function findPartId(obj) {
  let o = obj;
  while (o) { if (o.userData.partId) return { id: o.userData.partId, root: o }; o = o.parent; }
  return null;
}
function pick(cx, cy) {
  if (document.body.classList.contains('photo')) { setPhoto(false); return; }
  const r = canvas.getBoundingClientRect();
  const m = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(m, camera);
  const hits = raycaster.intersectObjects(pickables, true);
  for (const h of hits) {
    if (!h.object.visible) continue;
    const f = findPartId(h.object);
    if (f && INFO[f.id]) { selectPart(f.id, f.root); return; }
  }
  closeInfo();
}
function selectPart(id, root) {
  root = root || (partRoots[id] && partRoots[id][0]);
  if (!root) return;
  selectedId = id;
  highlightObj(root);
  const el = document.getElementById('infoPanel');
  document.getElementById('infoTitle').textContent = INFO[id][0];
  let extra = '';
  if (id === 'placard') extra = '<p><span class="lbl">Current mode:</span> ' + cargoLabel() + '</p>';
  document.getElementById('infoBody').innerHTML = infoHTML(id) + extra;
  el.classList.remove('hidden');
  hideHint();
}
function closeInfo() {
  document.getElementById('infoPanel').classList.add('hidden');
  clearHighlight();
}
function focusPart(id) {
  const root = partRoots[id] && partRoots[id][0];
  if (!root) return;
  const b = new THREE.Box3().setFromObject(root);
  const c = b.getCenter(new THREE.Vector3());
  const size = b.getSize(new THREE.Vector3()).length();
  ctrl.gTarget.copy(c);
  ctrl.gRadius = Math.max(3.2, size * 1.7);
}

/* ================= tween engine ================= */
const tweens = [];
function tween(dur, onU, onDone) {
  tweens.push({ t: 0, dur, onU, onDone });
}
function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function stepTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const f = Math.min(1, tw.t / tw.dur);
    tw.onU(ease(f));
    if (f >= 1) { tweens.splice(i, 1); if (tw.onDone) tw.onDone(); }
  }
}

/* ================= state & actions ================= */
const state = {
  engine: false, head: false, marker: false, brake: false, hazard: false,
  hood: false, doorL: false, doorR: false,
  gearDown: false, valve: false, hose: 'stored', cargo: 'gasoline',
  exploded: false, xray: false, night: false,
  mode: 'explore', showcase: false, flow: false, chocks: false,
  driveInput: { fwd: false, back: false, left: false, right: false },
  speed: 0, busy: false,
};
function cargoLabel() {
  return state.cargo === 'gasoline' ? 'GASOLINE (UN 1203)' :
         state.cargo === 'diesel' ? 'DIESEL (UN 1993)' : 'EMPTY / CLEANED';
}
function toast(msg, ms) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.add('hidden'), ms || 2600);
}
function hideHint() {
  const h = document.getElementById('tapHint');
  if (h) h.style.opacity = '0';
}

/* --- animated actions --- */
function setHood(open, silent) {
  state.hood = open;
  const from = hoodG.rotation.x, to = open ? 1.15 : 0;
  tween(0.9, f => { hoodG.rotation.x = from + (to - from) * f; });
  if (!silent) toast(open ? 'Hood tilted forward — engine bay exposed' : 'Hood closed and latched');
  refreshUI();
}
function setDoor(which, open) {
  state[which] = open;
  const piv = which === 'doorL' ? doorLPiv : doorRPiv;
  const sign = which === 'doorL' ? 1 : -1;
  const from = piv.rotation.y, to = open ? sign * 1.15 : 0;
  tween(0.6, f => { piv.rotation.y = from + (to - from) * f; });
  refreshUI();
}
function setEngine(on) {
  state.engine = on;
  gaugeMat.map = makeGaugeTexture(on);
  gaugeMat.map.needsUpdate = true;
  audio.engine(on);
  toast(on ? 'Engine running — watch the fan and gauges' : 'Engine shut down');
  refreshUI();
}
function setGear(down) {
  if (state.mode === 'drive' && down) { toast('Raise impossible in drive… gear must stay UP while driving'); return; }
  state.gearDown = down;
  const from = gearFeet[0].position.y, to = down ? -0.72 : -0.35;
  tween(1.4, f => {
    gearFeet.forEach(g => { g.position.y = from + (to - from) * f; });
    crank.rotation.x += 0.3;
  });
  toast(down ? 'Landing gear cranked DOWN (supports the trailer when uncoupled)' : 'Landing gear cranked UP — always up before driving!');
  refreshUI();
}
function setValve(open) {
  if (open && state.hose !== 'connected' && state.mode !== 'unload') {
    toast('Tip: connect the hose first — opening a product valve with no hose means a spill!');
  }
  state.valve = open;
  const from = valveWheel.rotation.x, to = open ? Math.PI * 1.5 : 0;
  tween(1.0, f => { valveWheel.rotation.x = from + (to - from) * f; });
  updateFlow();
  refreshUI();
}
function updateFlow() {
  state.flow = state.valve && state.hose === 'connected' && state.cargo !== 'empty';
  flowG.visible = state.flow;
}
function hoseDeploy(done) {
  if (state.hose !== 'stored') return;
  if (rig.position.lengthSq() > 4 || Math.abs(rig.rotation.y) > 0.25) {
    toast('Park back at the fill port first — hit Reset to bring the rig home');
    return;
  }
  state.busy = true;
  const end = hoseEndFor(0);
  tween(1.2, f => setHose(end, f), () => {
    state.hose = 'out'; state.busy = false;
    toast('Hose pulled from the tube and laid out to the fill port');
    refreshUI(); if (done) done();
  });
}
function hoseConnect(done) {
  if (state.hose !== 'out') return;
  state.busy = true;
  const from = hoseEndFor(0), to = hoseEndFor(1);
  tween(0.8, f => setHose(from.clone().lerp(to, f), 1), () => {
    state.hose = 'connected'; state.busy = false;
    toast('Cam-lock coupler seated on the underground tank port');
    updateFlow(); refreshUI(); if (done) done();
  });
}
function hoseDisconnect(done) {
  if (state.hose !== 'connected') return;
  if (state.valve) { toast('Close the valve before disconnecting!'); if (!done) return; }
  state.busy = true;
  const from = hoseEndFor(1), to = hoseEndFor(0);
  tween(0.8, f => setHose(from.clone().lerp(to, f), 1), () => {
    state.hose = 'out'; state.busy = false;
    updateFlow(); refreshUI(); if (done) done();
  });
}
function hoseStore(done) {
  if (state.hose !== 'out') return;
  state.busy = true;
  const end = hoseEndFor(0);
  tween(1.0, f => setHose(end, 1 - f), () => {
    if (hoseMesh) { hoseGroup.remove(hoseMesh); hoseMesh.geometry.dispose(); hoseMesh = null; }
    coupler.visible = false;
    state.hose = 'stored'; state.busy = false;
    toast('Hose drained and stored in the tube, end cap latched');
    refreshUI(); if (done) done();
  });
}
function cycleCargo() {
  state.cargo = state.cargo === 'gasoline' ? 'diesel' : state.cargo === 'diesel' ? 'empty' : 'gasoline';
  placardMeshes.forEach(m => { m.material.map = placardTex[state.cargo]; m.material.needsUpdate = true; });
  toast('Cargo mode: ' + cargoLabel() + ' — the cargo determines the placard');
  updateFlow(); refreshUI();
  if (selectedId === 'placard') selectPart('placard');
}
/* exploded view */
const EXPLODE = [];
function reg(obj, off) { EXPLODE.push({ obj, base: obj.position.clone(), off }); }
reg(hoodG, V3(0, 1.6, 2.2));
reg(cabG, V3(0, 2.0, 0.6));
reg(bay, V3(0, 1.0, 0.8));
reg(fwG, V3(0, 1.2, 0));
reg(tankG, V3(0, 2.6, 0));
reg(catwalkG, V3(0, 4.2, 0));
reg(hatchG, V3(0, 3.6, 0));
reg(manifoldG, V3(1.8, -0.2, 0));
reg(valveWheel, V3(1.8, -0.2, 0));
reg(hoseTubeG, V3(2.6, 0, 0));
reg(gearG, V3(0, -0.6, 1.2));
reg(ladderG, V3(0, 0.6, -2.2));
reg(bumperG, V3(0, -0.4, -1.6));
reg(vaporG, V3(0.8, 2.6, 0));
function setExploded(on) {
  if (on && state.mode === 'drive') exitMode();
  state.exploded = on;
  compG.visible = on || state.xray;
  shellMat.transparent = true;
  const from = on ? 0 : 1, to = on ? 1 : 0;
  tween(1.2, f => {
    const k = from + (to - from) * f;
    EXPLODE.forEach(e => e.obj.position.copy(e.base).addScaledVector(e.off, k));
    shellMat.opacity = 1 - k * 0.8;
    compG.position.set(0, TANK_Y + 2.6 * k, -3.75);
  }, () => {
    if (!on) {
      shellMat.opacity = state.xray ? 0.22 : 1;
      shellMat.transparent = state.xray;
      compG.visible = state.xray;
    }
  });
  toast(on ? 'Exploded view — every major system separated' : 'Systems reassembled');
  refreshUI();
}
function setXray(on) {
  state.xray = on;
  if (!state.exploded) {
    compG.visible = on;
    shellMat.transparent = true;
    const from = shellMat.opacity, to = on ? 0.22 : 1;
    tween(0.6, f => { shellMat.opacity = from + (to - from) * f; }, () => { if (!on) shellMat.transparent = false; });
  }
  toast(on ? 'X-Ray: 4 internal compartments — different grades ride in separate tanks' : 'Shell view restored');
  refreshUI();
}
function setNight(on) {
  state.night = on;
  scene.background.set(on ? NIGHT_SKY : DAY_SKY);
  scene.fog.color.set(on ? NIGHT_SKY : DAY_SKY);
  hemi.intensity = on ? 0.18 : 0.85;
  sun.intensity = on ? 0.06 : 2.0;
  nightLight.intensity = on ? 1.6 : 0;
  env.traverse(n => {
    if (n.isMesh && n.material.emissiveMap) n.material.emissiveIntensity = on ? 0.9 : 0;
  });
  refreshUI();
}
function setPhoto(on) {
  document.body.classList.toggle('photo', on);
  if (on) toast('Photo mode — tap anywhere to bring the UI back', 3500);
}
function setShowcase(on) {
  state.showcase = on;
  if (on) { ctrl.gTarget.set(0, 2.0, -1); ctrl.gRadius = 24; ctrl.gPhi = 1.2; toast('Showcase camera — sit back and admire the rig'); }
  refreshUI();
}

/* lights */
function applyLightMats() {
  LM.head.emissiveIntensity = state.head ? 2.2 : 0;
  LM.amber.emissiveIntensity = state.marker ? 1.6 : 0;
  LM.tail.emissiveIntensity = state.brake ? 2.2 : (state.marker ? 0.7 : 0);
  headSpots.forEach(s => { s.intensity = state.head ? (state.night ? 60 : 12) : 0; });
}

/* ================= modes: pre-trip / unload ================= */
const PRETRIP = [
  ['engine', 'Engine bay', 'Hood tilted. Look for oil, coolant, or fuel leaks; check wiring and mounts. A fuel hauler starts every day with a clean, dry engine bay.'],
  ['coolant', 'Fluids', 'Oil level on the dipstick, coolant between MIN/MAX, power steering full. Never open a hot radiator.'],
  ['belts', 'Belts & hoses', 'Press the belt — about 1/2" to 3/4" of give. No cracks, fraying, or soft/bulging coolant hoses.'],
  ['radiator', 'Radiator & fan', 'Core clear of debris, no leaks, fan blades intact.'],
  ['batteries', 'Batteries', 'Hold-downs tight, terminals clean, box cover secure.'],
  ['headlights', 'Lights — front', 'Headlights high/low, turn signals, and 4-way flashers all work.'],
  ['mirrors', 'Mirrors & glass', 'Mirrors clean, tight, adjusted. Windshield free of cracks in the wiper sweep.'],
  ['windshield', 'Wipers', 'Blades not torn, arms have tension, washers spray.'],
  ['wheelsTractor', 'Steer tires & wheels', 'Min 4/32" tread, even wear, proper inflation, no sidewall cuts. Lug nuts tight — look for rust trails or shiny threads.'],
  ['fuelTanks', 'Tractor fuel tanks', 'Caps tight, straps secure, no leaks. This diesel runs the truck — the cargo tank is separate.'],
  ['airLines', 'Air lines & pigtail', 'Red/blue gladhands sealed, no audible leaks, electric line firmly seated, lines not chafing.'],
  ['fifthWheel', 'Fifth wheel', 'Greased plate, mounting bolts tight, no cracks. Release arm fully in.'],
  ['kingpin', 'Kingpin & jaws', 'Locking jaws fully closed AROUND the kingpin (not in front/behind). No gap between fifth wheel and trailer apron. Tug test done.'],
  ['dash', 'In-cab', 'Gauges working, air pressure builds to ~120 psi, low-air warning works, horn, seat belt.'],
  ['extinguisher', 'Safety equipment', 'Fire extinguisher charged and secured, three reflective triangles, spare fuses.'],
  ['tankShell', 'Tank shell', 'Walk the tank: dents, gouges, cracks, weeping welds, or anything dripping. ANY leak on a loaded gasoline trailer = do not move.'],
  ['tankFrame', 'Frame & saddles', 'Welds where saddle meets shell are a known crack point — look closely.'],
  ['catwalk', 'Catwalk', 'Grip surface intact and clear. Use fall protection at the rack in real life.'],
  ['hatch', 'Manholes & vents', 'Covers latched, gaskets sound, vents clear, no product around the rims.'],
  ['valves', 'Valves & manifold', 'Internal valves closed, dust caps on the API adapters, no drips, handles move freely.'],
  ['hose', 'Hoses & tubes', 'Hoses free of cuts and soft spots, couplers undamaged, tube end caps latched.'],
  ['placard', 'Placards', 'Correct UN number for the cargo on ALL FOUR sides, legible and secure.'],
  ['reflectiveTape', 'Conspicuity tape', 'Red/white tape continuous along sides and rear, not peeling.'],
  ['rearLights', 'Rear lights', 'Tail, brake, turn, and marker lights all work — have a helper or use reflections.'],
  ['wheelsTrailer', 'Trailer tires & suspension', 'Duals not touching, nothing wedged between them, min 2/32" tread, airbags not leaking, hubs not slinging oil.'],
  ['landingGear', 'Landing gear', 'Fully raised, crank stowed. Legs bent or dragging will destroy them at speed.'],
  ['rearBumper', 'Rear bumper & ladder', 'Underride guard solid, ladder rungs tight.'],
  ['mudflapsTrailer', 'Final walkaround', 'Mud flaps on, nothing hanging, no fresh drips beneath the trailer. You’re ready to roll.'],
];
let stepIdx = 0;
let UNLOAD = [];
function buildUnload() {
  UNLOAD = [
    ['port', 'Park & secure', 'Truck positioned at the fill ports, parking brakes set, engine per site policy. Four-ways on.', () => { state.hazard = true; refreshUI(); }],
    ['chocks', 'Chock the wheels', 'Chocks go against the trailer tires — the rig must not move an inch during the drop.', () => { chocksG.visible = true; state.chocks = true; }],
    ['placard', 'Verify cargo & paperwork', 'Match the bill of lading to the placards and to the compartment contents: ' + cargoLabel() + '.', null],
    ['port', 'Identify the right fill port', 'Regular, premium, and diesel each have their own underground tank. Wrong port = contaminated station tanks.', null],
    ['emergencyShutoff', 'Locate emergency shutoff', 'BEFORE anything flows, know where the remote shutoff is. It closes every internal valve instantly.', null],
    ['valves', 'Inspect manifold', 'Dust caps off, adapters clean, internal valves confirmed closed.', null],
    ['hose', 'Pull the hose', 'Drop hose comes out of the tube and gets walked to the port — no kinks.', () => hoseDeploy()],
    ['port', 'Connect to the port', 'Cam-locks seated and latched on the underground tank fitting.', () => hoseConnect()],
    ['vaporRecovery', 'Vapor recovery', 'The vapor hose (orange fittings) returns gasoline vapor from the station tank back into the trailer instead of the air.', null],
    ['valves', 'Open valve — product flows', 'Internal valve open, product gravity-drops. Watch the flow through the hose. The driver stays at the truck the entire time.', () => setValve(true)],
    ['compartments', 'Monitor the drop', 'One compartment at a time. Watch the sight glass, listen, and never walk away from a flowing hose.', () => { if (!state.xray && !state.exploded) setXray(true); }],
    ['valves', 'Close valve — transfer done', 'Compartment empty. Valve closed, hose drains down toward the port.', () => { setValve(false); if (state.xray) setXray(false); }],
    ['hose', 'Disconnect & drain', 'Coupler cracked open slowly to relieve pressure, hose drained fully.', () => hoseDisconnect()],
    ['hoseTubes', 'Store the hose', 'Hose back in the tube, end caps latched.', () => hoseStore()],
    ['chocks', 'Pick up & roll', 'Chocks and cones collected, caps back on the ports, paperwork signed. Ready for the next stop.', () => { chocksG.visible = false; state.chocks = false; state.hazard = false; refreshUI(); }],
  ];
}
function enterMode(mode) {
  exitMode(true);
  state.mode = mode;
  stepIdx = 0;
  if (mode === 'pretrip') {
    toast('Pre-trip inspection — the walkaround every driver does before every run', 3200);
    showStep();
  } else if (mode === 'unload') {
    buildUnload();
    toast('Educational animation only. Real fuel delivery must follow company, DOT, site, and hazmat procedures.', 4200);
    showStep();
  } else if (mode === 'drive') {
    // secure the rig first
    if (state.hose !== 'stored') { if (state.valve) setValve(false); hoseDisconnect(() => hoseStore()); if (state.hose === 'out') hoseStore(); }
    if (state.gearDown) setGear(false);
    if (state.hood) setHood(false, true);
    if (state.doorL) setDoor('doorL', false);
    if (state.doorR) setDoor('doorR', false);
    if (state.exploded) setExploded(false);
    if (!state.engine) setEngine(true);
    chocksG.visible = false;
    document.getElementById('drivePad').classList.remove('hidden');
    toast('Drive demo — arrows / WASD or the pad. Easy on the throttle, it’s 80,000 lbs.', 3500);
  }
  refreshUI();
}
function exitMode(silent) {
  if (state.mode === 'drive') {
    document.getElementById('drivePad').classList.add('hidden');
    state.speed = 0;
  }
  document.getElementById('stepPanel').classList.add('hidden');
  state.mode = 'explore';
  clearHighlight();
  if (!silent) refreshUI();
}
function showStep() {
  const steps = state.mode === 'pretrip' ? PRETRIP : UNLOAD;
  const s = steps[stepIdx];
  if (!s) return;
  const panel = document.getElementById('stepPanel');
  panel.classList.remove('hidden');
  document.getElementById('stepTitle').textContent =
    (state.mode === 'pretrip' ? '🔍 ' : '⛽ ') + s[1];
  document.getElementById('stepProgress').textContent = (stepIdx + 1) + '/' + steps.length;
  document.getElementById('stepBody').innerHTML = '<p>' + s[2] + '</p>' +
    (state.mode === 'unload' ? '<p style="color:#9aa1ab;font-size:11px;margin-top:6px">Educational animation only — not real hazmat training.</p>' : '');
  document.getElementById('stepPrev').disabled = stepIdx === 0;
  document.getElementById('stepNext').textContent = stepIdx === steps.length - 1 ? 'Finish ✓' : 'Next ▶';
  // engine-bay steps need the hood tilted
  const bayIds = ['engine', 'coolant', 'belts', 'radiator', 'fan', 'oilCheck', 'airfilter'];
  if (state.mode === 'pretrip') {
    if (bayIds.includes(s[0]) && !state.hood) setHood(true, true);
    else if (!bayIds.includes(s[0]) && state.hood) setHood(false, true);
  }
  const root = partRoots[s[0]] && partRoots[s[0]][0];
  if (root) { highlightObj(root); focusPart(s[0]); }
  if (state.mode === 'unload' && s[3]) s[3]();
}
function stepNav(dir) {
  const steps = state.mode === 'pretrip' ? PRETRIP : UNLOAD;
  stepIdx += dir;
  if (stepIdx >= steps.length) {
    const done = state.mode === 'pretrip' ?
      'Pre-trip complete! A real inspection takes 15–30 minutes and can save lives.' :
      'Delivery complete! That’s the shape of a real gasoline drop — minus about 40 pages of procedures.';
    exitMode(); toast(done, 4000); return;
  }
  if (stepIdx < 0) stepIdx = 0;
  showStep();
}

/* ================= reset ================= */
function resetAll() {
  exitMode(true);
  if (state.hood) setHood(false, true);
  if (state.doorL) setDoor('doorL', false);
  if (state.doorR) setDoor('doorR', false);
  if (state.engine) setEngine(false);
  if (state.valve) setValve(false);
  if (state.gearDown) setGear(false);
  if (state.exploded) setExploded(false);
  if (state.xray) setXray(false);
  state.head = state.marker = state.brake = state.hazard = false;
  if (state.hose === 'connected') hoseDisconnect(() => hoseStore());
  else if (state.hose === 'out') hoseStore();
  if (state.cargo !== 'gasoline') { state.cargo = 'empty'; cycleCargo(); }
  chocksG.visible = false; state.chocks = false;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  state.speed = 0;
  ctrl.gTarget.set(2.5, 1.8, 0); ctrl.gRadius = 22; ctrl.gTheta = 0.9; ctrl.gPhi = 1.25;
  closeInfo();
  applyLightMats();
  refreshUI();
  toast('Everything reset — fresh rig, ready to explore');
}

/* ================= audio (tiny, procedural) ================= */
const audio = (function () {
  let ac = null, engOsc = null, engGain = null;
  function ctx() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  return {
    engine(on) {
      const a = ctx(); if (!a) return;
      if (on && !engOsc) {
        engOsc = a.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 42;
        const lfo = a.createOscillator(); lfo.frequency.value = 11;
        const lfoG = a.createGain(); lfoG.gain.value = 6;
        lfo.connect(lfoG); lfoG.connect(engOsc.frequency);
        const filt = a.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 130;
        engGain = a.createGain(); engGain.gain.value = 0;
        engOsc.connect(filt); filt.connect(engGain); engGain.connect(a.destination);
        engOsc.start(); lfo.start();
        engGain.gain.linearRampToValueAtTime(0.06, a.currentTime + 0.8);
        engOsc._lfo = lfo;
      } else if (!on && engOsc) {
        engGain.gain.linearRampToValueAtTime(0, a.currentTime + 0.5);
        const o = engOsc, l = engOsc._lfo;
        setTimeout(() => { try { o.stop(); l.stop(); } catch (e) { } }, 600);
        engOsc = null;
      }
    },
    horn() {
      const a = ctx(); if (!a) return;
      [310, 372].forEach(f => {
        const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const g = a.createGain(); g.gain.value = 0.09;
        o.connect(g); g.connect(a.destination);
        o.start();
        g.gain.setValueAtTime(0.09, a.currentTime + 0.55);
        g.gain.linearRampToValueAtTime(0, a.currentTime + 0.75);
        o.stop(a.currentTime + 0.8);
      });
    }
  };
})();

/* ================= UI ================= */
const controlsEl = document.getElementById('controls');
const BTN = {};
const UI_GROUPS = [
  ['Tractor', [
    ['engine', () => (state.engine ? '🔴 Stop Engine' : '🟢 Start Engine'), () => setEngine(!state.engine)],
    ['horn', () => '📢 Horn', () => { audio.horn(); toast('HOOOONK!', 900); }],
    ['hood', () => (state.hood ? 'Close Hood' : 'Open Hood'), () => setHood(!state.hood)],
    ['doorL', () => (state.doorL ? 'Close Driver Door' : 'Driver Door'), () => setDoor('doorL', !state.doorL)],
    ['doorR', () => (state.doorR ? 'Close Pass. Door' : 'Passenger Door'), () => setDoor('doorR', !state.doorR)],
  ]],
  ['Lights', [
    ['head', () => 'Headlights', () => { state.head = !state.head; applyLightMats(); refreshUI(); }],
    ['marker', () => 'Markers', () => { state.marker = !state.marker; applyLightMats(); refreshUI(); }],
    ['brake', () => 'Brake Lights', () => { state.brake = !state.brake; applyLightMats(); refreshUI(); }],
    ['hazard', () => 'Hazards', () => { state.hazard = !state.hazard; refreshUI(); }],
  ]],
  ['Tanker', [
    ['gear', () => (state.gearDown ? 'Raise Landing Gear' : 'Lower Landing Gear'), () => setGear(!state.gearDown)],
    ['valve', () => (state.valve ? 'Close Valve' : 'Open Valve'), () => setValve(!state.valve)],
    ['hosePull', () => (state.hose === 'stored' ? 'Pull Out Hose' : 'Store Hose'), () => {
      if (state.busy) return;
      if (state.hose === 'stored') hoseDeploy();
      else if (state.hose === 'out') hoseStore();
      else toast('Disconnect the hose first');
    }],
    ['hoseConn', () => (state.hose === 'connected' ? 'Disconnect Hose' : 'Connect Hose'), () => {
      if (state.busy) return;
      if (state.hose === 'out') hoseConnect();
      else if (state.hose === 'connected') { if (state.valve) { toast('Close the valve before disconnecting!'); } else hoseDisconnect(); }
      else toast('Pull the hose out first');
    }],
    ['cargo', () => '🛢 Cargo: ' + (state.cargo === 'gasoline' ? 'Gasoline' : state.cargo === 'diesel' ? 'Diesel' : 'Empty'), cycleCargo],
    ['xray', () => (state.xray ? 'Solid Tank' : 'X-Ray Tank'), () => setXray(!state.xray)],
  ]],
  ['Modes & Views', [
    ['pretrip', () => '🔍 Pre-Trip Inspection', () => enterMode('pretrip')],
    ['unload', () => '⛽ Unloading Demo', () => enterMode('unload')],
    ['drive', () => (state.mode === 'drive' ? '🅿 Stop Driving' : '🚚 Drive Demo'), () => state.mode === 'drive' ? exitMode() : enterMode('drive')],
    ['explode', () => (state.exploded ? 'Assemble' : '💥 Exploded View'), () => setExploded(!state.exploded)],
    ['night', () => (state.night ? '☀️ Day' : '🌙 Night'), () => setNight(!state.night)],
    ['showcase', () => '🎥 Showcase Cam', () => setShowcase(!state.showcase)],
    ['photo', () => '📸 Photo Mode', () => setPhoto(true)],
    ['manual', () => '📘 Field Manual', () => document.getElementById('manualModal').classList.remove('hidden')],
    ['reset', () => '↺ Reset All', resetAll],
  ]],
];
UI_GROUPS.forEach(([title, btns]) => {
  const h = document.createElement('h3'); h.textContent = title; controlsEl.appendChild(h);
  const grp = document.createElement('div'); grp.className = 'grp'; controlsEl.appendChild(grp);
  btns.forEach(([id, label, fn]) => {
    const b = document.createElement('button');
    b.id = 'btn_' + id;
    b.addEventListener('click', () => { fn(); refreshUI(); });
    grp.appendChild(b);
    BTN[id] = { el: b, label };
  });
});
function refreshUI() {
  Object.values(BTN).forEach(b => { b.el.textContent = b.label(); });
  BTN.head.el.classList.toggle('active', state.head);
  BTN.marker.el.classList.toggle('active', state.marker);
  BTN.brake.el.classList.toggle('active', state.brake);
  BTN.hazard.el.classList.toggle('active', state.hazard);
  BTN.engine.el.classList.toggle('active', state.engine);
  BTN.xray.el.classList.toggle('active', state.xray);
  BTN.explode.el.classList.toggle('active', state.exploded);
  BTN.showcase.el.classList.toggle('active', state.showcase);
  const chip = (id, txt, on, warn) => {
    const el = document.getElementById(id);
    el.textContent = txt;
    el.classList.toggle('on', !!on);
    el.classList.toggle('warn', !!warn);
  };
  chip('stEngine', 'Engine: ' + (state.engine ? 'RUNNING' : 'OFF'), state.engine);
  const lights = [state.head && 'head', state.marker && 'marker', state.brake && 'brake', state.hazard && 'hazard'].filter(Boolean);
  chip('stLights', 'Lights: ' + (lights.length ? lights.join('+') : 'off'), lights.length);
  const doors = [state.hood && 'hood', state.doorL && 'L', state.doorR && 'R'].filter(Boolean);
  chip('stDoors', doors.length ? 'Open: ' + doors.join('+') : 'Doors: closed', doors.length);
  chip('stGear', 'Landing gear: ' + (state.gearDown ? 'DOWN' : 'UP'), false, state.gearDown);
  chip('stHose', 'Hose: ' + state.hose + (state.flow ? ' • FLOWING' : ''), state.hose !== 'stored', state.flow);
  chip('stValve', 'Valve: ' + (state.valve ? 'OPEN' : 'closed'), false, state.valve);
  chip('stCargo', 'Cargo: ' + cargoLabel(), false, false);
  chip('stMode', 'Mode: ' + ({ explore: 'Explore', pretrip: 'Pre-Trip', unload: 'Unloading Demo', drive: 'Drive' })[state.mode], state.mode !== 'explore');
}
document.getElementById('menuToggle').addEventListener('click', () => {
  controlsEl.classList.toggle('open');
  hideHint();
});
document.getElementById('infoClose').addEventListener('click', closeInfo);
document.getElementById('infoFocus').addEventListener('click', () => { if (selectedId) focusPart(selectedId); });
document.getElementById('stepNext').addEventListener('click', () => stepNav(1));
document.getElementById('stepPrev').addEventListener('click', () => stepNav(-1));
document.getElementById('stepExit').addEventListener('click', () => { exitMode(); });
document.getElementById('manualClose').addEventListener('click', () => document.getElementById('manualModal').classList.add('hidden'));
document.getElementById('manualModal').addEventListener('click', (e) => {
  if (e.target.id === 'manualModal') e.target.classList.add('hidden');
});
/* manual content */
(function buildManual() {
  const body = document.getElementById('manualBody');
  let html = '<p style="color:#ffd23f;font-weight:600">Everything on this rig, in one place. Tap any part in the 3D view for the same info in context.</p>' +
    '<p style="color:#9aa1ab;font-size:11px">Educational model only — not a replacement for company/DOT training.</p>';
  const ids = Object.keys(INFO).filter(k => INFO[k]);
  ids.sort((a, b) => INFO[a][0].localeCompare(INFO[b][0]));
  ids.forEach(id => {
    const e = INFO[id];
    html += '<h4>' + e[0] + '</h4><p>' + e[1] + ' ' + e[2] + '<br><i>Check: ' + e[3] + '</i></p>';
  });
  body.innerHTML = html;
})();
/* drive pad + keyboard */
const padMap = { fwd: 'fwd', back: 'back', left: 'left', right: 'right' };
document.querySelectorAll('#drivePad button').forEach(b => {
  const k = padMap[b.dataset.k];
  const set = (v) => (e) => { e.preventDefault(); state.driveInput[k] = v; };
  b.addEventListener('pointerdown', set(true));
  b.addEventListener('pointerup', set(false));
  b.addEventListener('pointerleave', set(false));
  b.addEventListener('pointercancel', set(false));
});
const KEYMAP = { ArrowUp: 'fwd', KeyW: 'fwd', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { state.driveInput[KEYMAP[e.code]] = true; if (state.mode === 'drive') e.preventDefault(); }
  if (e.code === 'KeyH') { audio.horn(); }
  if (e.code === 'KeyL') { state.head = !state.head; applyLightMats(); refreshUI(); }
  if (e.code === 'KeyE') { setEngine(!state.engine); }
});
window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) state.driveInput[KEYMAP[e.code]] = false; });

/* ================= main loop ================= */
let last = performance.now();
let hazardPhase = 0;
function resize() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resize);

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  resize();
  stepTweens(dt);
  ctrlUpdate(dt);
  const t = now / 1000;

  // showcase auto orbit
  if (state.showcase) ctrl.gTheta += dt * 0.16;

  // engine effects (jitter on tractor root so it can't fight the exploded-view offsets)
  if (state.engine) {
    fan.rotation.z += dt * 18;
    tractor.position.y = Math.sin(t * 42) * 0.0045;
  } else tractor.position.y = 0;

  // hazards blink
  hazardPhase += dt;
  const blink = state.hazard && (hazardPhase % 1.0) < 0.5;
  LM.turn.emissiveIntensity = blink ? 2.4 : 0;

  // flow indicator
  if (state.flow && hoseCurve) {
    flowG.visible = true;
    flowG.children.forEach((s, i) => {
      const f = (t * 0.35 + i / 8) % 1;
      s.position.copy(hoseCurve.getPoint(f));
    });
  } else flowG.visible = false;

  // drive
  if (state.mode === 'drive') {
    const di = state.driveInput;
    const target = di.fwd ? 4.5 : di.back ? -2 : 0;
    state.speed += (target - state.speed) * Math.min(1, dt * 1.5);
    const steer = (di.left ? 1 : 0) - (di.right ? 1 : 0);
    steerPivots.forEach(p => { p.rotation.y += ((steer * 0.45) - p.rotation.y) * Math.min(1, dt * 6); });
    if (Math.abs(state.speed) > 0.02) {
      rig.rotation.y += steer * state.speed * dt * 0.12;
      const fwd = V3(Math.sin(rig.rotation.y), 0, Math.cos(rig.rotation.y));
      rig.position.addScaledVector(fwd, state.speed * dt);
      rig.position.x = Math.max(-65, Math.min(65, rig.position.x));
      rig.position.z = Math.max(-65, Math.min(65, rig.position.z));
      spinWheels.forEach(w => { w.children.forEach(c => c.rotation.x += state.speed * dt / 0.52); });
      // camera follows
      const behind = rig.position.clone().addScaledVector(fwd, -1).add(V3(0, 2.5, 0));
      ctrl.gTarget.lerp(behind, Math.min(1, dt * 2));
    }
  } else if (state.engine) {
    // gentle idle wheel shimmer none; nothing
  }

  renderer.render(scene, camera);
}
setHose(hoseEndFor(0), 0); // init hose plumbing (hidden)
if (hoseMesh) { hoseGroup.remove(hoseMesh); hoseMesh.geometry.dispose(); hoseMesh = null; coupler.visible = false; }
applyLightMats();
refreshUI();
resize();
requestAnimationFrame(animate);

/* fade the tap hint after a while */
setTimeout(hideHint, 12000);
})();
