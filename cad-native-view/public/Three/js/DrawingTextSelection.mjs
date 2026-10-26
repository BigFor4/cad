import { ShaderMaterial, DoubleSide } from '../build/three.module.js'

// Raster text uses a transparent quad. Geometry edges describe its frame, not
// its glyphs. Sample the original alpha mask; preserve the original ink below.
export function textSelectionMaterial(map) {
  return new ShaderMaterial({
    uniforms: { ink: { value: map } },
    vertexShader: 'varying vec2 maskUv; void main(){ maskUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D ink; varying vec2 maskUv;
      void main(){
        vec2 stepUv=max(fwidth(maskUv)*1.25,vec2(0.000001));
        float center=texture2D(ink,maskUv).a;
        float neighbor=min(min(texture2D(ink,maskUv+vec2(stepUv.x,0.)).a,
          texture2D(ink,maskUv-vec2(stepUv.x,0.)).a),
          min(texture2D(ink,maskUv+vec2(0.,stepUv.y)).a,
          texture2D(ink,maskUv-vec2(0.,stepUv.y)).a));
        if(center<0.18 || neighbor>0.18)discard;
        gl_FragColor=vec4(1.,0.4784,0.,1.);
      }`,
    extensions: { derivatives: true }, side: DoubleSide, transparent: true,
    depthTest: false, depthWrite: false, toneMapped: false,
  })
}
