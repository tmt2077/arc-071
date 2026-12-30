import * as T from 'three'
import assert from 'node:assert/strict'
import {buildStand} from './src/marsh-stand.js'

// No external scene data required. Matrices are in local metres, camera in cm.
const group=new T.Group(),cam=new T.PerspectiveCamera(44,1440/810,5,80000)
group.scale.setScalar(100);group.updateMatrixWorld(true)
const state={quality:2,renderer:{native:false,getDrawingBufferSize:v=>v.set(1440,810)}}
const base=new T.BufferGeometry()
base.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
base.setIndex([0,1,2,0,2,3]);base.addGroup(0,6,0);base.computeBoundingSphere()
const mat=new T.MeshBasicMaterial()
function part(kind,id,x){
 const transforms=new Float32Array(new T.Matrix4().makeTranslation(x,0,0).elements)
 return {id,kind,transforms,base,geos:[base],material:mat,bins:[[],[]]}
}
const models=[part('canopy',1,0),part('canopy',2,0),part('plant',3,1000),part('stone',4,2)]
models[3].fixed=true
const layers=[{index:[0,12],parts:[[0,6,0]],error:.12},{index:[0,6],parts:[[0,3,0]],error:.35}]
const bank={start:0,buffer:new Uint16Array([0,1,2,0,2,3]).buffer,models:new Map([[1,layers],[2,layers],[3,layers]])}
const stand=buildStand(state,group,models,null)
const {main,mirror}=stand
function row(z,expected,view=main){
 cam.position.set(0,0,z);cam.updateMatrixWorld(true)
 view.select(cam,view===main?null:{width:792,height:446})
 const side=+(view===mirror)
 for(const m of models.slice(0,2)){
  const bins=m.bins[side]
  assert.equal(bins.reduce((a,b)=>a+b.mesh.count,0),1)
  assert.ok(bins[expected].mesh.visible,'range '+z+', wanted tier '+expected)
  assert.deepEqual(bins[expected].mesh.instanceMatrix.array.slice(0,16),m.transforms)
 }
 assert.equal(view.stats.fixed,1)
 assert.equal(view.stats.rejected,view===main?1:0)
}
assert.deepEqual(stand.details,{trees:1,plants:1,rocks:1,levels:1,parts:3})
row(9000,0) // Missing bank keeps all visible original meshes.
stand.promote(bank)
assert.equal(stand.details.levels,3)
row(9000,2)
row(1500,0)
row(2120,1)
for(let i=0;i<18;i++)row(i%2?1910:1930,1)
row(1650,0)
row(4500,1)
row(4500,2,mirror)
assert.ok(Math.abs(mirror.stats.target/main.stats.target-1.27)<1e-6)
assert.notEqual(models[0].bins[0][1].mesh.instanceMatrix,models[0].bins[1][2].mesh.instanceMatrix)
assert.ok(models[0].bins[0][1].mesh.visible)
row(8200,2)
for(let i=0;i<18;i++)row(i%2?7800:7950,2)
row(7200,1)
const moving=main.stats.changed
row(7190,1);row(7180,1)
assert.equal(main.stats.changed,moving)
row(7170,1)
assert.equal(main.stats.changed,moving+1) // cumulative distance exceeded the allowance
row(7170,1) // stationary refinement uses the exact frustum
const updates=main.stats.changed
row(7170,1)
assert.equal(main.stats.changed,updates)
cam.rotation.y=Math.PI;cam.updateMatrixWorld(true);main.select(cam)
assert.equal(main.stats.rejected,2)
assert.equal(main.stats.fixedRejected,1)
assert.ok(models.every(m=>m.bins[0].every(b=>!b.mesh.visible)))
stand.reset();cam.rotation.y=0;row(1500,0)
stand.dispose()
assert.equal(group.children.length,0)
// Sweep the frustum boundaries with accumulating translations, turns, zoom
// and near-plane changes. A reused selection may include extra leaves but
// it must not reject a single box intersecting the actual camera.
const edgeParts=Array.from({length:39},(_,i)=>part('canopy',i,(i-19)*.75))
const edge=buildStand(state,group,edgeParts,null)
const testBox=new T.Box3(),viewProj=new T.Matrix4(),frustum=new T.Frustum(),world=new T.Matrix4()
let tested=0,visible=0
for(let k=0;k<300;k++){
 const a=k/100
 cam.position.set(130*Math.sin(a*3),10*Math.sin(a),1000+190*Math.cos(a*2))
 cam.rotation.y=.38*Math.sin(1.1*a)
 cam.zoom=1+.15*Math.sin(a*2.23);cam.near=8+3*Math.sin(a)
 cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
 edge.main.select(cam)
 frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
 for(const m of edgeParts){
  world.fromArray(m.transforms).premultiply(group.matrixWorld)
  testBox.copy(base.boundingBox).applyMatrix4(world)
  if(frustum.intersectsBox(testBox)){
   assert.ok(m.bins[0][0].mesh.visible,'false negative at '+k+': '+m.id)
   visible++
  }
  tested++
 }
}
assert.ok(visible>0&&visible<tested&&edge.main.stats.changed<300)
console.log('Swept',tested,'bounds,',visible,'visible,',edge.main.stats.changed,'selections')
edge.dispose()
mat.dispose();base.dispose()
console.log('Vegetation grouping, cutoffs, hysteresis, reflection, culling and late bank passed')
