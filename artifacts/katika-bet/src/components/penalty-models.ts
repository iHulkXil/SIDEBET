/**
 * Rigged 3D Character GLB catalog for SIDEBET Penalty Shootout.
 * All models are bundled locally under /models/*.glb for instant, zero-404 loading.
 * - footballer-animated.glb: 22 Mixamo soccer animations (Idle, Run, Sprint, Kick, Spin, Bicycle, GK_Dive, GK_Catch, Stumble, GetUp...)
 * - Xbot.glb: Standard Mixamo mannequin (auto-retargeted with all 22 soccer animations!)
 * - Soldier.glb: Armored Vanguard Mixamo rig (auto-retargeted with all 22 soccer animations!)
 * - RobotExpressive.glb: Expressive CC0 cartoon bot (Idle, Running, Jump, Dance, Wave, Punch, Death)
 */
export const FOOTBALLER_ANIMATED_GLB = '/models/footballer-animated.glb';
export const XBOT_GLB = '/models/Xbot.glb';
export const SOLDIER_GLB = '/models/Soldier.glb';
export const ROBOT_EXPRESSIVE_GLB = '/models/RobotExpressive.glb';

export const STRIKER_GLB = FOOTBALLER_ANIMATED_GLB;
export const KEEPER_GLB = FOOTBALLER_ANIMATED_GLB;

export const PENALTY_ASSET_CONFIG = {
  footballerGlb: FOOTBALLER_ANIMATED_GLB,
  xbotGlb: XBOT_GLB,
  soldierGlb: SOLDIER_GLB,
  robotGlb: ROBOT_EXPRESSIVE_GLB,
  clips: {
    idle: 'Idle',
    run: 'Run',
    sprint: 'Sprint',
    kick: 'Kick',
    celebrateSpin: 'Spin',
    celebrateBicycle: 'Bicycle',
    miss: 'Stumble',
    gkDive: 'GK_Dive',
    gkCatch: 'GK_Catch',
    gkMiss: 'GK_Miss',
    getUp: 'GetUp',
  },
} as const;
