# Performance and Large Data

Read when investigating data loading, WebGL, zooming, editing, highlighting many objects, or browser connectivity restrictions.

## Measure the correct phases

- Separate network transfer, decompression/parsing, metadata preparation, geometry processing, batching, GPU upload, and the first visible frame. For interactions, distinguish input, state updates, and rendering.
- Compare before/after results using the same file/version, viewport, browser, hardware, headless/headed mode, and cache state. Record cold/warm loading and development/production builds.
- Exclude cold development server compilation from file processing time. Do not modify source or create scripts in watched directories while measuring loading.
- CPU time inside a render function is neither FPS nor completed GPU time. Headless software rendering does not represent the user's GPU.
- Choose relevant metrics: time to the first data frame, time to interactivity, frame time during scrolling, click latency, draw calls, geometry counts, and memory. Repeat measurements when making quantitative claims and report variability.
- Bound profiling duration and clean up afterward. Resume any paused debugger. Save only necessary fields; avoid dumping millions of nodes or authentication data.

## Verify interactions at scale

- Use real wheel/click/keyboard input to verify user behavior. Add programmatic checks when repeatable measurements at larger scale are needed.
- Verify the entire selected set; inspecting a few initial objects cannot detect truncated selections.
- For batched geometry, verify source IDs, visibility, highlighting, and buffer updates after editing, undo, and redo. Bounds and culling must update when objects move.
- Compare selected/unselected states and neighboring objects: text, lines, and arrowheads must remain intact; no circles or filled surfaces should appear beyond the source data.
- Use profiling evidence to investigate main-thread long tasks, duplicate geometry, deep reactive observation, whole-scene scans, draw calls, and allocation/GC. Choose workers, batching, spatial indexing, or rendering on demand according to the measured bottleneck.
- Background tabs and nested timers may be throttled. Do not attribute their delays to algorithm cost; distinguish cooperative CPU scheduling from frame scheduling.

## When the browser cannot reach the backend

1. Distinguish authentication errors, CORS, network policy, and backend failures using specific requests and errors. Do not assume every access failure means incorrect credentials.
2. If browser access is blocked but the environment can download authorized original data, that data may be used to test the viewer pipeline. Preserve the file/version, structure, and application processing path; do not substitute a small fixture and describe it as testing the real file.
3. For large assets, avoid sending entire binaries through `route.fulfill` protocol/base64 transfers: multiple copies can exhaust browser memory. Use a temporary localhost server bound to loopback, allowlist only required assets, and never expose the entire workspace or credentials.
4. Disclose local asset loading: it verifies parsing, rendering, and interactions, but does not verify backend delivery or end-to-end download time.
5. Clean up the server and port afterward. Do not alter application authentication or security settings to bypass test-environment restrictions.

Do not promise smooth performance for every large file. Tie conclusions to the measured data and hardware; files exceeding browser resources may require LOD, spatial partitioning, or backend streaming.

