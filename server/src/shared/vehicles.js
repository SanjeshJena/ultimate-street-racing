// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".
/**
 * Vehicle catalogue: 15 cars + 10 motorcycles. Everything is generated procedurally
 * (CarModel.js / MotorcycleModel.js), so no external assets are needed.
 *
 * Stats are the "base" values; upgrades (parts.js) modify them at runtime.
 *   mass kg-ish, accel m/s^2, vmax (top speed parameter, m/s), brake m/s^2, grip lateral m/s^2.
 * The three original Stage 1 cars (vega, rook, kestrel) keep their exact Stage 1 stats.
 */
const CAR_COLLIDER = { hx: 0.95, hy: 0.4, hz: 2.2 };
const BIKE_COLLIDER = { hx: 0.32, hy: 0.5, hz: 1.0 };

const car = (d) => ({ type: 'car', reverseMax: 12, wheelbase: 2.7, collider: CAR_COLLIDER, camScale: 1, ...d });
const bike = (d) => ({ type: 'bike', reverseMax: 6, collider: BIKE_COLLIDER, camScale: 0.72, ...d });

export const CARS = [
  car({ id: 'vega', name: 'Vega GT', cls: 'Grand tourer', price: 0, defaultPaint: '#d7261e',
    blurb: 'Balanced and forgiving. A great first car.',
    mass: 1250, accel: 8.4, vmax: 78, brake: 24, grip: 16,
    style: { body: 'coupe', length: 1, width: 1, height: 1, roof: 1, spoiler: 'ducktail' } }),
  car({ id: 'rook', name: 'Rook R', cls: 'Muscle', price: 4000, defaultPaint: '#ff9d1c',
    blurb: 'Brutal acceleration, heavy and loose in the corners.',
    mass: 1500, accel: 9.6, vmax: 80, brake: 22, grip: 13.5,
    style: { body: 'coupe', length: 1.03, width: 1.07, height: 1.06, roof: 1, spoiler: 'wing' } }),
  car({ id: 'kestrel', name: 'Kestrel S', cls: 'Lightweight', price: 7500, defaultPaint: '#12a6a0',
    blurb: 'Light, low and sharp. Grips like glue.',
    mass: 1050, accel: 8.0, vmax: 74, brake: 27, grip: 19.5,
    style: { body: 'coupe', length: 0.97, width: 0.98, height: 0.9, roof: 0.9, spoiler: 'low' } }),
  car({ id: 'pixie', name: 'Pixie', cls: 'Compact hatch', price: 2500, defaultPaint: '#f2c230',
    blurb: 'Tiny, cheap and surprisingly nimble in traffic.',
    mass: 980, accel: 7.0, vmax: 64, brake: 22, grip: 16.5, wheelbase: 2.4,
    style: { body: 'hatch', length: 0.82, width: 0.94, height: 1, roof: 1, spoiler: 'none', wheelR: 0.31 } }),
  car({ id: 'strata', name: 'Strata Estate', cls: 'Wagon', price: 6500, defaultPaint: '#5d7a4e',
    blurb: 'Room for the whole crew. Stable, not quick.',
    mass: 1450, accel: 7.4, vmax: 70, brake: 22, grip: 14, wheelbase: 2.8,
    style: { body: 'wagon', length: 1.05, width: 1, height: 1, roof: 1, spoiler: 'none' } }),
  car({ id: 'mako', name: 'Mako SS', cls: 'Sport sedan', price: 9000, defaultPaint: '#2a3f8f',
    blurb: 'Four doors, real pace. The all-rounder.',
    mass: 1400, accel: 8.2, vmax: 76, brake: 24, grip: 15.5, wheelbase: 2.8,
    style: { body: 'sedan', length: 1.04, width: 1, height: 1, roof: 1, spoiler: 'lip' } }),
  car({ id: 'bison', name: 'Bison X', cls: 'SUV', price: 11000, defaultPaint: '#3d4148',
    blurb: 'Tall, heavy and tough. Shrugs off the barriers.',
    mass: 1900, accel: 7.6, vmax: 70, brake: 23, grip: 12.5, wheelbase: 2.9,
    style: { body: 'suv', length: 1.02, width: 1.08, height: 1.02, roof: 1, spoiler: 'none', wheelR: 0.4, lift: 0.12 } }),
  car({ id: 'titan', name: 'Titan T', cls: 'Pickup', price: 13000, defaultPaint: '#a6291f',
    blurb: 'A proper truck with an open bed and a lot of grunt.',
    mass: 1850, accel: 7.9, vmax: 72, brake: 21, grip: 12, wheelbase: 3.1,
    style: { body: 'pickup', length: 1.12, width: 1.08, height: 1.02, roof: 1, spoiler: 'none', wheelR: 0.4, lift: 0.12 } }),
  car({ id: 'dune', name: 'Dune Rally', cls: 'Rally', price: 15000, defaultPaint: '#1f6fd1',
    blurb: 'Raised, grippy and happy to slide.',
    mass: 1250, accel: 8.8, vmax: 72, brake: 25, grip: 19, wheelbase: 2.5,
    style: { body: 'hatch', length: 0.92, width: 1.02, height: 1.02, roof: 1, spoiler: 'wing', wheelR: 0.36, lift: 0.07 } }),
  car({ id: 'cobra', name: 'Cobra Spyder', cls: 'Roadster', price: 19000, defaultPaint: '#d9d9de',
    blurb: 'Open-top fun with a light, lively chassis.',
    mass: 1100, accel: 9.0, vmax: 78, brake: 26, grip: 17,
    style: { body: 'roadster', length: 0.98, width: 1, height: 0.96, roof: 1, spoiler: 'none' } }),
  car({ id: 'stallion', name: 'Stallion 500', cls: 'Muscle', price: 24000, defaultPaint: '#101216',
    blurb: 'Long hood, big engine, big attitude.',
    mass: 1600, accel: 10.4, vmax: 85, brake: 23, grip: 14, wheelbase: 2.8,
    style: { body: 'muscle', length: 1.06, width: 1.08, height: 1.02, roof: 1, spoiler: 'ducktail' } }),
  car({ id: 'raptor', name: 'Raptor RS', cls: 'Supercar', price: 42000, defaultPaint: '#8fe000',
    blurb: 'A low wedge that devours straights.',
    mass: 1300, accel: 11.2, vmax: 90, brake: 28, grip: 19.5,
    style: { body: 'wedge', length: 1.0, width: 1.06, height: 0.92, roof: 1, spoiler: 'wing' } }),
  car({ id: 'phantom', name: 'Phantom GTR', cls: 'GT coupe', price: 62000, defaultPaint: '#1c1f2a',
    blurb: 'Long, wide and brutally fast. Effortless at speed.',
    mass: 1450, accel: 11.8, vmax: 92, brake: 29, grip: 20.5, wheelbase: 2.85,
    style: { body: 'gt', length: 1.08, width: 1.08, height: 0.96, roof: 1, spoiler: 'ducktail' } }),
  car({ id: 'aurora', name: 'Aurora Spyder', cls: 'Open supercar', price: 80000, defaultPaint: '#c9a227',
    blurb: 'Mid-engine, open air, serious pace.',
    mass: 1200, accel: 12.2, vmax: 93, brake: 29, grip: 21,
    style: { body: 'spyder', length: 1.0, width: 1.08, height: 0.9, roof: 1, spoiler: 'lip' } }),
  car({ id: 'zenith', name: 'Zenith One', cls: 'Hypercar', price: 150000, defaultPaint: '#e9edf2',
    blurb: 'The fastest thing on four wheels in the city.',
    mass: 1100, accel: 13.5, vmax: 98, brake: 31, grip: 23,
    style: { body: 'hyper', length: 1.04, width: 1.12, height: 0.86, roof: 1, spoiler: 'gtwing' } }),
];

