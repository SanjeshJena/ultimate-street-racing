import { createCarModel } from './CarModel.js';
import { createMotorcycleModel } from './MotorcycleModel.js';
import { disposeObject } from './modelUtils.js';

/** Build the 3D model for any catalogue vehicle with the given customization config. */
export function createVehicleModel(def, cfg) {
  const m = def.type === 'bike' ? createMotorcycleModel(def, cfg) : createCarModel(def, cfg);
  m.defId = def.id;
  m.steerWheels = m.steerWheels || [m.wheels.fl, m.wheels.fr];
  m.dispose = () => disposeObject(m.group);
  return m;
}
