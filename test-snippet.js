// ==== TESTS ====
const assert = (cond, msg) => { if (!cond) { console.error('FAIL: ' + msg); process.exitCode = 1; } else console.log('ok - ' + msg); };

function frames(n) { for (let i = 0; i < n; i++) loop((lastT || 0) + 16.7); }
function waitResolve(max) {
  let g = 0;
  while ((state === 'fire' || state === 'settle' || state === 'waiting') && g++ < (max || 3000)) loop((lastT || 0) + 16.7);
  if (state === 'fire' || state === 'settle' || state === 'waiting') {
    console.log('STUCK in ' + state + ': projectiles=' + projectiles.length + ' timers=' + timers.length);
    for (const p of projectiles) console.log('  proj ' + p.type + ' pos=' + (p.x|0) + ',' + (p.y|0) + ' v=' + (p.vx|0) + ',' + (p.vy|0) + ' fuse=' + (p.fuse || 0).toFixed(2) + ' rest=' + p.rest);
    for (const w of worms) if (!w.dead) console.log('  worm t' + w.team + ' hp=' + w.hp + ' pos=' + (w.x|0) + ',' + (w.y|0) + ' g=' + w.grounded + ' vx=' + (w.vx|0) + ' vy=' + (w.vy|0));
    for (const t of timers) console.log('  timer t=' + t.t.toFixed(2));
  }
}
function forcePlayerTurn() {
  if (teams[turnTeam].isAI) { turnTeam = teams.length - 1; startTurn(); }
  assert(!teams[turnTeam].isAI, 'tour joueur force');
}

assert(state === 'menu', 'demarre au menu');

startGame();
assert(state === 'play', 'state play apres startGame');
assert(worms.length === opts.wormsPer * opts.teams, 'vers spawns: ' + worms.length);
assert(teams.length === opts.teams, 'equipes creees');

frames(300);
assert(true, '300 frames sans exception');
assert(worms.every(w => !w.dead), 'aucun ver mort au repos apres 5s');

crater(500, 500, 30);
assert(!solid(500, 500), 'crater creuse le terrain');

const wTest = worms.find(w => !w.dead);
const hpBefore = wTest.hp;
explode(wTest.x + 5, wTest.y, 40, 45);
assert(wTest.hp < hpBefore, 'explosion inflige des degats');
waitResolve();
frames(300);

forcePlayerTurn();
const shooter = activeWorm;
launchProjectile(shooter, -Math.PI / 3, 1);
assert(state === 'fire', 'tir bazooka -> state fire');
assert(projectiles.length > 0, 'projectile en vol');
waitResolve();
assert(state !== 'fire', 'le tir se resolve: ' + state);
frames(60);

forcePlayerTurn();
curWeapon = 'shotgun';
shotsLeft = 2;
const ammoBefore = teams[0].ammo.shotgun;
fireShotgun(activeWorm);
assert(teams[0].ammo.shotgun === ammoBefore - 1, 'munitions fusil consommees');
waitResolve();

const swimmer = worms.find(w => !w.dead);
swimmer.y = waterY + 50;
swimmer.vy = 0;
physicsWorm(swimmer, 0.016);
assert(swimmer.dead, 'noyade tue le ver');

frames(40000);
waitResolve(5000);
console.log('scenario 2T: turnCount=' + turnCount + ' state=' + state + ' vivants=' + worms.filter(w => !w.dead).length);
assert(turnCount > 4, 'les tours avancent (' + turnCount + ')');
assert(state === 'over' || state === 'play', 'partie stable: ' + state);

opts.teams = 3; opts.wormsPer = 4; opts.diff = 2;
startGame();
assert(worms.length === 12, 'partie 3 equipes x 4 vers: ' + worms.length);
frames(25000);
waitResolve(5000);
console.log('scenario 3T: turnCount=' + turnCount + ' state=' + state + ' vivants=' + worms.filter(w => !w.dead).length);
assert(state === 'over' || state === 'play', 'scenario 3T stable: ' + state);
assert(turnCount > 10, 'scenario 3T tours avancent (' + turnCount + ')');
console.log(process.exitCode ? '=== ECHEC ===' : '=== TOUS LES TESTS PASSENT ===');
