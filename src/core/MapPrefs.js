import { storage } from './Storage.js';
import { DEFAULT_MAP, isValidMap, isValidTime, getMap } from '../maps/mapData.js';

const KEY = 'usr.maps.v1'; // separate from the profile: Part 1 save data is never touched

/** Remembers the last selected map and time of day. */
export function loadMapPrefs() {
  let saved = {};
  try { saved = JSON.parse(storage.get(KEY) || '{}') || {}; } catch { /* corrupt: use defaults */ }
  const map = isValidMap(saved.map) ? saved.map : DEFAULT_MAP;
  const time = isValidTime(saved.time) ? saved.time : getMap(map).defaultTime;
  return { map, time };
}
export function saveMapPrefs(prefs) { storage.set(KEY, JSON.stringify({ map: prefs.map, time: prefs.time })); }
