/**
 * @polyforge/engine — the shared 3D runtime for Polyforge games.
 *
 * Public surface (contract §2): `createStage`, `createCameraRig`,
 * `mountGame`, `createAssetLoader`, `createStore`. Deep imports of internal
 * modules are forbidden; everything a game needs is exported here.
 */
export { createCameraRig, type CameraRigOptions } from './camera-rig';
export { createAssetLoader, type AssetLoaderOptions } from './assets';
export { createStore, type WritableStore } from './store';
export { createStage, type StageOptions } from './stage';
export { mountGame } from './runtime';
