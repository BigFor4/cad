import {expect,it} from 'vitest';
import {OrthographicCamera,PerspectiveCamera,Vector3,Raycaster,Plane,Vector2} from '../../public/Three/build/three.module.js';
import {viewportGridLines} from '../../public/Three/js/DrawingViewportGrid.mjs';

it('covers the visible work plane after pan and zoom at large CAD coordinates',()=>{
 const cameras=[new OrthographicCamera(-800,800,450,-450,.1,1e8),new PerspectiveCamera(50,16/9,.1,1e8)];
 for(const camera of cameras)for(const [center,zoom] of [[0,1],[2e7,3],[8e7,.02]]){
  camera.position.set(center,2000,center);camera.up.set(0,0,-1);camera.lookAt(center,0,center);camera.zoom=zoom;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  const grid=viewportGridLines(camera,1600,900);expect(grid).not.toBeNull();expect(grid.positions.length/6).toBeLessThan(150);
  const xs=[],zs=[];for(let i=0;i<grid.positions.length;i+=3){xs.push(grid.positions[i]+grid.origin.x);zs.push(grid.positions[i+2]+grid.origin.z);}
  const ray=new Raycaster(),plane=new Plane(new Vector3(0,1,0));
  for(const x of [-1,1])for(const y of [-1,1]){ray.setFromCamera(new Vector2(x,y),camera);const p=ray.ray.intersectPlane(plane,new Vector3());expect(p.x).toBeGreaterThanOrEqual(Math.min(...xs));expect(p.x).toBeLessThanOrEqual(Math.max(...xs));expect(p.z).toBeGreaterThanOrEqual(Math.min(...zs));expect(p.z).toBeLessThanOrEqual(Math.max(...zs));}
 }
});
