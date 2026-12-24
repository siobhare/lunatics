import * as THREE from 'three';

/**
 * Две правки в стандартном освещении Three.js.
 *
 * 1. По умолчанию прожектор вне рамки маски светит в полную силу. Нам нужно наоборот:
 *    за пределами маски темно, иначе узкий луч превращается в широкое пятно.
 * 2. Фонарик висит невысоко, и свет ложится на грунт почти плашмя, поэтому честный
 *    расчёт даёт тёмный пол. Материал грунта (BEAM_GROUND) получает от фонаря ровную
 *    часть света плюс рельеф, и луч хорошо виден до самых стен.
 */
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;',
  /* glsl */ `
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : vec3( 0.0 );
			#ifdef BEAM_GROUND
			{
				float nl = saturate( dot( geometryNormal, directLight.direction ) );
				directLight.color *= ( 0.10 + 0.62 * nl ) / max( nl, 0.03 );
			}
			#endif`,
);

/**
 * Граница дня и ночи. Свет Солнца и Земли не проходит сквозь планету: он гаснет там,
 * где светило для этого места уже за горизонтом. Центр планеты - в начале координат.
 */
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
		directLight.color *= smoothstep( -0.10, 0.22, dot( normalize( -vViewPosition - viewMatrix[ 3 ].xyz ), directLight.direction ) );`,
);
