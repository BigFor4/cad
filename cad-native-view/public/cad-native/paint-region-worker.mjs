import {findPaintRegion} from './paint-tool.mjs';
self.onmessage=({data})=>{try{self.postMessage({id:data.id,region:findPaintRegion(data.segments,data.point,data.unit,data.maximum)});}catch(error){self.postMessage({id:data.id,error:error.message});}};
