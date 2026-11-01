# Vinmec display repair — 2026-11-01

Verified on `/viewer/6be3833a494e4ac69d960b1101fc21d9`, generation 10.
Source SHA-256 remains `52fecd5c72a2d9cd39a9f9484417493f8cd650d8dbfc44102eebf8510a8e058f`.

- `B52D09A` / `B52C75E`: the missing bottom edge belongs to a WIPEOUT boundary. Read its IMAGE-derived clipping polygon and the drawing's WIPEOUTVARIABLES frame setting (`101679B`, value 1), including the half-pixel coordinate offset. Display a closed boundary when enabled; setting 0 hides it.
- `B53C0E6` / `B53C0E7`: standalone model-space ATTDEF tags G1/T1 were incorrectly hidden using inserted-block rules. Render standalone nonconstant tags; inserted nonconstant definitions remain suppressed in favor of ATTRIB values. Preserve native defaults separately.
- `B39223D`: paragraph ruler values were multiplied by text height (250) a second time. Using drawing distances reduces its measured text box width from 400650.61 to 4298.14, within the native 5050.63 wrapping width, and keeps the original full text. No layer/name/position deletion filter was added.

Rebuilt all 57 geometry tiles and persistent lettering, then published immutable MinIO artifact keys with fenced activation. There was no saved workspace on this version. Browser reload verified the closed green notes box, G1/T1, and disappearance of scattered labels below the sheets.

Evidence: `test-results/vinmec-notes-fixed.jpg` and `test-results/vinmec-display-comparison.json` at the workspace root. Twenty-one geometry/text/WIPEOUT regression tests passed; converter readiness check passed after rebuilding its container.

Coverage limit: WIPEOUT boundary display is supported; draw-order masking is not implemented. Native objects and source DWG remain intact; complete CAD fidelity is not claimed.

Format reference: [Open Design Specification for DWG files, IMAGE fields](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf).