export const BIKES = [
  bike({ id: 'zip', name: 'Zip 125', cls: 'Scooter', price: 1200, defaultPaint: '#f2c230',
    blurb: 'Cheap, light and cheerful city scooter.',
    mass: 140, accel: 6.6, vmax: 58, brake: 20, grip: 17, wheelbase: 1.25,
    style: { kind: 'scooter', helmet: '#e9edf2', suit: '#2b2f38' } }),
  bike({ id: 'rascal', name: 'Rascal 250', cls: 'Commuter', price: 2500, defaultPaint: '#d7261e',
    blurb: 'A friendly naked bike for everyday riding.',
    mass: 160, accel: 7.4, vmax: 66, brake: 22, grip: 18, wheelbase: 1.38,
    style: { kind: 'naked', helmet: '#2b2f38', suit: '#d7261e' } }),
  bike({ id: 'dirtfox', name: 'Dirt Fox', cls: 'Off-road', price: 4200, defaultPaint: '#ff9d1c',
    blurb: 'Tall suspension and knobby tyres. Light as a feather.',
    mass: 120, accel: 8.0, vmax: 64, brake: 22, grip: 17, wheelbase: 1.45,
    style: { kind: 'dirt', helmet: '#ff9d1c', suit: '#101216' } }),
  bike({ id: 'nomad', name: 'Nomad ADV', cls: 'Adventure', price: 8500, defaultPaint: '#5d7a4e',
    blurb: 'Go anywhere. Comfortable and stable at speed.',
    mass: 220, accel: 8.2, vmax: 70, brake: 23, grip: 18, wheelbase: 1.55,
    style: { kind: 'adv', helmet: '#e9edf2', suit: '#5d7a4e' } }),
  bike({ id: 'outlaw', name: 'Outlaw 1200', cls: 'Cruiser', price: 11500, defaultPaint: '#101216',
    blurb: 'Low, long and loud. Torque for days.',
    mass: 280, accel: 8.8, vmax: 74, brake: 21, grip: 16, wheelbase: 1.7,
    style: { kind: 'cruiser', helmet: '#101216', suit: '#6b4a2a' } }),
  bike({ id: 'ripper', name: 'Ripper SM', cls: 'Supermoto', price: 14500, defaultPaint: '#1f6fd1',
    blurb: 'Dirt-bike chassis, road tyres, pure aggression.',
    mass: 150, accel: 9.6, vmax: 74, brake: 26, grip: 20, wheelbase: 1.4,
    style: { kind: 'supermoto', helmet: '#1f6fd1', suit: '#e9edf2' } }),
  bike({ id: 'falcon', name: 'Falcon CR', cls: 'Cafe racer', price: 19000, defaultPaint: '#2a3f8f',
    blurb: 'Retro style with a clip-on bar and a sharp edge.',
    mass: 190, accel: 9.8, vmax: 80, brake: 25, grip: 20, wheelbase: 1.45,
    style: { kind: 'cafe', helmet: '#e9edf2', suit: '#2a3f8f' } }),
  bike({ id: 'comet', name: 'Comet 600', cls: 'Sport', price: 27000, defaultPaint: '#12a6a0',
    blurb: 'Fully faired middleweight. Light on its feet.',
    mass: 185, accel: 11.0, vmax: 88, brake: 27, grip: 21.5, wheelbase: 1.4,
    style: { kind: 'sport', helmet: '#12a6a0', suit: '#101216' } }),
  bike({ id: 'blitz', name: 'Blitz 1000', cls: 'Superbike', price: 52000, defaultPaint: '#d7261e',
    blurb: 'A race-bred litre bike. Ferocious acceleration.',
    mass: 200, accel: 12.6, vmax: 95, brake: 29, grip: 23, wheelbase: 1.42,
    style: { kind: 'sport', helmet: '#d7261e', suit: '#e9edf2', big: true } }),
  bike({ id: 'specter', name: 'Specter R', cls: 'Hyper sport', price: 98000, defaultPaint: '#101216',
    blurb: 'Limited-run track weapon with a winged fairing.',
    mass: 195, accel: 13.8, vmax: 101, brake: 30, grip: 24, wheelbase: 1.42,
    style: { kind: 'sport', helmet: '#c9a227', suit: '#101216', big: true, wings: true } }),
];

export const VEHICLES = [...CARS, ...BIKES];
export const getVehicle = (id) => VEHICLES.find((v) => v.id === id) || VEHICLES[0];
export const isBike = (def) => def.type === 'bike';
