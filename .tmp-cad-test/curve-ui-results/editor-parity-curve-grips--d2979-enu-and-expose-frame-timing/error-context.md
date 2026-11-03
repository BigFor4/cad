# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: editor-parity.spec.ts >> curve grips start Move, highlight toolbar and context menu, and expose frame timing
- Location: tests\e2e\editor-parity.spec.ts:283:1

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  locator('.oda-move-source-grip')
Expected: 3
Received: 66
Timeout:  30000ms

Call log:
  - Expect "toHaveCount" locator('.oda-move-source-grip') with timeout 30000ms
  - waiting for locator('.oda-move-source-grip')
    62 × locator resolved to 66 elements
       - unexpected value "66"

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - button "Choose drawing" [ref=e4]
  - banner [ref=e5]:
    - link "CAD Native" [ref=e6] [cursor=pointer]:
      - /url: /files
      - generic [ref=e10]: CADNATIVE
    - generic [ref=e12]:
      - generic [ref=e13]:
        - generic [ref=e14]:
          - generic [ref=e17]: ecs-text-fixture.dwg
          - generic [ref=e18]: DWG
        - button "Report" [ref=e19] [cursor=pointer]
      - generic [ref=e22]:
        - group [ref=e23]:
          - generic "Drawing settings" [ref=e24] [cursor=pointer]
          - option "90°"
          - option "45°"
          - option "30°"
          - option "22.5°"
          - option "18°"
          - option "15°" [selected]
          - option "10°"
          - option "5°"
          - option "—" [selected]
          - option "Endpoint"
          - option "Midpoint"
          - option "Intersection"
          - option "Apparent intersection"
          - option "Extension"
          - option "Geometric center"
          - option "Center"
          - option "Tangent"
          - option "Quadrant"
          - option "Division"
          - option "Perpendicular"
          - option "Node"
          - option "Nearest"
          - option "Parallel"
          - option "Insertion"
          - option "No snap"
          - option "3 points" [selected]
          - option "Start, center, end"
          - option "Start, center, angle"
          - option "Start, center, length"
          - option "Start, end, angle"
          - option "Start, end, direction"
          - option "Start, end, radius"
          - option "Center, start, end"
          - option "Center, start, angle"
          - option "Center, start, length"
          - option "Arial" [selected]
          - option "Times New Roman"
          - option "Courier New"
          - option "Dancing Script"
          - option "Pacifico"
          - option "Great Vibes"
          - option "Patrick Hand"
          - option "Lobster"
          - option "Liberation Sans"
          - option "Liberation Serif"
          - option "Liberation Mono"
          - option "Noto Sans"
          - option "Noto Serif"
          - option "DejaVu Sans Mono"
          - option "Ubuntu"
          - option "Ubuntu Mono"
          - option "Roboto"
          - option "Open Sans"
          - option "Lato"
          - option "Montserrat"
          - option "Lora"
          - option "Be Vietnam Pro"
          - option "Mulish"
          - option "Exo 2"
          - option "Nunito"
          - option "Work Sans"
          - option "Fira Sans"
          - option "Source Sans 3"
          - option "Source Serif 4"
          - option "IBM Plex Sans"
          - option "IBM Plex Serif"
          - option "IBM Plex Mono"
          - option "Fira Sans Condensed"
          - option "Fira Sans Extra Condensed"
          - option "JetBrains Mono"
          - option "Space Mono"
          - option "Arimo"
          - option "Cousine"
          - option "Asap"
          - option "Carlito"
          - option "Josefin Sans"
          - option "Barlow"
          - option "Barlow Condensed"
          - option "Crimson Text"
          - option "Alegreya"
          - option "Alegreya Sans"
          - option "Bai Jamjuree"
          - option "Sarabun"
          - option "Bitter"
          - option "Cabin"
          - option "Left" [selected]
          - option "Center"
          - option "Right"
          - option "Justify"
        - button "Command palette" [ref=e28] [cursor=pointer]
        - button "Drawing tools" [ref=e31] [cursor=pointer]
    - generic [ref=e34]:
      - group [ref=e35]:
        - generic "Account" [ref=e36] [cursor=pointer]
      - combobox "Language" [ref=e40] [cursor=pointer]:
        - option "Tiếng Việt"
        - option "English" [selected]
        - option "Français"
        - option "Deutsch"
        - option "हिन्दी (भारत)"
        - option "English (Australia)"
        - option "한국어"
        - option "日本語"
        - option "中文"
      - button "Converter online" [ref=e41] [cursor=pointer]
      - button "Open drawing" [ref=e44] [cursor=pointer]
      - button "Save" [ref=e47] [cursor=pointer]
      - button "Export drawing" [ref=e51] [cursor=pointer]
  - tablist "CAD ribbon tabs" [ref=e55]:
    - tab "Home" [selected] [ref=e56] [cursor=pointer]
    - tab "View" [ref=e57] [cursor=pointer]
    - tab "Manage" [ref=e58] [cursor=pointer]
    - tab "Output" [ref=e59] [cursor=pointer]
    - tab "Help" [ref=e60] [cursor=pointer]
  - tabpanel "Home" [ref=e61]:
    - navigation "Drawing tools" [ref=e62]:
      - generic [ref=e63]:
        - button "Undo" [disabled] [ref=e64]
        - button "Redo" [disabled] [ref=e67]
      - button "Draw" [ref=e71] [cursor=pointer]
      - generic [ref=e75]:
        - generic "Drawing color" [ref=e76]:
          - generic [ref=e77]: Color
          - button "Drawing color" [ref=e79] [cursor=pointer]:
            - generic [ref=e81]: ⌄
        - button "Paint / solid fill" [ref=e82] [cursor=pointer]:
          - generic [ref=e87]: Fill
        - button "TRIM" [ref=e88] [cursor=pointer]
        - button "OFFSET" [ref=e89] [cursor=pointer]
        - button "ERASER" [ref=e90] [cursor=pointer]
        - button "SELECT" [pressed] [ref=e91] [cursor=pointer]
        - button "MOVE" [ref=e92] [cursor=pointer]
        - button "ROTATE" [ref=e93] [cursor=pointer]
        - button "SCALE" [ref=e94] [cursor=pointer]
      - button "Zoom to drawing extents" [ref=e96] [cursor=pointer]:
        - generic [ref=e99]: Zoom extents
      - generic [ref=e100]:
        - button "Layers panel" [ref=e101] [cursor=pointer]
        - button "Properties panel" [ref=e104] [cursor=pointer]
  - main [ref=e107]:
    - region "CAD viewport" [ref=e108]:
      - generic [ref=e110]:
        - generic "CPU timings in milliseconds. Render time measures draw submission, not GPU execution. Overlays include selection and grip updates; OSNAP measures the latest pointer query.":
          - generic: "5"
          - generic: Objects
          - generic: "109"
          - generic: Vertices
          - generic: "6"
          - generic: Triangles
          - generic: 4.30 ms
          - generic: Render time
          - generic: 4.40 ms
          - generic: CPU frame
          - generic: 0.10 ms
          - generic: overlays
          - generic: 1.40 ms
          - generic: OSNAP
        - generic "Selection center"
        - generic:
          - img "Move from Endpoint"
          - img "Move from Midpoint"
          - img "Move from Endpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
          - img "Move from Midpoint"
      - generic:
        - generic: TOP
        - generic: 2D Wireframe
      - generic: "Scroll: zoom · Middle mouse: pan"
  - generic [ref=e113]:
    - status "Command status" [ref=e114]: Transform cancelled
    - generic [ref=e115]:
      - generic [ref=e118]: "Command:"
      - textbox "CAD command" [ref=e119]:
        - /placeholder: Enter a command… LINE, CIRCLE, MOVE, ZOOM
      - button "History" [ref=e120] [cursor=pointer]
      - generic [ref=e121]: ↵
  - contentinfo [ref=e122]:
    - generic [ref=e123]: MODEL
    - generic [ref=e124]: 5 objects · 79 layers
    - generic [ref=e125]: Drawing loaded
    - generic [ref=e126]:
      - button "GRID" [ref=e127] [cursor=pointer]
      - button "ORTHO" [ref=e128] [cursor=pointer]
      - generic [ref=e129]:
        - button "OSNAP" [pressed] [ref=e130] [cursor=pointer]
        - button "Object snap settings" [ref=e131] [cursor=pointer]: ⌃
      - button "OTRACK" [ref=e132] [cursor=pointer]
      - button "DYN" [pressed] [ref=e133] [cursor=pointer]
      - button "LEN" [pressed] [ref=e134] [cursor=pointer]
      - button "PAN" [pressed] [ref=e135] [cursor=pointer]
      - button "ORBIT" [ref=e136] [cursor=pointer]
      - generic [ref=e137]:
        - button "POLAR 15°" [ref=e138] [cursor=pointer]
        - button "Polar angle settings" [ref=e139] [cursor=pointer]: ⌃
    - generic [ref=e140]: drawing-unit
