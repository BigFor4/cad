import {buildSnapBoundsTree} from './DrawingSnapBoundsTree.mjs';
self.onmessage=({data})=>{
  try {
    const tree=buildSnapBoundsTree(data);
    self.postMessage(tree,[tree.nodes.buffer,tree.order.buffer]);
  } catch(error){self.postMessage({error:error.message});}
};
