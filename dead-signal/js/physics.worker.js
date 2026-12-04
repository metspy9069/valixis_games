// Off-thread ragdoll trajectory batch solver (Day 30 Web Worker)
self.onmessage = (e) => {
  const { bodies, dt = 0.016, gravity = 22, floorY = 0.04 } = e.data || {};
  if (!Array.isArray(bodies)) return;
  let active = 0;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b || b.settled) continue;
    b.vy -= gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.y <= floorY) {
      b.y = floorY;
      b.vx *= 0.35;
      b.vz *= 0.35;
      b.vy = 0;
      if (Math.hypot(b.vx, b.vz) < 0.08) {
        b.vx = 0;
        b.vz = 0;
        b.settled = true;
      }
    }
    if (!b.settled) active++;
  }
  self.postMessage({ bodies, active });
};
