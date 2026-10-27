// Prepared rows share the original atlas: no canvas drawing or font work on Explode.
export function createPacketTextPart(source,part,THREE,world=false) {
 const data=source.userData,texture=source.material.map,raster=data.cadTextRaster;
 if(!texture || !raster)throw Error('Native text atlas is unavailable.');
 const [left,bottom,right,top]=part.bounds,[ox,oy]=part.origin;
 const geometry=new THREE.PlaneGeometry(right-left,top-bottom);
 geometry.translate((left+right)/2-ox,(bottom+top)/2-oy,0);
 const tw=texture.image.width/raster.pixelScale,th=texture.image.height/raster.pixelScale;
 const u0=(left-raster.left)/tw,u1=(right-raster.left)/tw,v0=1-(raster.top-bottom)/th,v1=1-(raster.top-top)/th;
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute([u0,v1,u1,v1,u0,v0,u1,v0],2));
 const object=new THREE.Mesh(geometry,source.material.clone());
 const cad=data.cadText,id=cad.id+':line:'+part.index,handle=String(cad.handle || cad.id)+':line:'+part.index;
 object.userData={...data,cadEntityId:id,drawingEntityId:id,handle,cadPreparedTextParts:undefined,cadTextLayout:part.layout,
  cadText:{...cad,id,handle,geometry:part.geometry,nativeType:'MTEXT',displayText:part.displayText,textFormat:'rich',textIssues:[],parentTextEntityId:cad.id},
  cadTreePath:[...(cad.instancePath || []),'MTEXT:'+String(cad.handle || cad.id)],
  cadTextRaster:{left:left-ox,top:top-oy,pixelScale:raster.pixelScale},text:part.displayText,entityType:'MTEXT',odaDrawingRole:'text'};
 object.name=part.displayText;
 source.updateWorldMatrix(true,false);object.position.set(ox,oy,0);object.updateMatrix();
 object.applyMatrix4(world?source.matrixWorld:source.matrix);object.visible=source.visible;return object;
}