```

# Test source

```ts
  206 |     const snapshot = modules[3].captureSnapshot(editor.scene, modules[0]);
  207 |     const source = window.qaSource,
  208 |       worldFromView = editor.scene.userData.cadCoordinates.viewToWcs;
  209 |     const inverse = new modules[0].Matrix4()
  210 |       .fromArray(
  211 |         Array.from({ length: 16 }, (_, i) => worldFromView[(i % 4) * 4 + Math.floor(i / 4)]),
  212 |       )
  213 |       .invert();
  214 |     const entities = snapshot.entities.filter((e) => e.id.includes(':line:'));
  215 |     const baselineErrors = entities.map((entity, i) => {
  216 |       const m = new modules[0].Matrix4().fromArray(
  217 |         Array.from({ length: 16 }, (_, j) => entity.matrix[(j % 4) * 4 + Math.floor(j / 4)]),
  218 |       );
  219 |       const actual = new modules[0].Vector3(0, -entity.geometry.height, 0)
  220 |         .applyMatrix4(m)
  221 |         .applyMatrix4(inverse);
  222 |       const first = source.userData.cadTextLayout.lines[i][0];
  223 |       const expected = new modules[0].Vector3(first.x, first.y, 0).applyMatrix4(source.matrixWorld);
  224 |       return actual.distanceTo(expected);
  225 |     });
  226 |     return {
  227 |       baselineErrors,
  228 |       parts: parts.map((o) => ({
  229 |         id: o.uuid,
  230 |         text: o.userData.cadText.displayText,
  231 |         matrix: o.matrixWorld.toArray(),
  232 |       })),
  233 |       entities: snapshot.entities.filter((e) => e.id.includes(':line:')),
  234 |     };
  235 |   });
  236 |   expect(Math.max(...result.baselineErrors)).toBeLessThan(0.001);
  237 |   expect(result.parts).toHaveLength(2);
  238 |   expect(result.entities).toHaveLength(2);
  239 |   expect(result.parts.map((o) => o.text)).toEqual(['1-RWB6', '1-RWB6']);
  240 |   expect(result.entities[0].geometry.text).toContain('Arial');
  241 |   expect(result.entities[1].geometry.text).toContain('Times New Roman');
  242 |   expect(result.parts[0].matrix).not.toEqual(result.parts[1].matrix);
  243 |   await page.evaluate(() => window.qaRuntime.focusTop(window.qaParts[0]));
  244 |   await page.screenshot({ path: info.outputPath('exploded-native-text.png') });
  245 |   await page.evaluate(() => window.qaRuntime.undo());
  246 |   await expect(inspector.getByRole('button', { name: 'Explode', exact: true })).toBeVisible();
  247 | });
  248 | 
  249 | test('MOVE previews a ghost while the source stays in place; second click commits and Undo restores', async ({
  250 |   page,
  251 | }) => {
  252 |   await openTextFixture(page);
  253 |   const before = await page.evaluate(() => {
  254 |     const e = window.qaRuntime,
  255 |       object = e.scene.getObjectByName('e2:text');
  256 |     window.qaMove = object;
  257 |     e.selectObjects([object]);
  258 |     object.updateWorldMatrix(true, false);
  259 |     const before = object.matrixWorld.toArray();
  260 |     e.startCadTransform('move');
  261 |     e.handleCadTransformInput('#0,0');
  262 |     return before;
  263 |   });
  264 |   await page.mouse.move(700, 450);
  265 |   await expect
  266 |     .poll(() =>
  267 |       page.evaluate(() => window.qaRuntime.sceneHelpers.getObjectByName('Move preview')?.visible),
  268 |     )
  269 |     .toBe(true);
  270 |   expect(await page.evaluate(() => window.qaMove.matrixWorld.toArray())).toEqual(before);
  271 |   await page.mouse.click(700, 450);
  272 |   await expect
  273 |     .poll(() => page.evaluate(() => JSON.stringify(window.qaMove.matrixWorld.toArray())))
  274 |     .not.toBe(JSON.stringify(before));
  275 |   await page.evaluate(() => window.qaRuntime.undo());
  276 |   const after = await page.evaluate(() => {
  277 |     window.qaMove.updateWorldMatrix(true, false);
  278 |     return window.qaMove.matrixWorld.toArray();
  279 |   });
  280 |   after.forEach((v, i) => expect(v).toBeCloseTo(before[i], 6));
  281 | });
  282 | 
  283 | test('curve grips start Move, highlight toolbar and context menu, and expose frame timing',async({page},info)=>{
  284 |  await openTextFixture(page);
  285 |  await page.evaluate(async()=>{
  286 |   const [THREE]=await window.__cadNativeRuntime,engine=window.qaRuntime;
  287 |   const make=(kind,sweep)=>{const points=[];for(let i=0;i<=96;i++){const a=sweep*i/96;points.push(new THREE.Vector3(100*Math.cos(a),0,100*Math.sin(a)));}const object=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xffffff}));object.userData.entityType=kind;object.userData.handle=kind;engine.addObject(object);return object;};
  288 |   window.qaCurveCircle=make('CIRCLE',Math.PI*2);window.qaCurveArc=make('ARC',Math.PI);window.qaCurveArc.visible=false;
  289 |   engine.select(window.qaCurveCircle);engine.focusTop(window.qaCurveCircle);
  290 |  });
  291 |  await expect(page.locator('.oda-move-source-grip')).toHaveCount(5);
  292 |  await expect(page.locator('.oda-move-source-grip[data-snap-type="center"]')).toHaveCount(1);
  293 |  await expect(page.locator('.oda-move-source-grip[data-snap-type="quadrant"]')).toHaveCount(4);
  294 |  await expect(page.locator('.three-host #info')).toBeVisible();
  295 |  await expect(page.locator('.three-host #info')).toContainText('CPU frame');
  296 |  const box=await page.locator('.oda-move-source-grip[data-snap-type="quadrant"]').first().boundingBox();
  297 |  await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);
  298 |  await expect(page.getByRole('button',{name:'MOVE',exact:true})).toHaveAttribute('aria-pressed','true');
  299 |  await expect(page.getByRole('button',{name:'SELECT',exact:true})).toHaveAttribute('aria-pressed','false');
  300 |  await page.mouse.click(600,400,{button:'right'});
  301 |  await expect(page.getByRole('menuitem',{name:'Move',exact:true})).toHaveAttribute('aria-current','true');
  302 |  await page.screenshot({path:info.outputPath('curve-move-active-stats.png')});
  303 |  await page.keyboard.press('Escape');
  304 |  await page.evaluate(()=>{window.qaCurveCircle.visible=false;window.qaCurveArc.visible=true;window.qaRuntime.signals.sceneGraphChanged.dispatch();window.qaRuntime.select(window.qaCurveArc);});
  305 |  console.log('ARC SNAP DIAGNOSTIC',await page.evaluate(async()=>{const o=window.qaCurveArc;const m=await import('/Three/js/DrawingDisplayedCurveSnaps.mjs');return {type:o.type,kind:o.userData.entityType,edit:o.userData.editData,descriptor:o.userData.drawingDescriptor?.geometry,keys:Object.keys(o.userData),sparse:m.displayedCurveSnaps(o)?.points.length};}));
> 306 |  await expect(page.locator('.oda-move-source-grip')).toHaveCount(3);
      |                                                      ^ Error: expect(locator).toHaveCount(expected) failed
  307 |  await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
  308 |  await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
  309 | });
  310 | 
```