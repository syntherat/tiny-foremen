// What everything drawn in 3D knows of the hour and the weather: shared by all its materials.
import * as THREE from 'three';

// Night in 3D, as the pictures have it (night.ts): the finished colour darkened, glass lit, over it.
export const white = { value: 0 }, treeSnow = { value: new THREE.Texture() }; // how much snow lies, and what lies on the trees
export const night = { tint: { value: new THREE.Color(1, 1, 1) }, glow: { value: 0 }, zoom: { value: 1 } };
