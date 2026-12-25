// The cars shown on the bridges of the review pictures.
import type * as THREE from 'three';
import { sedan, suv } from './carModels.ts';

const PAINTS = [0xf0f1ef, 0xb23b30, 0x2f5d9b, 0x33383d, 0xd9a92e, 0x8d9aa5, 0x3d7a5a];
export const ourCar = (k: number): THREE.Group => (k % 3 === 1 ? suv : sedan)(PAINTS[k * 3 % PAINTS.length]!);
