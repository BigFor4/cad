import {BufferGeometry,Float32BufferAttribute,LineBasicMaterial,LineSegments,Plane,Raycaster,Vector2,Vector3} from '../build/three.module.js';

// Rebuild only when the view changes. Grid coordinates stay close to the view
// center so large CAD coordinates do not lose precision in Float32 buffers.
export function viewportGridLines(camera,width,height){
 camera.updateMatrixWorld(true);
 const ray=new Raycaster(),plane=new Plane(new Vector3(0,1,0),0),points=[];
 for(const x of [-1,1])for(const y of [-1,1]){ray.setFromCamera(new Vector2(x,y),camera);const p=ray.ray.intersectPlane(plane,new Vector3());if(p)points.push(p);}
 if(points.length!==4)return null;
 const xs=points.map(p=>p.x),zs=points.map(p=>p.z),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
 const desired=Math.max((maxX-minX)/Math.max(width,1),(maxZ-minZ)/Math.max(height,1))*45;
 if(!(desired>0&&Number.isFinite(desired)))return null;
 const power=10**Math.floor(Math.log10(desired)),step=[1,2,5,10].map(n=>n*power).find(n=>n>=desired);
 const origin=new Vector3(Math.floor((minX+maxX)/2/step)*step,0,Math.floor((minZ+maxZ)/2/step)*step),positions=[];
 const left=Math.floor(minX/step)*step,right=Math.ceil(maxX/step)*step,bottom=Math.floor(minZ/step)*step,top=Math.ceil(maxZ/step)*step;
 for(let x=left;x<=right+step*.01;x+=step)positions.push(x-origin.x,0,bottom-origin.z,x-origin.x,0,top-origin.z);
 for(let z=bottom;z<=top+step*.01;z+=step)positions.push(left-origin.x,0,z-origin.z,right-origin.x,0,z-origin.z);
 return {origin,positions,step};
}
export function updateViewportGrid(grid,camera,width,height,background){
 const key=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements,width,height,background?.getHex?.()].join(',');
 if(grid.userData.viewportGridKey===key)return;
 grid.userData.viewportGridKey=key;
 const data=viewportGridLines(camera,width,height);if(!data)return;
 if(!grid.userData.viewportGrid){for(const child of grid.children.slice()){grid.remove(child);child.geometry?.dispose();child.material?.dispose();}const line=new LineSegments(new BufferGeometry(),new LineBasicMaterial({depthTest:false,depthWrite:false,transparent:true,opacity:.24,toneMapped:false}));line.frustumCulled=false;grid.add(line);grid.userData.viewportGrid=line;}
 const line=grid.userData.viewportGrid;line.geometry.dispose();line.geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(data.positions,3));line.position.copy(data.origin);
 const light=background&&background.r+background.g+background.b>1.5;line.material.color.set(light?0x222222:0x9baebf);
}
