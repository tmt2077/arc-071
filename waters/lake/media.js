const texture=async(id,type)=>new Blob([await parent.readWaterAsset(id)],{type});
export const loadPhoto=()=>texture('photo','image/jpeg');
export const loadSurroundings=()=>texture('surroundings','image/png');
