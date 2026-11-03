// Original screen/world stroke overlay. Source line geometry remains the
// picking/snapshot identity; the overlay is never an editable CAD entity.
export function attachStroke(line,style,THREE){
  const mm=style.resolvedLineweightMm??style.lineweightMm;
  const world=Number.isFinite(style.strokeWidth);
  if(!world&&!(mm>.27))return;
  const attr=line.geometry.getAttribute('position'),segments=[];
  for(let i=0;i+1<attr.count;i+=line.isLineSegments?2:1)segments.push(i,i+1);
  if(!segments.length)return;
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));geometry.setIndex([0,1,2,0,2,3]);
  const starts=[],ends=[];
  for(let i=0;i<segments.length;i+=2){for(const [array,index] of [[starts,segments[i]],[ends,segments[i+1]]])array.push(attr.getX(index),attr.getY(index),attr.getZ(index));}
  geometry.setAttribute('start',new THREE.InstancedBufferAttribute(new Float32Array(starts),3));geometry.setAttribute('end',new THREE.InstancedBufferAttribute(new Float32Array(ends),3));geometry.instanceCount=starts.length/3;
  line.geometry.computeBoundingBox();line.geometry.computeBoundingSphere();geometry.boundingBox=line.geometry.boundingBox.clone();geometry.boundingSphere=line.geometry.boundingSphere.clone();
  const material=new THREE.ShaderMaterial({uniforms:{ink:{value:line.material.color.clone()},opacity:{value:1},resolution:{value:new THREE.Vector2(1,1)},thickness:{value:world?Math.max(.01,style.strokeWidth):mm*96/25.4},worldUnits:{value:world?1:0},pixelRatio:{value:1}},
    vertexShader:`attribute vec3 start;attribute vec3 end;uniform vec2 resolution;uniform float thickness;uniform float worldUnits;uniform float pixelRatio;
    void main(){vec4 va=modelViewMatrix*vec4(start,1.);vec4 vb=modelViewMatrix*vec4(end,1.);vec4 a=projectionMatrix*va;vec4 b=projectionMatrix*vb;
    vec2 d=(b.xy/b.w-a.xy/a.w)*resolution;vec2 n=length(d)>0.00001?normalize(vec2(-d.y,d.x)):vec2(0.,1.);
    float t=(position.x+1.)*.5;vec4 p=mix(a,b,t);float z=abs(mix(va.z,vb.z,t));float w=worldUnits>.5?thickness*projectionMatrix[1][1]/max(z,.00001)*resolution.y*.5:thickness*pixelRatio;
    p.xy+=n*position.y*w/resolution*p.w;gl_Position=p;}`,
    fragmentShader:'uniform vec3 ink;uniform float opacity;void main(){gl_FragColor=vec4(ink,opacity);}',transparent:line.material.opacity<1,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  // Opaque overlays stay in the opaque pass with the line's draw order, so a later
  // fill or background mask still covers a wide stroke as it does in the plot.
  const overlay=new THREE.Mesh(geometry,material);overlay.renderOrder=line.renderOrder;overlay.userData.cadRole='helper';overlay.userData.cadDisplayOnly=true;overlay.raycast=()=>{};
  overlay.onBeforeRender=renderer=>{const active=overlay.material;renderer.getDrawingBufferSize(active.uniforms.resolution.value);active.uniforms.pixelRatio.value=renderer.getPixelRatio();active.uniforms.ink.value.copy(line.material.color);active.uniforms.opacity.value=line.material.opacity;};
  line.add(overlay);
}
