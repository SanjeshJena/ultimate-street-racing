// Graphics presets, mobile defaults and the new settings.
import { check, finish } from './helpers.mjs';
import { QUALITY, QUALITY_IDS, qualityOf, pixelRatioFor, defaultQualityFor } from '../src/game/quality.js';
import { settings, DEFAULT_SETTINGS } from '../src/core/Settings.js';

check('four presets: low, medium, high, ultra', QUALITY_IDS.join() === 'low,medium,high,ultra');
check('low < medium < high for resolution, shadow map, particles, anisotropy',
  QUALITY.low.pixelRatio < QUALITY.medium.pixelRatio && QUALITY.medium.pixelRatio < QUALITY.high.pixelRatio && QUALITY.high.pixelRatio < QUALITY.ultra.pixelRatio
  && QUALITY.low.shadow < QUALITY.medium.shadow && QUALITY.medium.shadow < QUALITY.high.shadow && QUALITY.high.shadow < QUALITY.ultra.shadow
  && QUALITY.low.particles < QUALITY.medium.particles && QUALITY.medium.particles <= QUALITY.high.particles && QUALITY.high.particles <= QUALITY.ultra.particles
  && QUALITY.low.anisotropy < QUALITY.high.anisotropy && QUALITY.high.anisotropy < QUALITY.ultra.anisotropy);
check('Stage 1 desktop pixel ratio caps: 1 / 1.5 / 2 / 2.5 (was 0.75 / 1 / 1.5: the cause of blurry graphics)', QUALITY.low.pixelRatio === 1 && QUALITY.medium.pixelRatio === 1.5 && QUALITY.high.pixelRatio === 2 && QUALITY.ultra.pixelRatio === 2.5);
check('unknown preset falls back to high', qualityOf('nonsense') === QUALITY.high && qualityOf('ultra') === QUALITY.ultra);
check('desktop high on a 2x screen renders at full native resolution (2)', pixelRatioFor('high', 2, false) === 2);
check('never upscales beyond the device pixel ratio', pixelRatioFor('high', 1, false) === 1);
check('phone low renders below native resolution', pixelRatioFor('low', 3, true) <= 0.75);
check('phone medium capped at 1.0, phone high at 1.5', pixelRatioFor('medium', 3, true) === 1 && pixelRatioFor('high', 3, true) === 1.5);
check('pixel ratio never drops below 0.5', pixelRatioFor('low', 0.1, true) >= 0.5);
check('desktop first-run default stays high', defaultQualityFor({ mobile: false }) === 'high');
check('phones start on medium, weak phones on low',
  defaultQualityFor({ mobile: true, memoryGB: 6, cores: 8, shortSide: 400 }) === 'medium'
  && defaultQualityFor({ mobile: true, memoryGB: 2, cores: 8, shortSide: 400 }) === 'low'
  && defaultQualityFor({ mobile: true, memoryGB: 6, cores: 4, shortSide: 400 }) === 'low');

// settings
check('new touch settings have defaults', DEFAULT_SETTINGS.touchControls === 'auto' && DEFAULT_SETTINGS.touchScale === 1 && DEFAULT_SETTINGS.touchSwap === false && DEFAULT_SETTINGS.touchOpacity > 0.4);
check('existing desktop settings kept', ['volume', 'muted', 'quality', 'shadows', 'fovKick', 'showFps', 'unit'].every((k) => k in DEFAULT_SETTINGS));
let n = 0; settings.onChange(() => n++);
settings.set('quality', 'low'); settings.set('quality', 'low');
check('changing the quality emits one change', settings.get('quality') === 'low' && n === 1);
settings.set('touchControls', 'on'); settings.set('touchScale', 1.2); settings.set('touchSwap', true);
check('touch settings can be changed', settings.get('touchControls') === 'on' && settings.get('touchScale') === 1.2 && settings.get('touchSwap') === true);
settings.set('nonsense', 1);
check('unknown keys are ignored', settings.get('nonsense') === undefined);
settings.reset();
check('reset restores defaults (desktop: quality high)', settings.get('touchControls') === 'auto' && settings.get('quality') === 'high' && settings.get('touchScale') === 1);
finish('mobile.test');
