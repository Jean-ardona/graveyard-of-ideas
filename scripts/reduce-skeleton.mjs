/**
 * One-off build step for the bones model (not part of the app, not run by the tests).
 *
 * Source: the Fab "human skeleton" model (CC BY 4.0, see docs/ASSETS.md), exported as scene.gltf and
 * scene.bin (1.5 million triangles, 57 MB). This keeps four parts, the skull (with its jaw), the rib cage,
 * the pelvis and one femur, places each under a top-level node named after it with its pose kept, drops
 * the texture coordinates (the model has no texture), and simplifies every mesh to about 1 percent of its
 * triangles, so the result is light enough for a weak integrated GPU.
 *
 * Run it from a folder where these are installed (they are not dependencies of the app):
 *   npm install @gltf-transform/core@4 @gltf-transform/functions@4 meshoptimizer@0.21
 *   node reduce-skeleton.mjs path/to/scene.gltf path/to/bones.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node reduce-skeleton.mjs <scene.gltf> <bones.glb>');
  process.exit(1);
}

/** Each kept part: the name of the top-level node in the output, and the source nodes it takes. */
const PARTS = {
  skull: ['Skull', 'Jaw'],
  ribcage: ['RibCage'],
  pelvis: ['Pelvis'],
  femur: ['SK_Femur'],
};

await MeshoptSimplifier.ready;
const io = new NodeIO();
const document = await io.read(input);
const root = document.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const nodes = root.listNodes();
const originalTop = scene.listChildren();

for (const [part, names] of Object.entries(PARTS)) {
  const group = document.createNode(part);
  for (const name of names) {
    const source = nodes.find((node) => node.getName() === name);
    if (!source) throw new Error(`no node named ${name}`);
    // A wrapper with the world transform of the source's parent keeps the part exactly where it was.
    const parent = source.getParentNode();
    const wrapper = document.createNode(`${name}-pose`);
    if (parent) wrapper.setMatrix(parent.getWorldMatrix());
    wrapper.addChild(source);
    // A bone node also carries the bones below it (the femur carries the whole leg): keep the bone alone.
    for (const child of source.listChildren()) if (child.getName().startsWith('SK_') && !child.getMesh()) source.removeChild(child);
    group.addChild(wrapper);
  }
  scene.addChild(group);
}
for (const node of originalTop) scene.removeChild(node);

for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    for (const semantic of primitive.listSemantics()) {
      if (semantic.startsWith('TEXCOORD')) primitive.setAttribute(semantic, null);
    }
  }
}

await document.transform(
  prune(),
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.012, error: 0.006 }),
  prune(),
);

let triangles = 0;
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    const indices = primitive.getIndices();
    triangles += (indices ? indices.getCount() : primitive.getAttribute('POSITION').getCount()) / 3;
  }
}
await io.write(output, document);
console.log(`parts: ${Object.keys(PARTS).join(', ')}; meshes: ${root.listMeshes().length}; triangles: ${triangles}`);
